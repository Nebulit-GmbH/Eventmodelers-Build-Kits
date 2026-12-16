import type {AnyReadEvent} from '@event-driven-io/emmett';
import {findEventstore} from './loadEventstore';

const bigIntReplacer = (_key: string, value: unknown) =>
    typeof value === 'bigint' ? value.toString() : value;

/**
 * Dead-letter record for a message a processor could not handle. It is appended
 * as an event to the stream `processor-dlq-<processorId>` in the same UmaDB store
 * (read them back with `eventStore.readStream`). Best effort: never throws.
 */
export const storeDlqMessage = async (
    processorId: string,
    message: AnyReadEvent,
    error: unknown,
): Promise<void> => {
    try {
        const eventStore = await findEventstore();
        await eventStore.appendToStream(`processor-dlq-${processorId}`, [
            {
                type: 'ProcessorMessageDeadLettered',
                data: {
                    processorId,
                    message: JSON.parse(
                        JSON.stringify(
                            {type: message.type, data: message.data, metadata: message.metadata},
                            bigIntReplacer,
                        ),
                    ),
                    error: error instanceof Error ? error.message : String(error),
                },
            },
        ]);
    } catch (dlqError) {
        console.error('Failed to write to the processor DLQ:', dlqError);
    }
};
