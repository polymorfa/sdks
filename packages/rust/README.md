# Polymorfa Rust SDK

Async Rust client for the Polymorfa Messaging and Platform APIs. Use it on your server to
send and receive WhatsApp messages, manage Connections and run calls.

The crate needs Rust 1.85 or later and a Tokio runtime. It does not compile for WASM. In a
browser, use the `@polymorfa/ui-kit` web components and keep credentials on your server.

## Install

```sh
cargo add polymorfa-sdk
cargo add tokio --features macros,rt-multi-thread
```

On Rust 1.85, let Cargo choose dependency versions that support your compiler. Add this to
`.cargo/config.toml` in your application:

```toml
[resolver]
incompatible-rust-versions = "fallback"
```

## Send a message

```rust,no_run
use polymorfa_sdk::models::{ConversationReference, SendMessageRequest};
use polymorfa_sdk::{ClientOptions, Credential, MessagingClient, RequestOptions};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let credential = Credential::project_token(std::env::var("POLYMORFA_PROJECT_TOKEN")?)?;
    let client = MessagingClient::new(credential, ClientOptions::default())?;

    let message = SendMessageRequest::text(
        ConversationReference::phone("+15551234567"),
        "Your order is ready.",
    );
    let sent = client
        .messages()
        .send("support", &message, RequestOptions::default())
        .await?;
    println!("{}", sent.data.data.receipt.id);
    Ok(())
}
```

`"support"` is the Connection. Pass its ID or its name.

## Clients and credentials

| Client | Use it for | Credentials |
| --- | --- | --- |
| `MessagingClient` | Messages, Connections, chats, groups, channels, calls, media and Testing | Project token, team API key or client token |
| `TeamClient` | Projects, Customers, campaigns, billing, usage, webhooks, SIP and analytics | Team API key |
| `ProjectClient` | The Platform resources of one project | Project token or team API key |
| `signal::SignalClient` | A Signal service you run yourself | The service's own application secret |

`Credential::team_api_key`, `Credential::project_token` and `Credential::client_token` check
the format of a credential. The API checks that it is valid and what it can do.

Treat every credential as an opaque string. Store at least 512 characters and do not parse
the value.

`TeamClient::project` returns a `ProjectClient` for one project:

```rust,no_run
# fn run() -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::{ClientOptions, Credential, TeamClient};

let key = std::env::var("POLYMORFA_API_KEY").expect("POLYMORFA_API_KEY");
let team = TeamClient::new(Credential::team_api_key(key)?, ClientOptions::default())?;
let project = team.project("project-id")?;
# let _ = project;
# Ok(())
# }
```

## Regions

A Connection lives in one region and answers only there. Set `region` to the region of the
Connections you work with. The default is `Eu`.

```rust,no_run
# fn run(credential: polymorfa_sdk::Credential) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::{ClientOptions, MessagingClient, MessagingRegion};

let brazil = MessagingClient::new(
    credential,
    ClientOptions {
        region: MessagingRegion::Br,
        ..Default::default()
    },
)?;
# let _ = brazil;
# Ok(())
# }
```

Set it on `TeamClient` and `ProjectClient` too. Campaigns, events, voice files and Connection
reads are answered in the Connection's region.

To read the region from configuration, parse it: `"br".parse::<MessagingRegion>()?`.

The SDK sends each request to the service that answers it:

- Platform: `https://eu.platform.polymorfa.com`
- Messaging: `https://{region}.messaging.polymorfa.com`

Set `base_url` to send every request to one origin, such as a local server or a proxy.
`platform_base_url` and `messaging_base_url` replace one service and take precedence. An origin
must use HTTPS, except on localhost. Credentials go only to these origins.

## Requests

Every method returns `Result<ApiResponse<T>>`. `data` holds the response and `metadata` holds
the status, request ID, attempts and headers.

`ClientOptions` sets the API version, timeout (30 seconds), retries (2), proxy and HTTP client
for every request. `RequestOptions` changes one request:

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::RequestOptions;
use std::time::Duration;

let connection = client
    .connections()
    .retrieve(
        "support",
        RequestOptions {
            timeout: Some(Duration::from_secs(5)),
            ..Default::default()
        },
    )
    .await?;
