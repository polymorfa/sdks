# PHP server examples

Run `composer install` in `packages/php` first. Then run an example from the repository root.

| File                                         | What it shows                                                 |
| -------------------------------------------- | ------------------------------------------------------------- |
| `send.php`                                   | Send a text message with your own idempotency key             |
| `laravel-webhook.php`, `symfony-webhook.php` | Verify a webhook before reading its JSON                      |
| `calls-media.php`                            | Attach to a call and receive audio (needs `phrity/websocket`) |
| [`web-host`](web-host/README.md)             | A small inbox on Laravel or Symfony                           |

`send.php` sends a real message. Set `POLYMORFA_API_KEY`, `POLYMORFA_CONNECTION`, `POLYMORFA_RECIPIENT` and `POLYMORFA_IDEMPOTENCY_KEY`:

```sh
php examples/php/send.php
```

The webhook examples read the signing secret from your application. Save the verified event ID before you process an event, so that a second delivery has no effect.

`calls-media.php` needs `POLYMORFA_CALL_ID`, `POLYMORFA_CONNECTION_ID` and `POLYMORFA_PARTICIPANT` for a call you already answered. To answer and place calls, use `CallsClient` as described in the [Calls guide](../../packages/php/calls.md).
