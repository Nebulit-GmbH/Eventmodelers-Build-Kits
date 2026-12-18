# Pilot: RegisterCustomer (UNCHECKED)

The reference shape for a verified state-change slice. Written from Rattle's documentation (the `sift`
example in its rattle skill) on a machine that cannot run Rattle, so **no part of it has been through the
compiler**. The first run on x86-64 Linux decides the open questions below; fix this folder from what it
prints, then trust the pattern.

Open questions:
- Exact generated names (`decide_register_customer-given`, `loop-x` field names, how `registered.now` is spelled).
- Whether `contains-head`'s `grind` closes, or needs an explicit `elim`.
- Whether a `for &x in registered` early `return` produces the two goals described in `proofs.antt`.
- `u64` ids only: `String` ids would need byte-list reasoning, left out of the pilot.