println!("{} {:?}", connection.data.data.status, connection.metadata.request_id);
# Ok(())
# }
```

Set `cancellation` to a `CancellationToken` from `tokio-util` to stop a request.

Responses accept fields and values added after this version. An enum value the SDK does not
know becomes `Unrecognized`, with the original value inside.

### Routes without a method

`raw` calls any API path with the client's credential, retries and errors. If the route is
newer than this SDK, name its service.

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::{ApiService, RequestOptions};
use reqwest::Method;

let result = client
    .raw::<serde_json::Value>(
        Method::GET,
        "/messaging/support/new-route",
        &Default::default(),
        None,
        RequestOptions {
            service: Some(ApiService::Messaging),
            ..Default::default()
        },
    )
    .await?;
# let _ = result;
# Ok(())
# }
```

## Retries and uncertain outcomes

The SDK retries connection failures, timeouts and the statuses 408, 409, 429 and 5xx. It
retries only:

- reads
- writes that carry an idempotency key

It follows `Retry-After` and stops when the API returns a stored result.

Message sends, reactions, outbound calls, campaign sends, function invocations, and webhook,
event replay, delivery retry and Customer writes get a generated key when you do not set one. Set your own
key when your application can repeat the operation:

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient, message: &polymorfa_sdk::models::SendMessageRequest) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::RequestOptions;

client
    .messages()
    .send(
        "support",
        message,
        RequestOptions {
            idempotency_key: Some("order-1042-ready".into()),
            ..Default::default()
        },
    )
    .await?;
# Ok(())
# }
```

Other writes are sent once. When a write fails with `ErrorKind::Connection`, `Timeout` or
`Cancelled`, the API may have applied it. Read the resource before you send the write again, or
repeat it with the same idempotency key.

Some operations finish later and return an `operation_id`. Read it with
`messages().operation_status` or `operations()`.

## Errors

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient, message: &polymorfa_sdk::models::SendMessageRequest) {
use polymorfa_sdk::ErrorKind;

match client.messages().send("support", message, Default::default()).await {
    Ok(sent) => println!("sent {}", sent.data.data.receipt.id),
    Err(error) if error.kind == ErrorKind::RateLimit => println!("slow down"),
    Err(error) => eprintln!(
        "{:?} {:?} (request {:?})",
        error.kind, error.code, error.request_id
    ),
}
# }
```

`kind` groups errors. `code` is the API's error code and stays open to new values;
`POLYMORFA_ERROR_CODES` lists the documented ones. Include `request_id` when you contact
support. Error messages do not contain credentials or signed URLs.

## Pagination

Cursor lists return a `CursorPage`. Read one page at a time with `next_page`, or stream every
item:

```rust,no_run
# async fn run(team: &polymorfa_sdk::TeamClient) -> polymorfa_sdk::Result<()> {
use futures_util::{pin_mut, TryStreamExt};
use polymorfa_sdk::models::EventListParameters;

let page = team
    .events()
    .list(
        &EventListParameters {
            event_type: Some("message.received".into()),
            ..Default::default()
        },
        Default::default(),
    )
    .await?;
let events = page.into_stream();
pin_mut!(events);
while let Some(event) = events.try_next().await? {
    println!("{}", event.id);
}
# Ok(())
# }
```

Some lists return a page with `next_cursor` instead. Pass that cursor in the next request.
`raw_paginate` does the same for a raw route.

## Usernames

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::models::{ConversationReference, SendMessageRequest};

let person = ConversationReference::username("example").with_username_key("AB12CD");
client
    .messages()
    .send("support", &SendMessageRequest::text(person, "Hello"), Default::default())
    .await?;
# Ok(())
# }
```

`username` works on Linked Devices Connections with usernames turned on. Send
`username_key` only when the person protects their username with a key: 4
digits, or 6 uppercase letters and digits. A username can move to another
person, so store the `id` from the response and use it for later messages.

Manage the Connection's own username through `profile()`:

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::account::{SetProfileUsernameKeyRequest, SetProfileUsernameRequest};

let profile = client.profile();
let check = profile.check_username("support", "acme", Default::default()).await?;
if check.data.data.available {
    let body = SetProfileUsernameRequest { username: "acme".into() };
    profile.set_username("support", &body, Default::default()).await?;
}
let body = SetProfileUsernameKeyRequest { key: "0042".into() };
profile.set_username_key("support", &body, Default::default()).await?;
# Ok(())
# }
```

