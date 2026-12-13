# PHP web host

A small inbox that runs on Laravel with Blade or on Symfony with Twig. The server sends messages with the PHP SDK and receives signed webhooks. The page uses the Polymorfa Web Components, and HTMX submits the forms.

## Run it

You need PHP 8.2 or newer, Composer and Node.js. From the repository root:

```sh
npm ci
npm run build:workspaces
node examples/php/web-host/build-assets.mjs
cd examples/php/web-host
composer install
php -S 127.0.0.1:8080 -t public public/router.php
```

Set these variables before you start PHP, then open the origin you configured:

| Variable                                       | Meaning                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------- |
| `EXAMPLE_APP_USERNAME`, `EXAMPLE_APP_PASSWORD` | The one account that can sign in                                    |
| `EXAMPLE_APP_ORIGIN`                           | The address you open, for example `http://127.0.0.1:8080`           |
| `EXAMPLE_STATE_DIR`                            | Absolute path of a private directory for sessions and messages      |
| `EXAMPLE_FRAMEWORK`                            | `laravel` (default) or `symfony`                                    |
| `POLYMORFA_PROJECT_TOKEN`                      | Server credential                                                   |
| `POLYMORFA_CONNECTION`                         | The Connection that sends and receives                              |
| `POLYMORFA_RECIPIENT`                          | The phone number the inbox writes to                                |
| `POLYMORFA_WEBHOOK_SECRET`                     | Signing secret of the webhook endpoint                              |
| `POLYMORFA_API_BASE_URL`                       | Optional. Sends every request to one origin, such as a local server |
| `POLYMORFA_EXAMPLE_TRANSPORT`                  | Optional. `local-test-connection` labels messages as simulated      |

Register a webhook for `message.received` and `message.ack` at `/webhooks/polymorfa`, with the same signing secret.

## How it works

- Sign-in creates a random session that lasts 30 minutes, with an `HttpOnly`, `SameSite=Strict` cookie. Form posts must come from the configured origin.
- The server chooses the user, the Connection and the recipient. The browser cannot change them.
- The token endpoint mints a client token that lasts ten minutes. Sign-out deletes the session and closes the browser client.
- Each send keeps its idempotency key when the outcome is unknown, so a retry sends the message once.
- The webhook handler checks the signature before it reads the JSON and ignores events of other Connections.
- `EXAMPLE_STATE_DIR` keeps up to 100 messages, 128 send attempts and 1024 event IDs. Delete the directory to start again.
- The Connect button creates a QuickLink that adds a linked device to the configured Connection. The account must be on the Official API and able to add linked devices.

## Before you host it

This example has one account and listens on your own machine. For a public site, use your real sign-in, check on every request that the user may use the Connection, serve HTTPS, and add CSRF protection. Keep project tokens and team keys on the server.

## Test it

```sh
EXAMPLE_STATE_DIR="$HOME/.polymorfa-agent-work/php-web-host-tests" php tests/run.php
```

The tests start both frameworks on ports 31305 and 31306 with made-up credentials. They do not contact Polymorfa.
