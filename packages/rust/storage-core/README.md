# Polymorfa storage core

The storage schema, merge rules and engine behind the Polymorfa Rust SDK. Use it to keep
Connections, chats, messages, media records and receipts in a database you run.

Most applications do not add this crate directly:

- On a server, use `polymorfa_sdk::storage`. It re-exports this crate and adds adapters for
  PostgreSQL, MySQL, SQLite, libSQL, DynamoDB, MongoDB, Firestore and Cloudflare D1.
- In a browser, use `polymorfa-storage-indexeddb`.

Add it yourself when you write your own adapter or share storage code between a server and WASM:

```sh
cargo add polymorfa-storage-core
```

The crate needs Rust 1.85 or later. It makes no network requests and holds no Polymorfa
credentials. Nothing is stored until you call it.

## Apply an event

`Storage` takes any `StorageAdapter`. `MemoryAdapter` keeps rows in memory, which suits
tests.

```rust
use polymorfa_storage_core::engine::{Storage, StorageOptions};
use polymorfa_storage_core::memory::MemoryAdapter;
use polymorfa_storage_core::reducer::events::StorageEvent;
use polymorfa_storage_core::sync::{apply_event, ApplyEventOptions};
use polymorfa_storage_core::StorageResult;
use std::sync::Arc;

async fn save(event: &StorageEvent) -> StorageResult<bool> {
    let storage = Storage::new(
        Arc::new(MemoryAdapter::new()),
        StorageOptions::default(),
    )?;
    let result = apply_event(&storage, event, ApplyEventOptions::default()).await?;
    Ok(result.applied)
}
```

`applied` is `false` when the event was already stored, so a redelivered event is safe to apply
again. `reducer::events::STORED_EVENT_TYPES` lists the event types that write rows.

For webhooks, verify the signature first. Then pass the event to `StorageWebhookHandler::handle`
and return a successful HTTP status only after it succeeds.

## Follow an event stream

`sync::sync_to_storage` reads a `StorageEventSource` from the saved cursor. For each event it
stores the rows, saves the cursor and then acknowledges the event.

- A missing event body stops the sync unless you set `require_payload` to `false`.
- A gap in event retention stops the sync. Reconcile the missing history before you resume.
- `StorageSyncStop::stop` finishes the current event and then returns.
- Dropping the future can interrupt a write whose outcome you cannot see. Run the sync again: it
  resumes from the saved cursor and skips stored events.

## Store history

History events carry chunks that your application decodes. Set the decoder that matches how you
receive history:

- `decode_history` takes a `HistoryChunkDecoder` for archived history.
- `decode_history_descriptor` takes a `HistoryDescriptorDecoder` for history delivered as a media
  or inline descriptor. Your decoder downloads and decodes the chunk, then returns a
  `HistorySyncChunk`.

A descriptor event without a decoder returns an error and saves nothing. To record that the event
was seen without storing its messages, set `history_descriptor_mode` to
`HistoryDescriptorMode::MetadataOnly`. The event then counts as stored, so you cannot import its
messages by replaying it later.

## Write an adapter

Implement `StorageAdapter` for your database. `commit` must apply all its writes or none, and must
refuse a write whose revision has changed. The engine uses a lease per Connection, so two workers
cannot write the same Connection at once.

On native targets adapters are `Send + Sync`. On WASM those bounds do not apply.

## License

MIT