`get_username` reads the username and whether it has a key.
`delete_username_key` removes the key. `delete_username` removes both.

`identities().resolve` finds the ID behind a username. A missing key returns
`username_key_required`, and too many wrong keys return
`username_key_rate_limited`. Stop trying when you see that code.

A username key works like a password. `UsernameKey` prints as redacted. Do not
log it or put it in an error report. The API never returns it, so store the key
you set.

## Webhooks

Verify the exact bytes you received before you parse them. `construct_delivery` checks the
`X-Webhook-Signature` header and returns one event or a batch.

```rust,no_run
use polymorfa_sdk::webhooks::{construct_delivery, WebhookDelivery, WebhookEvent};

fn handle(body: &[u8], signature: &str, secret: &str) -> polymorfa_sdk::Result<()> {
    let events = match construct_delivery(body, signature, secret)? {
        WebhookDelivery::Single(event) => vec![*event],
        WebhookDelivery::Batch(batch) => batch.events,
    };
    for event in events {
        // Deliveries can repeat. Skip an ID you already processed.
        println!("{}", event.envelope().id);
        if let WebhookEvent::MessageReceived { payload, .. } = event {
            println!("{:?}", payload);
        }
    }
    Ok(())
}
```

Return a 2xx status after you store the event. An event type newer than the SDK keeps its
envelope and JSON payload. `webhooks::create_fixture` signs an event for your own tests, and
`webhooks::verify_flow_forward_signature` checks forwarded Flow requests.

Create a webhook with `client.webhooks()`, `team.webhooks()` or `project.webhooks()`.
`phone_offline_start_day` sets when `connection.phone_offline` events start, from day 7 to
day 13.

### Read events without a webhook

`events().stream` follows a project's events and reconnects from the last cursor:

```rust,no_run
# async fn run(project: &polymorfa_sdk::ProjectClient) -> polymorfa_sdk::Result<()> {
use futures_util::TryStreamExt;
use polymorfa_sdk::stream::EventStreamOptions;

let mut events = project
    .events()
    .stream(EventStreamOptions::default())?
    .into_stream();
while let Some(item) = events.try_next().await? {
    println!("{} {}", item.cursor, item.event.id);
}
# Ok(())
# }
```

## Media

Send media from a public URL or as base64:

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::models::{
    ConversationReference, MediaContent, MessageContent, SendMessageRequest,
};

let image = MediaContent::url("https://example.com/receipt.jpg").into();
let mut message =
    SendMessageRequest::text(ConversationReference::phone("+15551234567"), "");
message.content = MessageContent::Image { image };
client.messages().send("support", &message, Default::default()).await?;
# Ok(())
# }
```

Stickers and sticker packs use `MessageContent::Sticker` and `MessageContent::StickerPack`.

`client.media()` reads and downloads media that Polymorfa stores. To download a file from
WhatsApp with the `media` value of a message webhook:

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient, media: String) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::media::{MediaDownloadOptions, WhatsAppMediaInput, WhatsAppMediaMessage};

let file = client
    .media()
    .download_from_whatsapp_stream(
        &WhatsAppMediaInput::Message(WhatsAppMediaMessage {
            message_type: "image".into(),
            media: Some(media),
        }),
        MediaDownloadOptions::default(),
    )
    .await?
    .into_bytes()
    .await?;
println!("{} bytes of {}", file.bytes.len(), file.mimetype);
# Ok(())
# }
```

The SDK decrypts the file and checks its hashes before it returns any bytes. Media descriptors
contain the keys to a file, so store them as secrets.

To upload a file yourself, encrypt it on your server and send its descriptor:

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient, bytes: Vec<u8>) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::media_descriptor::{media_send_descriptor, MediaSendMetadata};
use polymorfa_sdk::media_encrypt::{MediaEncryptionOptions, UploadMediaType};
use polymorfa_sdk::media_upload::MediaSource;

