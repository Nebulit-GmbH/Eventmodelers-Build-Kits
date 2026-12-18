// One enum for every domain event of the model. Build slices append variants here, never
// duplicate one: check for an existing variant first. Variant name = event title, fields =
// slice.json `events[].fields[]` in order.
#[derive(Clone, Debug, PartialEq)]
pub enum Event {
    // e.g. CustomerRegistered { customer_id: String, email: String },
}
