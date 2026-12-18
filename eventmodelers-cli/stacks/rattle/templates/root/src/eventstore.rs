use crate::events::Event;

// In-memory, append-only event store. Process-local: the log is gone when the program exits.
pub struct EventStore {
    events: Vec<Event>,
}

impl EventStore {
    pub fn new() -> EventStore {
        EventStore { events: Vec::new() }
    }

    pub fn all(&self) -> &[Event] {
        &self.events
    }

    pub fn append(&mut self, new_events: Vec<Event>) {
        for e in new_events {
            self.events.push(e);
        }
    }
}