let upload = client
    .whatsapp_media()
    .upload_relay(
        "support",
        MediaSource::Bytes(bytes),
        MediaEncryptionOptions::new(UploadMediaType::Document),
        Default::default(),
    )
    .await?;
let descriptor = media_send_descriptor(
    &upload.info,
    &upload.location,
    MediaSendMetadata {
        mimetype: Some("application/pdf".into()),
        ..Default::default()
    },
)?;
# let _ = descriptor;
# Ok(())
# }
```

`upload_direct` sends the encrypted file to WhatsApp without passing through Polymorfa. It needs
a server credential. `media_upload_transport` lets you supply your own upload code.

## Calls

`client.calls()` controls calls over HTTP: place, answer, reject, end and list a Connection's
call history. `CallsClient` also carries the audio and video.

```rust,no_run
# async fn run(credential: polymorfa_sdk::Credential) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::calls_runtime::{
    AnswerOptions, CallDestination, CallsClient, CallsClientOptions, CallsEvent, PlaceOptions,
};
use polymorfa_sdk::calls_token::CallsTokenSource;

let calls = CallsClient::new(
    CallsTokenSource::static_credential(credential)?,
    CallsClientOptions::new("support"),
)?;
let mut events = calls.subscribe();
calls.connect().await?;

let call = calls
    .place(
        CallDestination::Phone("+15551234567".into()),
        PlaceOptions::default(),
    )
    .await?;
println!("calling {}", call.id());

while let Ok(event) = events.recv().await {
    match event {
        CallsEvent::Incoming(call) => call.answer(AnswerOptions::default()).await?,
        CallsEvent::Ended { .. } => break,
        _ => {}
    }
}
calls.disconnect().await?;
# Ok(())
# }
```

Write audio with `call.write_audio` as 16-bit PCM and video with `call.write_video` as H.264.
Set the client's `region` in `CallsClientOptions::client`. Host controls for a call with a
waiting room are `set_approval_required`, `admit_participant` and `deny_participant`.

Call settings, transfers, SIP trunks and call records have their own resources:
`client.voip()`, `team.sip_trunks()`, `team.call_policy()` and `team.calls()`. Turning on a
setting that has feature terms can take `accept_terms` with the version you accept, and
`terms_locale` for its language. `team.feature_terms()` returns both.

## Testing

`client.testing()` controls Test Connections. Every call takes the project ID first. A real
Connection returns `resource_not_found`.

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::testing::{TestEventFixture, TriggerTestEventRequest};

let testing = client.testing();
let phone = testing.get_phone("project-id", "test-support", Default::default()).await?;
println!("online: {}", phone.data.online);

testing
    .trigger_event(
        "project-id",
        "test-support",
        &TriggerTestEventRequest {
            event: TestEventFixture::MessageReceived,
            overrides: None,
            from_connection: None,
        },
        Default::default(),
    )
    .await?;
# Ok(())
# }
```

Test Connections that use the Cloud API method can also simulate customers, hold or fail
deliveries and move message statuses. See `get_cloud`, `send_cloud_inbound`,
`create_cloud_delivery_override` and `set_cloud_outbound_status`.

## More examples

### Link a Connection

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::models::{
    CreateQuickLinkRequest, QuickLinkAutoRegionTarget, QuickLinkRegion,
};

let link = client
    .quick_links()
    .create(
        &CreateQuickLinkRequest {
            project_id: Some("project-id".into()),
            region: Some(QuickLinkRegion::Auto),
            auto_region_target: Some(QuickLinkAutoRegionTarget::Customer),
            ..Default::default()
        },
        Default::default(),
    )
    .await?;
println!("{}", link.data.data.url);
# Ok(())
# }
```

### Give a browser a short-lived token

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::connections::{ClientTokenTarget, MintClientTokenRequest};

let token = client
    .client_tokens()
    .mint(
        &MintClientTokenRequest {
            ephemeral_id: "visitor-1042".into(),
            ttl_seconds: Some(900),
            target: ClientTokenTarget::Connection {
                connection: "support".into(),
                allow: None,
            },
        },
        Default::default(),
    )
    .await?;
# let _ = token;
# Ok(())
# }
```

### Stickers

