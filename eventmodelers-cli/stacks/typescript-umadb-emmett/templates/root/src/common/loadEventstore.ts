import {connectUmaDbEventStore, type UmaDbEventStore} from '@umadb/emmett';

export const umaDbUrl = process.env.UMADB_URL ?? 'http://localhost:50051';

let eventStoreInstance: Promise<UmaDbEventStore> | null = null;

/**
 * The one shared UmaDB-backed Emmett event store. Reuse this instance — never
 * connect a second client. Emmett stream names are stored as UmaDB tags
 * (`stream:<name>`), stream versions are UmaDB sequence positions.
 */
export const findEventstore = (): Promise<UmaDbEventStore> => {
    if (!eventStoreInstance) {
        eventStoreInstance = connectUmaDbEventStore(umaDbUrl, {
            apiKey: process.env.UMADB_API_KEY || undefined,
        });
    }
    return eventStoreInstance;
};

export const closeEventstore = async (): Promise<void> => {
    if (!eventStoreInstance) return;
    const store = await eventStoreInstance;
    store.close();
    eventStoreInstance = null;
};
