import knex, {Knex} from "knex";

export const postgresUrl = process.env.DATABASE_URL ?? "missing-url"

let knexInstance: Knex | null = null;

/** Shared Knex instance for read-model projections and their queries. */
export const getKnexInstance = (): Knex => {
    if (!knexInstance) {
        knexInstance = knex({
            client: 'pg',
            connection: postgresUrl,
            pool: {min: 0, max: 5},
        });
    }
    return knexInstance;
};

export const closeDb = async (): Promise<void> => {
    await knexInstance?.destroy();
    knexInstance = null;
};