```rust,no_run
# async fn run(client: &polymorfa_sdk::MessagingClient) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::stickers::{ListStickersParams, StickerCollection};

let favorites = client
    .stickers()
    .list(
        "support",
        &ListStickersParams {
            collection: Some(StickerCollection::Favorite),
            ..Default::default()
        },
        Default::default(),
    )
    .await?;
# let _ = favorites;
# Ok(())
# }
```

Listing stored stickers needs HMS on the Connection.

### Feature terms

```rust,no_run
# async fn run(team: &polymorfa_sdk::TeamClient) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::feature_terms::ListFeatureTermsParams;

let terms = team
    .feature_terms()
    .list(&ListFeatureTermsParams::default(), Default::default())
    .await?;
for item in terms.data.data.items {
    println!("{}: accepted {}", item.title, item.accepted);
}
# Ok(())
# }
```

`accept` records an acceptance. It does not turn the feature on.

### SIP addresses

```rust,no_run
# async fn run(team: &polymorfa_sdk::TeamClient) -> polymorfa_sdk::Result<()> {
use polymorfa_sdk::sip::SipEndpoint;

let regions = team.sip_trunks().endpoint(Default::default()).await?.data;
if let SipEndpoint::Hosted { host, .. } = regions.eu {
    println!("{host}");
}
# Ok(())
# }
```

### Follow request logs

```rust,no_run
# async fn run(project: &polymorfa_sdk::ProjectClient) -> polymorfa_sdk::Result<()> {
use futures_util::{pin_mut, TryStreamExt};
use polymorfa_sdk::request_logs::TailRequestLogs;

let logs = project.request_logs().tail(TailRequestLogs::default(), Default::default());
pin_mut!(logs);
while let Some(log) = logs.try_next().await? {
    println!("{:?}", log);
}
# Ok(())
# }
```

## Beta features

These methods work only for teams enrolled in the beta. Other teams get
`403 feature_unavailable`:

- campaign frequency caps, saved audience segments, drips and follow-ups
- stored Cloud catalogs and marketing message status
- Official API group pictures and webhook batching

## Keep data in your own database

The `storage` module saves events and history to a database you run. Choose an adapter with a
Cargo feature:

| Feature | Adapter |
| --- | --- |
| none | `storage::d1` for a Cloudflare D1 Worker you host, and an in-memory adapter |
| `storage-sql` | PostgreSQL, MySQL and SQLite |
| `storage-libsql` | libSQL and Turso |
| `storage-dynamodb` | DynamoDB |
| `storage-mongodb` | MongoDB with a replica set |
| `storage-firestore` | Firestore |
| `storage-s3` | Media files in S3 or a compatible store |

```rust,no_run
# async fn run() -> Result<(), Box<dyn std::error::Error>> {
# #[cfg(feature = "storage-sql")] {
use polymorfa_sdk::storage::sql::{SqlDialect, SqlStorageAdapter, SqlStorageOptions};
use polymorfa_sdk::storage::{Storage, StorageOptions};
use std::sync::Arc;

let adapter = SqlStorageAdapter::connect(
    SqlDialect::Postgres,
    &std::env::var("DATABASE_URL")?,
    SqlStorageOptions::default(),
)
.await?;
let storage = Storage::new(Arc::new(adapter), StorageOptions::default())?;
# let _ = storage;
# }
# Ok(())
# }
```

Adapters use your database credentials, never a Polymorfa credential. Call
`storage_sync::apply_verified_event` after `construct_event` verifies a webhook, or pass
`storage_sync::NativeStorageEventSource` to `storage::sync::sync_to_storage` to follow events.
Both save the event before they acknowledge it, and skip an event they already saved.

For Supabase, `storage::sql::supabase_preset` returns the tables and row-level security
policies to install in your own migration.

Encrypted history arrives as a descriptor. `history_chunks::download_history_chunk` downloads,
verifies and decodes it, up to 512 MiB of decoded data by default.

## Signal service

If you run the Signal service for zero-knowledge Connections, `signal::SignalClient` sends
messages, reads events and acknowledges them. Its application secret is separate from your
Polymorfa credentials. Save each event before you call `ack`, because the service can deliver
it again. `signal::verify_signal_webhook` checks the service's webhooks.

## License

MIT
