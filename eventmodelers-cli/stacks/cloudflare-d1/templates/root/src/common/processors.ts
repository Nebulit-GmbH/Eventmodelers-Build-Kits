import { EmmettError } from '@event-driven-io/emmett';
import type { SQLiteReactorOptions } from '@event-driven-io/emmett-sqlite';
import { eventStore } from './eventStore';
import { sliceProcessors } from './slices';

type ProcessorFailure = { processorId: string; messageType: string; messageId: string; error: unknown };

// A Worker cannot keep a polling loop alive, so automations do not run
// continuously. Each run reads the events every processor has not handled yet
// (from its stored checkpoint), handles them, and stops when none are left.
// The Cron Trigger in wrangler.jsonc calls this every minute; POST
// /_system/processors calls it on demand.
//
// A message whose handler throws stops its processor without moving the
// checkpoint, so the next run retries it, and later messages wait behind it.
// The failure is logged and the run fails, so it is visible instead of silent.
export const runProcessors = async (): Promise<void> => {
  if (sliceProcessors.length === 0) return;

  await eventStore.schema.migrate();

  const consumer = eventStore.consumer({
    stopWhen: { noMessagesLeft: true },
  });

  const failures: ProcessorFailure[] = [];

  // consumer.reactor(...) gives each processor the event store's D1 driver.
  for (const processor of sliceProcessors) consumer.reactor(reportingFailures(processor, failures));

  try {
    await consumer.start();
  } finally {
    await consumer.close();
  }

  if (failures.length > 0)
    throw new EmmettError(
      failures
        .map(
          ({ processorId, messageType, messageId, error }) =>
            `${processorId} failed on ${messageType} (${messageId}): ${error instanceof Error ? error.message : String(error)}`,
        )
        .join('; '),
    );
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const reportingFailures = (processor: SQLiteReactorOptions<any>, failures: ProcessorFailure[]) => {
  const { eachMessage } = processor;
  if (!eachMessage) return processor;

  return {
    ...processor,
    eachMessage: async (...[message, context]: Parameters<typeof eachMessage>) => {
      try {
        return await eachMessage(message, context);
      } catch (error) {
        const failure = {
          processorId: processor.processorId,
          messageType: message.type,
          messageId: message.metadata.messageId,
          error,
        };
        console.error('Processor failed', failure);
        failures.push(failure);
        throw error;
      }
    },
  } as typeof processor;
};
