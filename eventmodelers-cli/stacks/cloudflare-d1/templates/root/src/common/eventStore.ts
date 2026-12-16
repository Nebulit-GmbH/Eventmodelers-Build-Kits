import { projections } from '@event-driven-io/emmett';
import {
  getSQLiteEventStore,
  type SQLiteProjectionDefinition,
} from '@event-driven-io/emmett-sqlite';
import { d1EventStoreDriver } from '@event-driven-io/emmett-sqlite/cloudflare';
import { env } from 'cloudflare:workers';

// Slices register their read model projections here (build-state-view skill).
// Inline projections update their read models in the same D1 transaction that
// appends the events, so a read never lags behind a write.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const readModelProjections: SQLiteProjectionDefinition<any>[] = [
];

export const eventStore = getSQLiteEventStore({
  driver: d1EventStoreDriver,
  database: env.DB,
  projections: projections.inline(readModelProjections),
  schema: {
    autoMigration: env.ENVIRONMENT === 'production' ? 'None' : 'CreateOrUpdate',
  },
});
