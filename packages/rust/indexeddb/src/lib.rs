#![forbid(unsafe_code)]
#![doc = include_str!("../README.md")]
pub use polymorfa_storage_core as core;
#[cfg(target_arch = "wasm32")]
mod browser;
#[cfg(target_arch = "wasm32")]
pub use browser::{IndexedDbOptions, IndexedDbStorageAdapter};
