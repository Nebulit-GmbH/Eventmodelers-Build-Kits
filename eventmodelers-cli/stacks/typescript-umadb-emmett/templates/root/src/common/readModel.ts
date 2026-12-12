import {projection as emmettProjection, type Event, type ProjectionDefinition} from '@event-driven-io/emmett';
import type {UmaDbReadEventMetadata} from '@umadb/emmett';
import type {Knex} from 'knex';

/** What every projection's `handle` / `truncate` receives next to the events. */
export type ProjectionContext = { db: Knex };

/**
 * An Emmett projection (`projection()` from @event-driven-io/emmett) over UmaDB
 * events that writes to Postgres. `handle` gets a batch of events plus a `db`
 * that is ONE transaction shared with the projection's checkpoint update
 * (see projections.ts): rows and position commit or roll back together.
 * Use that `db` for every statement — never the shared Knex instance.
 */
export type Projection<E extends Event = Event> = ProjectionDefinition<E, UmaDbReadEventMetadata, ProjectionContext>;

export const projection = <E extends Event>(definition: Projection<E>): Projection<E> => {
    if (!definition.name) {
        throw new Error('Projection: name is required (it is the checkpoint key)');
    }
    if (definition.canHandle.length === 0) {
        throw new Error(`Projection ${definition.name}: canHandle must list at least one event type`);
    }
    return emmettProjection<E, UmaDbReadEventMetadata, ProjectionContext>(definition);
};
