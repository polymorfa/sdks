# Polymorfa IndexedDB storage

An IndexedDB adapter for browser applications written in Rust. It keeps Polymorfa events, chats
and messages in the user's browser, with the same schema and merge rules as the Polymorfa Rust
SDK uses on a server.

```sh
cargo add polymorfa-storage-indexeddb
```

The crate needs Rust 1.85 or later. The adapter compiles for `wasm32-unknown-unknown` only.
Bundle the JavaScript that `wasm-bindgen` generates with your application.

This crate does not call the Polymorfa API. Keep project tokens and team keys on your server, and
send events to the browser through your own authenticated route.

## Open a database

```rust,ignore
use polymorfa_storage_indexeddb::core::engine::{Storage, StorageOptions};
use polymorfa_storage_indexeddb::core::{StorageAdapter, StorageResult};
use polymorfa_storage_indexeddb::{IndexedDbOptions, IndexedDbStorageAdapter};
use std::sync::Arc;

async fn open() -> StorageResult<Storage> {
    let adapter = IndexedDbStorageAdapter::new(IndexedDbOptions::new("customer_archive"))?;
    adapter.setup().await?;
    Storage::new(Arc::new(adapter), StorageOptions::default())
}
```

The crate re-exports `polymorfa-storage-core` as `core`. Use `core::sync::apply_event` to store an
event and `core::sync::sync_to_storage` to follow an event source you provide.

## Options

| Field            | Default                 | Meaning                                                                                  |
| ---------------- | ----------------------- | ---------------------------------------------------------------------------------------- |
| `namespace`      | Required                | Starts with a letter. Up to 64 letters, digits, underscores or hyphens.                  |
| `database_name`  | `polymorfa_<namespace>` | Name of the IndexedDB database.                                                          |
| `max_query_rows` | 100,000                 | Most rows one query may scan, up to 1,000,000. A query that exceeds it returns an error. |

A database belongs to the namespace that created it and refuses any other. A namespace separates
data inside one browser origin. It does not control who can read it, because any code on that
origin can open the database.

## Writes and cancellation

Each commit is one IndexedDB transaction of up to 1,000 writes. If a row changed since it was
read, the whole transaction is aborted.

Dropping a running operation aborts its transaction. A transaction that already committed stays
committed, so read the saved rows before you retry.

`close()` releases the database. The next operation opens it again.

## Upgrade an older database

Databases created with schema 2 are refused and left unchanged. Stop other writers, then call
`adapter.upgrade_schema2().await` once before you open the database. The upgrade keeps every row
and aborts if it finds a conflict.

## License

MIT
