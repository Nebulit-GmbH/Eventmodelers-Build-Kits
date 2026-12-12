import {umaDbEventStoreConsumer, type UmaDbEventStore} from '@umadb/emmett';
import type {Knex} from 'knex';
import {getKnexInstance} from './db';
import type {Projection} from './readModel';

/**
 * Register every state-view projection here (one import + one array entry per slice).
 */
export const projections: Projection<any>[] = [
    // {SliceName}Projection,
];

const CHECKPOINTS = 'projection_checkpoints';

const consumers: Array<ReturnType<typeof umaDbEventStoreConsumer>> = [];

const ensureCheckpointTable = (db: Knex) =>
    db.raw(`CREATE TABLE IF NOT EXISTS ${CHECKPOINTS} (
        projection_name TEXT PRIMARY KEY,
        position        BIGINT NOT NULL
    )`);

/**
 * One UmaDB consumer per projection (a failing projection stops on its own and
 * does not take the others down). Each batch of events is applied and the last
 * position stored in the same Postgres transaction, so a restart resumes exactly
 * after the last committed event.
 *
 * Rebuild read models from the full history: start once with
 * `REBUILD_PROJECTIONS=NameA,NameB` (or `all`). That runs each projection's
 * `truncate` and clears its checkpoint before it replays from the first event.
 */
export const startProjections = async (eventStore: UmaDbEventStore): Promise<void> => {
    const db = getKnexInstance();
    await ensureCheckpointTable(db);

    const rebuild = (process.env.REBUILD_PROJECTIONS ?? '').split(',').map((n) => n.trim()).filter(Boolean);

    for (const projection of projections) {
        const name = projection.name!;

        if (rebuild.includes('all') || rebuild.includes(name)) {
            await db.transaction(async (trx) => {
                await projection.truncate?.({db: trx});
                await trx(CHECKPOINTS).where({projection_name: name}).delete();
            });
            console.log(`Projection ${name}: truncated, replaying from the first event`);
        }

        const checkpoint = await db(CHECKPOINTS).where({projection_name: name}).first();

        const consumer = umaDbEventStoreConsumer({eventStore});
        consumer.projector({
            processorId: `projection-${name}`,
            query: {items: [{types: projection.canHandle}]},
            startFrom: checkpoint ? BigInt(checkpoint.position) : 'start',
            storeCheckpoints: false,
            eachBatch: (events) =>
                db.transaction(async (trx) => {
                    await projection.handle(events as any, {db: trx});
                    await trx(CHECKPOINTS)
                        .insert({projection_name: name, position: events[events.length - 1].metadata.globalPosition.toString()})
                        .onConflict('projection_name')
                        .merge();
                }),
        });
        consumer.start().catch((err) =>
            console.error(`Projection ${name} stopped:`, err),
        );
        consumers.push(consumer);
    }
};

export const stopProjections = async (): Promise<void> => {
    await Promise.allSettled(consumers.splice(0).map((c) => c.stop()));
};
