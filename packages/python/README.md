# Polymorfa Python SDK

Send and receive WhatsApp messages, take calls and manage your Polymorfa team from async Python. It needs Python 3.10 or newer and runs on your server, not in a browser.

- [Documentation](https://docs.polymorfa.com)
- [Quickstart](https://docs.polymorfa.com/get-started/quickstart)
- [API reference](https://docs.polymorfa.com/api)
- [Python examples](https://github.com/polymorfa/sdks/tree/main/examples/python)

## Install

```sh
pip install polymorfa-sdk
```

The import name is `polymorfa`.

## Send a message

You need two things from the [Console](https://www.polymorfa.com/console):

1. A team key that can send messages. See [API keys](https://docs.polymorfa.com/development/api-keys). Set it as `POLYMORFA_API_KEY`.
2. A Connection, which is the WhatsApp account that sends the message. See [Connect a WhatsApp account](https://docs.polymorfa.com/connections/connect-in-console). You can also [test without a phone](https://docs.polymorfa.com/testing).

```python
import asyncio
import os

from polymorfa import AsyncMessagingClient, Credential


async def main() -> None:
    credential = Credential("team_api_key", os.environ["POLYMORFA_API_KEY"])
    async with AsyncMessagingClient(credential, region="eu") as messaging:
        sent = await messaging.messages.send(
            "support",
            {
                "conversation": {"phoneNumber": "+15551234567"},
                "content": {"text": "Your order has shipped"},
            },
        )
        print(sent.data["data"]["id"])


asyncio.run(main())
```

Replace `"support"` with the name or ID of your Connection. Set `region` to the region the Connection is in, `"eu"` or `"br"`.

## Use the guides with Python

Most guides show cURL and TypeScript. The Python SDK has the same resources and sends the same JSON. Change the method names to snake case and keep the field names as they are:

| TypeScript                                            | Python                                                       |
| ----------------------------------------------------- | ------------------------------------------------------------ |
| `messaging.quickLinks.create({ projectId: "p_123" })` | `await messaging.quick_links.create({"projectId": "p_123"})` |

| Task                          | Guide                                                                                                                                          |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Send media, templates and more | [Send messages](https://docs.polymorfa.com/messaging/send), [Media](https://docs.polymorfa.com/messaging/media)                                |
| Connect WhatsApp accounts     | [Manage Connections](https://docs.polymorfa.com/connections/manage), [QuickLink](https://docs.polymorfa.com/connections/quicklink)             |
| Work with your own customers  | [Customers](https://docs.polymorfa.com/customers)                                                                                              |
| Send campaigns                | [Campaigns](https://docs.polymorfa.com/campaigns/send)                                                                                         |
| Receive events                | [Webhooks](https://docs.polymorfa.com/development/webhooks), [Event streams](https://docs.polymorfa.com/development/event-streams)             |
| Handle failures and retries   | [Error handling](https://docs.polymorfa.com/development/error-handling), [Idempotency](https://docs.polymorfa.com/development/idempotency)     |
| Let a browser or app connect  | [Client tokens](https://docs.polymorfa.com/development/client-tokens)                                                                          |

The rest of this page covers what is specific to Python.

## Clients

| Client                 | Use it for                                                                  | Credential                                       |
| ---------------------- | --------------------------------------------------------------------------- | ------------------------------------------------ |
| `AsyncMessagingClient` | Messages, chats, contacts, groups, media and Connections                    | `team_api_key`, `project_token` or `client_token` |
| `AsyncClient`          | Team resources: projects, Customers, campaigns, webhooks, billing and usage | `team_api_key`                                   |
| `AsyncProjectClient`   | One project's events, webhooks, campaigns and settings                      | `team_api_key` or `project_token`                |
| `CallsClient`          | Live calls with audio and video                                             | The key or token as a plain string               |
| `AsyncSystemClient`    | Service status and health                                                   | None                                             |

Create one client per region and share it, because each client owns a connection pool. Use it with `async with`, or call `await client.close()` when you finish. `CallsClient` closes with `await calls.disconnect()`.

With a team key, `client.project(project_id)` returns a project client that shares the team client's connections. With a project token, create the project client yourself:

```python
from polymorfa import AsyncProjectClient, Credential

credential = Credential("project_token", project_token)
async with AsyncProjectClient(credential, "project_123", region="eu") as project:
    async for event in await project.events.list({"limit": 25}):
        print(event["id"], event["type"])
```

## Responses and options

Every API method returns an `ApiResponse`, except the lists described below.

- `data` is the response body. Messaging methods, and some team methods, keep the API envelope, so the result is in `response.data["data"]`. The types show which shape each method returns.
- `metadata` holds `status`, `request_id`, `attempts`, `headers` and `operation_id`.

Some lists return a `CursorPage`. Use `async for` to read every item, or `items` and `await page.next_page()` to read one page at a time. Other lists return the API page, with a cursor to pass to the next call. See [Pagination](https://docs.polymorfa.com/api/pagination).

Set options on the client, or for one call with `RequestOptions`:

```python
from polymorfa import AsyncMessagingClient, RequestOptions

messaging = AsyncMessagingClient(credential, region="br", timeout=10, max_network_retries=3)
await messaging.messages.send(
    "support",
    {
        "conversation": {"phoneNumber": "+15551234567"},
        "content": {"text": "Your order has shipped"},
    },
    options=RequestOptions(timeout=5, idempotency_key="order-981-shipped"),
)
```

The SDK retries reads, and writes that have an idempotency key. It creates a key for each message send. Pass your own key to stay safe when your process restarts. Repeating a key never sends the message again, but the API might not return the first response, so save the message ID when you receive it.

In unit tests, pass an `httpx.MockTransport` as `http_transport` to answer requests without a network.

For a route without a method, call `await client.raw.request("GET", "/platform/projects")`.

## Errors

API requests, webhook checks, media downloads and calls raise subclasses of `PolymorfaError`:

```python
from polymorfa import PolymorfaError, RateLimitError

try:
    await messaging.contacts.check("support", "+15551234567")
except RateLimitError as error:
    print("Slow down", error.rate_limit_reason)
except PolymorfaError as error:
    print(error.code, error.status, error.request_id, error.doc_url)
```

Branch on `error.code`, not on the message. The [error reference](https://docs.polymorfa.com/api/errors) lists the codes. Include `request_id` when you contact support.

The SDK's `ConnectionError` and `TimeoutError` have the same names as Python built-ins. Import them under another name if you use both.

## Usernames

```python
await messaging.messages.send(
    "support",
    {
        "conversation": {"username": "example", "usernameKey": "AB12CD"},
        "content": {"text": "Hello"},
    },
)
```

`username` works on Linked Devices Connections with usernames turned on. Send
`usernameKey` only when the person protects their username with a key: 4 digits,
or 6 uppercase letters and digits. A username can move to another person, so
store the `id` from the response and use it for later messages.

Manage the Connection's own username through `profile`:

```python
check = await messaging.profile.check_username("support", "acme")
if check.data["data"]["available"]:
    await messaging.profile.set_username("support", "acme")
await messaging.profile.set_username_key("support", "0042")
own = await messaging.profile.get_username("support")
print(own.data["data"]["username"], own.data["data"]["hasKey"])
```

`delete_username_key` removes the key. `delete_username` removes both.

`identities.resolve` finds the ID behind a username. A missing key returns
`username_key_required`, and too many wrong keys return
`username_key_rate_limited`. Stop trying when you see that code.

A username key works like a password. The SDK hides it in `httpx` request logs.
Do not log it or put it in an error report. The API never returns it, so store
the key you set.

## Webhooks

Verify the original request bytes before you parse them. With FastAPI:

```python
import os

from fastapi import FastAPI, HTTPException, Request
from polymorfa import ValidationError, WebhookSignatureError, fastapi_webhook_event, is_event

app = FastAPI()


@app.post("/webhooks/polymorfa")
async def receive(request: Request) -> dict[str, bool]:
    try:
        event = await fastapi_webhook_event(request, os.environ["POLYMORFA_WEBHOOK_SECRET"])
    except (WebhookSignatureError, ValidationError):
        raise HTTPException(status_code=400) from None
    if is_event(event, "message.received"):
        print(event.connection, event.payload["id"])
    return {"received": True}
```

| Function                                           | Use it for                                                        |
| -------------------------------------------------- | ----------------------------------------------------------------- |
| `django_webhook_event(request, secret)`            | Django                                                            |
| `construct_webhook_event(body, signature, secret)` | Any other framework. The signature is in `X-Webhook-Signature`    |
| `construct_webhook_delivery`                       | Endpoints with batching turned on. Returns one event or a batch   |
| `construct_local_webhook_event`                    | Events that the Polymorfa CLI forwards to your machine            |
| `create_webhook_fixture(event, secret)`            | A signed body for your tests                                      |

Polymorfa can deliver an event more than once. Save `event.id` and skip the ones you have handled.

To read events without a public URL, use the event stream. Save `item.cursor` and pass it as `since` to continue after a restart:

```python
async for item in project.events.stream(types=["message.received"]):
    print(item.cursor, item.event["type"])
```

## Live calls

Install `polymorfa-sdk[calls]` to answer and place calls:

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

`calls.place("+15551234567")` starts a call. `call.audio` and `call.video` read and write frames. Pass `diagnostics=False` to stop sending technical call reports. See [Control calls from your server](https://docs.polymorfa.com/calls/server).

## Store messages in your database

`polymorfa.storage` writes messages, chats, contacts and receipts to a database you own. It removes duplicates and applies edits and deletions in order.

```python
from polymorfa.storage import Storage, sqlite_adapter, storage_webhook_handler

adapter = sqlite_adapter("messages.sqlite")
await adapter.setup()
save = storage_webhook_handler(Storage(adapter))
await save(event)
```

To fill the same tables from the event stream, start `sync = sync_to_storage(project.events, storage)` and stop it with `await sync.close()`. Storage errors such as `StorageConflictError` are not subclasses of `PolymorfaError`.

## Extras

Install an extra when you use its feature, for example `pip install "polymorfa-sdk[calls]"`.

| Extra                                                                                | What it adds                                                                  |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `calls`                                                                              | Live calls with `CallsClient`                                                 |
| `history`                                                                            | Decoding of history sync chunks                                               |
| `s3`                                                                                 | An S3 client for moving media to and from a bucket                            |
| `postgres`, `mysql`, `libsql`, `mongodb`, `dynamodb`, `firestore`, `cosmos`, `convex` | The driver for storing messages in that database                              |
| `fastapi`, `django`                                                                  | What the example apps need. The webhook helpers work without these extras     |

## Versions

Before 1.0, a minor version can change the public API. Pin the minor version, for example `polymorfa-sdk~=0.1.0`, and read the [changelog](https://docs.polymorfa.com/changelog) before you upgrade.

## License

MIT
