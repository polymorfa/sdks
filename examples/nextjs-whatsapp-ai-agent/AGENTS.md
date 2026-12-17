# Working on the WhatsApp starter

Use npm and Node.js 22.12+ or 24. Run commands from this directory. The app is standalone.

- Start with `app/api/webhooks/polymorfa/route.ts`. It wires server credentials into `lib/handler.ts`. Keep request parsing and raw-byte verification in `lib/webhook.ts`.
- Keep connection IDs, conversation IDs and message IDs as strings. Route only to the signed conversation and configured regional host. Never derive destinations from model output.
- Only local development may read `local-forwarding.secret` or fall back to memory. Preserve signed event filtering, receipt ownership, draft persistence and deterministic send keys when refactoring.
- Change the model prompt and tools in `lib/agent.ts`. Use typed schemas and enforce authorization in application code before a tool performs a write.
- The public dashboard may show variable names and availability. Keep secrets, contact details, raw payloads and provider responses off the page and out of logs.
- For a behavior change, add a regression test. Run `npm run typecheck`, `npm test`, `npm run test:redis` and `npm run build`. The integration tests use a local Redis installation with a temporary Unix socket.
- Keep deployment variables, `.env.example`, the README button and dashboard checks in sync.
