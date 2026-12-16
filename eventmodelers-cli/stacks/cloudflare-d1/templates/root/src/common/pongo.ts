import { pongoClient } from '@event-driven-io/pongo';
import { d1Driver } from '@event-driven-io/pongo/cloudflare';
import { env } from 'cloudflare:workers';

// Read side: slices query their read model collections through this client.
// The event store owns the schema (it creates every projection's collection on
// migration), so this client never migrates anything itself.
export const pongoDb = pongoClient({
  driver: d1Driver,
  database: env.DB,
  schema: { autoMigration: 'None' },
  errors: { throwOnOperationFailures: true },
}).db();
