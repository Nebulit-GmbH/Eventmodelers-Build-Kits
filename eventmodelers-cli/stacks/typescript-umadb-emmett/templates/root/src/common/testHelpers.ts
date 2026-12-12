import type {Event} from '@event-driven-io/emmett';
import type {Knex} from 'knex';
import type {Projection} from './readModel';
import {execSync} from 'child_process';
import {writeFileSync, unlinkSync} from 'fs';
import {tmpdir} from 'os';
import {join} from 'path';

/**
 * Real, throw-away UmaDB (embedded Rust server, no Docker) for integration tests:
 *
 *   await withUmaDbEventStore(async (eventStore) => { ... });
 */
export {withUmaDbEventStore} from '@umadb/emmett/testing';

/**
 * Feed events to a projection as one batch, exactly as the consumer would
 * (inside a transaction on `db`). Use the database of a Testcontainers Postgres with the
 * real migrations applied (`runFlywayMigrations`).
 *
 *   await given(MyProjection, db, [{type: 'Added', data: {...}}]);
 */
export const given = async <E extends Event>(
    projection: Projection<E>,
    db: Knex,
    events: Array<Pick<E, 'type' | 'data'> & { metadata?: Record<string, unknown> }>,
    streamName = 'test-stream',
): Promise<void> => {
    const recorded = events.map((event, index) => {
        const position = BigInt(index + 1);
        return {
            ...event,
            metadata: {
                ...event.metadata,
                messageId: `test-${position}`,
                streamName,
                streamPosition: position,
                globalPosition: position,
            },
        };
    });
    await db.transaction((trx) => projection.handle(recorded as any, {db: trx}) as Promise<void>);
};

export async function runFlywayMigrations(connectionString: string): Promise<void> {
    const url = new URL(connectionString);
    const jdbcUrl = `jdbc:postgresql://${url.hostname}:${url.port || 5432}${url.pathname}`;
    const tempConfigPath = join(tmpdir(), `flyway-test-${Date.now()}.conf`);

    const config = `
flyway.url=${jdbcUrl}
flyway.user=${url.username}
flyway.password=${url.password}
flyway.locations=filesystem:${join(process.cwd(), 'migrations')}
flyway.schemas=public
flyway.placeholderReplacement=false
flyway.validateOnMigrate=true
flyway.cleanDisabled=false
`;

    try {
        writeFileSync(tempConfigPath, config, 'utf8');
        execSync(`flyway -configFiles=${tempConfigPath} migrate`, {stdio: 'pipe', encoding: 'utf8'});
    } catch (error: any) {
        console.error('Flyway migration failed:', error.message);
        if (error.stdout) console.error('STDOUT:', error.stdout);
        if (error.stderr) console.error('STDERR:', error.stderr);
        throw new Error(`Flyway migration failed: ${error.message}`);
    } finally {
        try {
            unlinkSync(tempConfigPath);
        } catch {
            // ignore
        }
    }
}
