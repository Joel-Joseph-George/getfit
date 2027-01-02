//! Shared domain logic for GetFit.
//!
//! Pure functions only (no I/O) so the same code runs in the Worker and,
//! if needed, in the browser via WASM.

pub mod feedback;
pub mod google;
pub mod health;
pub mod invite;
pub mod push;
pub mod recipe;
pub mod session;
pub mod store;
pub mod strength;
pub mod sync;

#[cfg(test)]
mod test_db;
