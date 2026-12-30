---
name: polymorfa-whatsapp-agent
description: Extend or debug this Next.js WhatsApp agent, its signed Polymorfa webhook, Vercel AI SDK tools, delivery receipts and setup dashboard.
---

# Extend the WhatsApp agent

1. Read `AGENTS.md` and `README.md`. Identify whether the change affects authentication, event eligibility, model output, delivery or setup.
2. For an inbound change, create a native event fixture in `test/webhook.test.ts`. Sign the exact bytes. Include an altered-body rejection, another connection, an echo and a duplicate. Keep the CLI secret and hosted signature separate.
3. For a tool, add a Zod input schema and a bounded execution function in `lib/agent.ts`. Treat model arguments as untrusted. Simulate a tool call and final text with `MockLanguageModelV4` in `test/agent.test.ts`.
4. For delivery changes, use `lib/receipts.ts` and `lib/polymorfa.ts`. Prove that concurrent instances cannot claim the same work and that a retry sends the stored draft with the original key. Keep the connection region fixed.
5. Run the checks in `AGENTS.md`. Report which contracts used local fixtures and whether a live test was separately authorized. Use a dedicated test connection for live development.
