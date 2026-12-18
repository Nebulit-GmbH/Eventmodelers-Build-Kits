// src/slices/customers/register_customer_flow.rs   (Rust dialect: safe, tested, not proved correct)
use crate::events::Event;
use crate::eventstore::EventStore;
use super::register_customer::decide_register_customer;

pub struct RegisterCustomer {
    pub customer_id: u64, // idAttribute
    pub email: String,
}

// Projection: the facts the decision depends on. Trusted glue, covered by the tests below.
fn registered_ids(history: &[Event]) -> Vec<u64> {
    let mut ids: Vec<u64> = Vec::new();
    for e in history {
        if let Event::CustomerRegistered { customer_id, .. } = e {
            ids.push(*customer_id);
        }
    }
    ids
}

pub fn handle(store: &mut EventStore, cmd: RegisterCustomer) -> Result<(), String> {
    let ids = registered_ids(store.all());
    match decide_register_customer(&ids, cmd.customer_id) {
        Some(id) => {
            store.append(vec![Event::CustomerRegistered { customer_id: id, email: cmd.email }]);
            Ok(())
        }
        None => Err("customer already registered".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registers_new_customer() {
        let mut store = EventStore::new();
        assert!(handle(&mut store, RegisterCustomer { customer_id: 1, email: "a@b.c".to_string() }).is_ok());
        assert_eq!(store.all().len(), 1);
    }

    #[test]
    fn rejects_already_registered_customer() {
        let mut store = EventStore::new();
        let _ = handle(&mut store, RegisterCustomer { customer_id: 1, email: "a@b.c".to_string() });
        assert!(handle(&mut store, RegisterCustomer { customer_id: 1, email: "x@y.z".to_string() }).is_err());
        assert_eq!(store.all().len(), 1);
    }
}
