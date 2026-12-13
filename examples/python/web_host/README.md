# Python web host

FastAPI and Django run the same loopback application. Jinja templates render the page, HTMX submits sign-in and sign-out, and the browser mounts the Polymorfa Web Components. The Python SDK and your credentials stay in the server process.

## Run it

From the repository root:

```sh
npm ci
node examples/python/web_host/build-assets.mjs
uv run --project packages/python --extra fastapi uvicorn \
  --app-dir examples/python/web_host fastapi_app:app --host 127.0.0.1 --port 8080
```

Then open `http://127.0.0.1:8080`. For Django, use the `django` extra and `django_app:application`.

Set these before you start:

| Variable                   | Value                                                          |
| -------------------------- | -------------------------------------------------------------- |
| `EXAMPLE_APP_USERNAME`     | Username for the example sign-in                               |
| `EXAMPLE_APP_PASSWORD`     | Password for the example sign-in                               |
| `POLYMORFA_PROJECT_TOKEN`  | Project token                                                  |
| `POLYMORFA_CONNECTION`     | Connection ID to send from                                     |
| `POLYMORFA_RECIPIENT`      | Phone number to message                                        |
| `POLYMORFA_WEBHOOK_SECRET` | Signing secret of the webhook                                  |
| `POLYMORFA_REGION`         | Region of the Connection, `eu` or `br`. Defaults to `eu`       |
| `POLYMORFA_API_BASE_URL`   | Optional. Origin of a local API                                |
| `EXAMPLE_APP_ORIGIN`       | Optional. Loopback origin. Defaults to `http://127.0.0.1:8080` |

Register `/webhooks/polymorfa` as a webhook for the Connection with `message.received` and `message.ack`, using the same signing secret.

## What it shows

- Sign-in creates a random server-side session that lasts 30 minutes, in an HttpOnly, SameSite=Strict cookie. POST routes check the application origin.
- The token route picks the Connection and identity on the server, then requests a client token that lasts ten minutes. The browser cannot choose either.
- Sends use an idempotency key from the browser. After an unknown outcome, the same key is used again. A changed message with the same key is refused.
- Webhooks are verified against the original bytes before the inbox changes. Repeated event IDs are ignored.
- The connect button creates a QuickLink that adds a linked device to `POLYMORFA_CONNECTION`. The API checks that the Connection can add one.

Set `POLYMORFA_EXAMPLE_TRANSPORT=local-test-connection` to label the page when you use a Test Connection.

## Before you host it

The example keeps sessions, messages and event IDs in memory and has one account. Replace them with your own membership checks, HTTPS, and durable storage for sessions, messages and handled events.
