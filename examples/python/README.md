# Python server examples

Every example uses real credentials and makes real requests. Run them from the repository root with `uv run --project packages/python`.

| Example                                   | What it does                                                            | Extra                 |
| ----------------------------------------- | ----------------------------------------------------------------------- | --------------------- |
| `send.py`                                 | Sends one text message                                                  | none                  |
| `fastapi_webhook.py`, `django_webhook.py` | Verify and read webhooks                                                | `fastapi` or `django` |
| `programmatic_calls.py`                   | Answers incoming calls and reads PCM audio                              | `calls`               |
| `calls_media.py`                          | Attaches to the media of one call                                       | `calls`               |
| `web_host/`                               | Runs a small FastAPI or Django app with sign-in, an inbox and QuickLink | `fastapi` or `django` |

For `send.py`, set `POLYMORFA_API_KEY`, `POLYMORFA_CONNECTION`, `POLYMORFA_RECIPIENT` and `POLYMORFA_IDEMPOTENCY_KEY`:

```sh
uv run --project packages/python examples/python/send.py
```

The webhook examples need `POLYMORFA_WEBHOOK_SECRET`. They verify the original request bytes and accept event types they do not know. Store handled event IDs in your own database before you use them in production.

`calls_media.py` reads the call, connection and participant from the environment variables named in its source. The API decides whether the connection can use calls.

See [the web host guide](web_host/README.md) for its settings.
