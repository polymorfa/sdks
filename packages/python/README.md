# Polymorfa Python SDK

The async Python client for the Polymorfa API. Use it on your server to send and receive WhatsApp messages, take calls, run campaigns and manage your team.

It needs Python 3.10 or newer. It does not run in browsers.

- [API documentation](https://docs.polymorfa.com)
- [Runnable examples](https://github.com/polymorfa/sdks/tree/main/examples/python)

## Install

```sh
pip install polymorfa-sdk
```

The import name is `polymorfa`. Some features need an extra, for example `pip install "polymorfa-sdk[calls]"`:

| Extra                                                                                        | What it adds                                         |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `calls`                                                                                      | Call audio and video (`CallsClient`)                 |
| `history`                                                                                    | Decoding of history sync chunks                      |
| `fastapi`, `django`                                                                          | The web frameworks used with the webhook helpers     |
| `s3`                                                                                         | An S3 client for moving media to and from a bucket   |
| `postgres`, `mysql`, `libsql`, `mongodb`, `dynamodb`, `firestore`, `cosmos`, `convex`          | The driver for storing messages in your own database |

## Send a message

```python
import asyncio
import os

from polymorfa import AsyncMessagingClient, Credential


async def main() -> None:
    credential = Credential("team_api_key", os.environ["POLYMORFA_API_KEY"])
    async with AsyncMessagingClient(credential) as messaging:
        sent = await messaging.messages.send(
            "support",
            {
                "conversation": {"phoneNumber": "+15551234567"},
                "content": {"text": "Your order has shipped"},
            },
        )
        print(sent.data["data"]["id"], sent.metadata.request_id)


asyncio.run(main())
```

`"support"` is the Connection, the WhatsApp account that sends the message.

## Clients

| Client                 | Use it for                                                                  |
| ---------------------- | --------------------------------------------------------------------------- |
| `AsyncMessagingClient` | Messages, chats, contacts, groups, media, calls and everything on WhatsApp  |
| `AsyncClient`          | Team resources: projects, Customers, campaigns, webhooks, billing and usage |
| `AsyncProjectClient`   | The same kind of resources, limited to one project                          |
| `CallsClient`          | Live calls with audio and video                                             |
| `AsyncSystemClient`    | Service status and health. It needs no credential                           |
| `AsyncBridgeClient`    | Region lookup for a project token                                           |

Use each client as an async context manager, or call `await client.close()` when you finish. Create one client and share it, because each client owns a connection pool.

`client.project(project_id)` returns a project view of a team client. The view shares the team client's connection pool, so close the team client last. Every path the view calls stays inside that project.

```python
async with AsyncClient(Credential("team_api_key", api_key)) as client:
    project = client.project("project_123")
    events = await project.events.list({"limit": 25})
    for event in events.items:
        print(event["id"], event["type"])
```

## Credentials

Pass the complete value from the Console. Do not parse it or assume a fixed length.

| Kind             | Where it works                                                                    |
| ---------------- | --------------------------------------------------------------------------------- |
| `team_api_key`   | Your server. It reaches every project in the team                                 |
| `project_token`  | Your server. It reaches one project                                               |
| `client_token`   | A short-lived token for a browser or app. It can do only what you allowed         |

```python
client = AsyncMessagingClient(Credential("project_token", project_token))
```

Keep team keys and project tokens on your server. To let a browser or mobile app send messages, mint a client token and return it to your signed-in user:

```python
minted = await messaging.client_tokens.mint(
    {
        "ephemeralId": "user-42",
        "connection": "support",
        "allow": ["send_message", "chats_read"],
        "ttlSeconds": 900,
    }
)
token = minted.data["data"]["token"]
```

## Regions

Each WhatsApp account lives in one region. Set `region` to match it. The default is `"eu"`.

```python
client = AsyncMessagingClient(credential, region="br")
```

| Host                                       | What it serves                                                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `https://{region}.messaging.polymorfa.com` | Connections, messages, media, calls and Testing, with the webhooks, events, campaigns, call records and other data that stay in the region |
| `https://eu.platform.polymorfa.com`        | Account data: projects, Customers, QuickLinks, client tokens, members, billing and feature terms                                           |

If you work in more than one region, create one client for each. A team client with `region="br"` lists the webhooks and events of the Brazil region.

The client picks the host for each request. It never sends your credential to another host and does not follow API redirects.

For a proxy or a local test server, set `base_url` to send everything to one origin, or set `platform_base_url` and `messaging_base_url` separately. Hosts must use HTTPS unless they are on localhost.

## Requests and responses

Request bodies and responses are typed dictionaries that use the field names of the API. Every method returns an `ApiResponse` with two attributes:

- `data` is the response body. Messaging methods, and some team methods, keep the API envelope, so the result is in `response.data["data"]`. The types show which shape each method returns.
- `metadata` holds `status`, `request_id`, `attempts`, `headers` and `operation_id`.

The API can add fields and values at any time. The SDK keeps fields it does not know and accepts new values in fields such as `status`, so handle values you do not recognize.

Set client options when you create the client:

```python
client = AsyncClient(credential, timeout=10, max_network_retries=3)
```

| Option                | Default        | Meaning                                         |
| --------------------- | -------------- | ----------------------------------------------- |
| `region`              | `"eu"`         | Region of the WhatsApp accounts you work with   |
| `timeout`             | `30`           | Seconds allowed for one attempt                 |
| `max_network_retries` | `2`            | Extra attempts for requests that can be retried |
| `api_version`         | `"2026-09-22"` | API version sent with each request              |
| `proxy`               | `None`         | Proxy URL                                       |
| `http_transport`      | `None`         | Your own `httpx` transport, for example in tests |

Change them for one call with `RequestOptions`:

```python
options = RequestOptions(timeout=5, max_network_retries=0, headers={"X-Trace": "order-981"})
connection = await messaging.connections.retrieve("support", options=options)
```

A few newer methods need a later API version and select it for you. An `api_version` you set in `RequestOptions` always wins.

### Routes without a method

`raw.request` calls a route directly and returns its JSON. `raw.paginate` does the same for a list with its own page shape.

```python
result = await client.raw.request("GET", "/platform/projects")
```

A route newer than your SDK version goes to the Messaging host. Pass `service="platform"` if it belongs to the Platform host.

## Retries and idempotency

The SDK retries after a connection failure, a timeout, or status 408, 409, 429 or 5xx. It waits between attempts and follows `Retry-After`. Only two kinds of request are retried:

- Reads.
- Writes that carry an idempotency key.

The API answers a repeated key with the first result, so a retried write happens once. The SDK creates a key for message sends, reactions, most campaign actions, and changes to Customers and `client.webhooks`. Pass your own key to stay safe across process restarts:

```python
await messaging.messages.send(
    "support",
    {
        "conversation": {"phoneNumber": "+15551234567"},
        "content": {"text": "Your order has shipped"},
    },
    options=RequestOptions(idempotency_key="order-981-shipped"),
)
```

Some writes are sent once even with a key, because WhatsApp or Meta could act twice. Examples are call links, call reactions, Official API templates and passkey steps.

### When the outcome is unknown

A `TimeoutError` or `ConnectionError` on a write does not tell you whether the API acted. Send the same request with the same idempotency key, or read the current state before you write again.

Some writes finish in the background. When `metadata.operation_id` is set, follow that operation instead of sending the request again:

```python
started = await client.connections.start("connection_123")
if started.metadata.operation_id:
    finished = await client.operations.wait(
        started.metadata.operation_id, project_id="project_123", max_wait=120
    )
    print(finished.data["status"])
```

## Pagination

Lists that can be long return a `CursorPage`. Iterate over it to read every page, or use `items` and `next_page()` to read one page at a time.

```python
customers = await client.customers.list({"projectId": "project_123", "limit": 50})
async for customer in customers:
    print(customer["id"])
```

Other lists return the API page with a cursor to pass to the next call:

```python
page = await messaging.chats.list("support", {"limit": 50})
cursor = page.data["nextCursor"]
if cursor:
    page = await messaging.chats.list("support", {"limit": 50, "cursor": cursor})
```

## Errors

Every failure raises a subclass of `PolymorfaError`.

| Exception               | When                                                       |
| ----------------------- | ---------------------------------------------------------- |
| `ConfigurationError`    | A client option or argument is invalid                     |
| `ValidationError`       | The request is invalid. Some checks run before sending     |
| `AuthenticationError`   | The credential is missing, wrong or revoked                |
| `AuthorizationError`    | The credential lacks permission, or the feature is off     |
| `PaymentRequiredError`  | The team has no credit for the request                     |
| `NotFoundError`         | The resource does not exist                                |
| `ConflictError`         | The resource changed, or its state does not allow this     |
| `RateLimitError`        | Too many requests                                          |
| `ServerError`           | The API failed, or its response was not valid              |
| `ConnectionError`       | The API could not be reached                               |
| `TimeoutError`          | The request took too long                                  |
| `MediaIntegrityError`   | Downloaded media did not match its hashes                  |
| `WebhookSignatureError` | A webhook signature did not match                          |

```python
from polymorfa import PolymorfaError, RateLimitError

try:
    await messaging.contacts.check("support", "+15551234567")
except RateLimitError as error:
    print("Slow down", error.rate_limit_reason)
except PolymorfaError as error:
    print(error.code, error.param, error.status, error.request_id, error.doc_url)
```

Branch on `error.code`, not on the message. `is_known_error_code(code)` tells you whether this version knows a code. New codes can appear at any time. Include `request_id` when you contact support.

`ConnectionError` and `TimeoutError` have the same names as Python built-ins, so import them from `polymorfa` under another name if you use both.

## Messages

```python
sent = await messaging.messages.send(
    "support",
    {
        "conversation": {"phoneNumber": "+15551234567"},
        "content": {"image": {"url": "https://example.com/receipt.jpg", "caption": "Your receipt"}},
    },
)
await messaging.messages.react(
    "support",
    {
        "conversation": {"phoneNumber": "+15551234567"},
        "id": sent.data["data"]["id"],
        "reaction": "👍",
    },
)
await messaging.messages.mark_seen(
    "support", {"conversation": {"phoneNumber": "+15551234567"}, "id": "739182640518203"}
)
```

Content can be text, an image, a video, a voice note, a file, a sticker, a location, a contact, a poll, products, buttons, a carousel, a list, a Flow, a template or a payment order. Some kinds work only on linked devices or only on the Official API. The API returns an error when the account cannot send one.

A conversation is named by `id`, `phoneNumber` or `bsuid`.

`messaging.stickers` lists saved stickers, changes favorites and recents, and asks the phone to upload a missing sticker again. `stickerPack` content sends a whole sticker pack.

### Chats and history

`messaging.chats` reads stored chats and messages, edits and deletes messages, and archives chats. Stored chats need hosted message history turned on for the project.

```python
messages = await messaging.chats.list_messages("support", "conversation_123", {"limit": 20})
for message in messages.data["data"]:
    print(message["id"])
```

## Media

Download media from a received message by its ID:

```python
from polymorfa import download_media_to_file

written = await download_media_to_file(messaging.media, "media_123", "receipt.jpg")
print(written.path, written.bytes)
```

`media.download` returns the bytes, `media.download_stream` streams them, and `media.download_url` returns a signed URL.

To keep a file out of the API request, encrypt and upload it yourself, then send the reference:

```python
from pathlib import Path

from polymorfa import to_whatsapp_media_send_descriptor

upload = await messaging.whatsapp_media.upload(
    "support", Path("photo.jpg").read_bytes(), media_type="image", mimetype="image/jpeg"
)
await messaging.messages.send(
    "support",
    {
        "conversation": {"phoneNumber": "+15551234567"},
        "content": {"image": {"descriptor": to_whatsapp_media_send_descriptor(upload)}},
    },
)
```

The upload goes through Polymorfa as ciphertext. Set `egress="direct"` to upload from your server to WhatsApp. For a large file, pass a function that returns a new async iterator of bytes each time. Stickers must be WebP or Lottie. Pass `sticker_type="lottie"` for a Lottie sticker.

`download_whatsapp_media` and `download_whatsapp_media_to_file` fetch and decrypt media straight from WhatsApp when a webhook carries its key and hashes. They check the hashes before they return any bytes.

## Connections

```python
connections = await messaging.connections.list()
await messaging.connections.start("support")
qr = await messaging.connections.qr("support")
account = await messaging.connections.account("support")
```

`start`, `stop`, `restart` and `logout` change the WhatsApp session. `update` changes its settings. The same team actions, with tier changes and Inspector claims, are in `client.connections`.

### QuickLinks

A QuickLink is a page where your customer connects a WhatsApp account. Choose the region when you create it.

```python
link = await messaging.quick_links.create(
    {"projectId": "project_123", "externalId": "customer-42", "region": "br"}
)
print(link.data["data"]["url"])
```

## Webhooks

Create an endpoint and keep its signing secret. The API shows the secret once.

```python
webhook = await client.webhooks.create(
    {"url": "https://example.com/webhooks/polymorfa", "eventTypes": ["message.received"]}
)
```

Verify the original request bytes before you parse them. With FastAPI:

```python
import os

from fastapi import FastAPI, HTTPException, Request
from polymorfa import WebhookSignatureError, is_event
from polymorfa.integrations import fastapi_webhook_event

app = FastAPI()


@app.post("/webhooks/polymorfa")
async def receive(request: Request) -> dict[str, bool]:
    try:
        event = await fastapi_webhook_event(request, os.environ["POLYMORFA_WEBHOOK_SECRET"])
    except WebhookSignatureError:
        raise HTTPException(status_code=400) from None
    if is_event(event, "message.received"):
        print(event.connection, event.payload["id"])
    return {"received": True}
```

`django_webhook_event(request, secret)` does the same for Django. In any other framework, call `construct_webhook_event(raw_body, signature, secret)` with the `x-webhook-signature` header. If you turned on batching for the endpoint, use `construct_webhook_delivery`, which returns one event or a batch.

Polymorfa can deliver an event more than once, and the signature has no timestamp. Save `event.id` and skip the ones you have handled. Event types newer than your SDK arrive with `event.known` set to `False` and their payload intact.

`create_webhook_fixture(event, secret)` builds a signed body for your tests. `construct_local_webhook_event` verifies events that the Polymorfa CLI forwards to your machine.

### Event stream (beta)

Read events over a connection instead of a webhook. Your team needs access to the beta.

```python
async for item in project.events.stream(types=["message.received"]):
    print(item.cursor, item.event["type"])
```

The stream reconnects from the last event it gave you. Save `item.cursor` and pass it as `since` to continue after a restart.

## Calls

Calls must be turned on for the Connection. Turning them on can require accepting terms:

```python
terms = await client.feature_terms.list(scope_kind="connection", scope_id="connection_123")
settings = await messaging.voip.retrieve_call_settings("support")
await messaging.voip.update_call_settings("support", {"callsEnabled": True})
```

Install the `calls` extra to answer and place calls from Python:

```python
from polymorfa import CallsClient

async with CallsClient(api_key, "support", participant="voice-worker", region="eu") as calls:
    async for call in calls.incoming_calls():
        await call.answer(exclusive=True)
        try:
            async for frame in call.audio.frames():
                print(call.sample_rate, len(frame.samples))
        finally:
            await call.leave()
```

`region` must match the region of the Connection. `calls.place("+15551234567")` starts a call, and `calls.place_group(group_id)` calls a group. `call.audio` and `call.video` read and write frames. Pass `diagnostics=False` to stop sending technical call reports.

`messaging.voip` has the same controls over HTTP, with call links, call permissions and waiting rooms. `client.calls` reads call records, statistics and exports.

## Customers

A Customer is one of your own customers inside a project.

```python
customer = await client.customers.create(
    {"projectId": "project_123", "name": "Acme", "externalCustomerId": "acme-42"}
)
link = await client.customers.create_pairing_link(
    customer.data["data"]["id"], {"projectId": "project_123", "methods": ["qr", "phone"]}
)
print(link.data["data"]["url"])
```

The pairing link URL appears only in the first response.

## Campaigns

```python
campaign = await messaging.campaigns.create(
    "my-project",
    {
        "name": "October offer",
        "templateId": "template_123",
        "recipients": [{"phone": "+15551234567"}],
    },
)
await messaging.campaigns.launch("my-project", campaign.data["data"]["id"])
```

`client.campaigns`, `client.audiences`, `client.audience_profiles`, `client.audience_segments` and `client.opt_outs` manage campaigns for the whole team. Segments, drips, frequency caps, reply flows and A/B tests are betas. They raise `AuthorizationError` with code `feature_unavailable` when your team does not have access.

Updates to settings and segments need the `revision` you last read. A `ConflictError` means someone changed them first, so read again before you retry.

## Testing

Test Connections behave like WhatsApp accounts without a phone. Testing methods need a team key or project token and take the project ID first.

```python
await messaging.testing.trigger_event(
    "project_123", "demo", {"event": "call.missed", "fromConnection": "sales"}
)
await messaging.testing.send_phone_message(
    "project_123", "demo", {"to": "+15551234567", "text": "Hello from the test phone"}
)
phone = await messaging.testing.get_phone("project_123", "demo")
```

`set_account_mode` switches a Test Connection between `whatsapp_app`, `business_app`, `meta_cloud` and `meta_coexistence`. The change unlinks its companion devices. `send_cloud_inbound`, `list_cloud_outbound` and `set_cloud_outbound_status` simulate the Official API. These methods never act on a real WhatsApp account.

In your own unit tests, pass an `httpx.MockTransport` as `http_transport` to answer requests without a network.

## More resources

Messaging client:

| Resource                                                                   | What it does                                                  |
| -------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `contacts`, `users`, `identities`                                          | Look up people, check numbers, block and unblock              |
| `groups`, `official_groups`                                                | Manage groups, members and invites                            |
| `channels`                                                                 | Create, follow, read and react in WhatsApp Channels           |
| `labels`, `quick_replies`                                                  | Organize chats and saved replies                              |
| `profile`, `privacy`, `presence`                                           | Change how the account appears                                |
| `business`, `catalogs`                                                     | Business profile, catalog, products and orders                |
| `templates`, `cloud_templates`                                             | Project templates and Official API templates                  |
| `cloud_catalogs`, `cloud_marketing`, `cloud_onboarding`, `flow_encryption` | Other Official API tools                                      |
| `hybrid_link`                                                              | Choose how an account uses linked devices and the Official API |
| `ban_safe`, `observation_policies`                                         | Safety limits and what Polymorfa observes                     |
| `history_sync`, `passkeys`                                                 | History chunks and passkey pairing                            |

Team client:

| Resource                                                     | What it does                                           |
| ------------------------------------------------------------ | ------------------------------------------------------ |
| `projects`, `connection_configuration`, `quick_link_settings` | Projects and their defaults                            |
| `feature_terms`                                              | Read, accept and withdraw the terms of a feature       |
| `webhooks`, `webhook_deliveries`, `events`                   | Endpoints, delivery attempts, stored events and replay |
| `operations`, `request_logs`, `audit_logs`                   | Background work, API requests and team changes         |
| `billing`, `usage`, `analytics`                              | Credit, limits, metered usage and charts               |
| `calls`, `call_policy`, `call_retention`, `call_opt_outs`    | Call records and calling rules                         |
| `sip_trunks`, `voice`                                        | SIP trunks, uploaded audio and text to speech          |
| `ban_safe`, `connection_bans`                                | Account health, incidents and Ban Credit claims        |
| `members`, `api_keys`, `project_tokens`, `teams`             | Team members and credential details                    |

Project client: `functions` and `flows`, with the project's own events, webhooks, operations, usage and settings.

`sip_trunks.endpoint()` returns the SIP address of each region:

```python
endpoints = (await client.sip_trunks.endpoint()).data
if endpoints["eu"]["status"] == "hosted":
    print(endpoints["eu"]["host"], endpoints["eu"]["transports"])
```

## Store messages in your database

`polymorfa.storage` writes messages, chats, contacts and receipts to a database you own. It removes duplicates and applies edits and deletions in order.

```python
from polymorfa.storage import Storage, sqlite_adapter, storage_webhook_handler

adapter = sqlite_adapter("messages.sqlite")
await adapter.setup()
save = storage_webhook_handler(Storage(adapter))
await save(event)
```

`sync_to_storage(project.events, storage)` fills the same tables from the event stream. There are adapters for SQLite, PostgreSQL, MySQL, libSQL, MongoDB, DynamoDB, Firestore, Cosmos DB, Convex and Cloudflare D1. Your application owns the database client, its credentials and its retention rules.

## Versions

The package follows semantic versioning. Before 1.0, a minor version can change the public API. Pin the minor version, for example `polymorfa-sdk~=0.1.0`, and read the [changelog](https://docs.polymorfa.com/changelog) before you upgrade.

## License

MIT
