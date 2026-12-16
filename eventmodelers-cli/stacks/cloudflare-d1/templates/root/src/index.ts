import { configureApplication } from '@event-driven-io/emmett-honojs';
import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { eventStore } from './common/eventStore';
import { runProcessors } from './common/processors';
import { sliceApis } from './common/slices';
import { systemApi } from './common/systemApi';

const corsOrigins = (
  (env as { CORS_ORIGINS?: string }).CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:3001'
)
  .split(',')
  .map((origin) => origin.trim());

const app = new Hono();

// Outside production, create or update the schema on the first request, so a
// fresh local D1 database works without calling POST /_system/migrations first.
// Production never changes the schema from a request (see scripts/deploy.ts).
if (env.ENVIRONMENT !== 'production') {
  let migrated: Promise<unknown> | undefined;
  app.use('*', async (_context, next) => {
    migrated ??= eventStore.schema.migrate().catch((error: unknown) => {
      migrated = undefined;
      throw error;
    });
    await migrated;
    await next();
  });
}

app.use(
  '*',
  cors({
    origin: corsOrigins,
    credentials: true,
    allowHeaders: ['Content-Type', 'Authorization', 'If-Match', 'correlation_id', 'x-user-id'],
    exposeHeaders: ['ETag', 'Location', 'correlation_id', 'causation_id'],
  }),
);

configureApplication(app, {
  apis: [systemApi(), ...sliceApis],
});

export default {
  fetch: app.fetch,
  // Cron Trigger (wrangler.jsonc "triggers"): drains every automation processor.
  scheduled: (_controller, _env, ctx) => {
    ctx.waitUntil(runProcessors());
  },
} satisfies ExportedHandler<CloudflareBindings>;
