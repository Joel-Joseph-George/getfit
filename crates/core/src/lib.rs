//! Shared domain logic for GetFit.
//!
//! Pure functions only (no I/O) so the same code runs in the Worker and,
//! if needed, in the browser via WASM.

pub mod recipe;
pub mod store;
pub mod strength;
pub mod sync;

#[cfg(test)]
mod test_db;
