# Polymorfa for Vercel Chat SDK

Connect a WhatsApp number to [Chat SDK](https://chat-sdk.dev/docs/adapters). Receive signed native webhooks, answer direct messages, follow group conversations and work with reactions, media and history.

Requires Node.js 22+ and ESM. Tested with `chat@4.48.0`.

## Quickstart

This package is available from source. From the SDK repository root, run `npm ci` and `npm pack -w packages/chat-sdk`. Copy the resulting tarball into your application, then install it with its peers.

```sh
npm install chat ./polymorfa-chat-sdk-0.1.0.tgz @chat-adapter/state-memory
```

Create a project token with the necessary messaging permissions. Register a [native Polymorfa webhook](https://docs.polymorfa.com/development/webhooks/quickstart) at your route's public HTTPS URL. Select `message.received`, `message.reaction` and, if needed, `message.edited` and `message.revoked`. Set the server variables below. Use the connection ID that appears in the event's `connection` field.

```ts
// app/api/webhooks/polymorfa/route.ts
import { Chat } from "chat";
import { createMemoryState } from "@chat-adapter/state-memory";
import { createPolymorfaAdapter } from "polymorfa-chat-sdk";

const polymorfa = createPolymorfaAdapter({
  region: "eu",
  connection: process.env.POLYMORFA_CONNECTION_ID!,
  apiKey: process.env.POLYMORFA_API_KEY!,
  webhookSecret: process.env.POLYMORFA_WEBHOOK_SECRET!,
});

const bot = new Chat({
  userName: "support",
  adapters: { polymorfa },
  state: createMemoryState(),
});

bot.onDirectMessage(async (thread, message) => {
  await polymorfa.reply(thread.id, message.id, "Thanks for your message!", {
    idempotencyKey: "welcome-" + message.id,
  });
});

export async function POST(request: Request) {
  return bot.webhooks.polymorfa(request);
}
```

Use persistent shared [Chat state](https://chat-sdk.dev/docs/adapters) in production for message deduplication, locks and subscriptions. Provide Chat's `waitUntil` webhook option when your runtime can finish processing after the response. Without it the adapter waits for handlers. A batch is validated up front and processed in order. Store application receipts for side effects such as reaction handlers that must run only once.

## Regional routing and authentication

| Region | Messaging origin                     |
| ------ | ------------------------------------ |
| `eu`   | `https://eu.messaging.polymorfa.com` |
| `br`   | `https://br.messaging.polymorfa.com` |

Choose the connection's region. There is no cross-region fallback. The adapter sends a bearer token and `Polymorfa-Version: 2026-09-22`. The default request timeout is 15 seconds. Override `timeoutMs` or pass a compatible `fetch` for tests.

## Receiving messages

- Pass the untouched request to Chat. Native signatures use lowercase hex HMAC-SHA256 of the original bytes in `X-Webhook-Signature`. The adapter checks at most 2 MiB, accepts single events and v1 batches, and ignores unrelated connections and self echoes. Use native format, since Meta-format deliveries use a different contract.
- For development only, supply `localWebhookSecret` from the CLI's `--forward-secret-out` file. Local signatures cover the Unix timestamp, a period and the raw bytes. The accepted clock skew is five minutes. Keep the file private.
- `thread.id` includes the connection, chat kind and conversation. In groups the participant is `message.author`. Read `message.raw` for the original message fields, including `replyChoice`, `parentMessageId`, and media descriptors. A quoted parent becomes a reference in `message.replyTo`. Its text and author can be unknown. Prefer `context.id` for lookups. A native WhatsApp parent ID can differ from the Polymorfa message ID required for writes.
- Image, video, audio, sticker and document events expose Chat attachments. History URLs and webhook media URLs are passed through when available. Descriptor-only events carry metadata. The adapter never fetches an inbound URL automatically.
- `bot.onReaction` receives the target message ID and the Unicode emoji. An empty reaction signals removal. Edits and revocations use Chat's update and deletion events.

## Sending and reading

```ts
const dm = await polymorfa.openDM("+15550001111");
const sent = await polymorfa.postMessage(dm, {
  markdown: "**Receipt**",
  attachments: [{ type: "image", url: "https://cdn.example.org/receipt.png" }],
});
await polymorfa.addReaction(dm, sent.id, "👍");
await polymorfa.removeReaction(dm, sent.id, "👍");
const note = await polymorfa.postMessage(dm, "Packing your order");
await polymorfa.editMessage(dm, note.id, "Your order shipped");
```

Send one file or attachment per post. Cards fall back to text. Edits are text only. `startTyping(threadId, undefined, { messageId })` accepts an inbound ID. Official API typing requires that ID and marks the message read. `endTyping` sends the linked-device paused state.

For groups, call `encodeThreadId({ conversationId, isGroup: true })` with the Polymorfa conversation ID. Keep opaque IDs as strings. Direct sends accept E.164 numbers, phone JIDs and BSUIDs. Device suffixes are stripped. Raw LIDs and group JIDs require a trusted `resolveAddress(address)` callback that returns the mapped Polymorfa ID. Never infer a phone number from a LID.

`fetchThread`, `fetchMessage` and paginated `fetchMessages` use the chats API. Enable hosted message storage and grant read access for history. History, edits and deletes use a conversation ID or E.164 number. Pages are chronological even when fetching backward.

Every write gets an `Idempotency-Key`. Pass `{ idempotencyKey }` as the final options argument to reuse a logical write across attempts. Keep the same key, request, version and credential during the API's one-hour window. Typing is ephemeral and has no documented replay guarantee. No automatic network retries occur. `MessagingError` exposes `status`, `code`, `requestId` and `retryAfterMs` for API refusals. Check [retry semantics](https://docs.polymorfa.com/development/idempotency) before repeating uncertain writes.

## Development

Run `npm ci` at the repository root. From `packages/chat-sdk`, run `npm run typecheck`, `npm test`, `npm run build` and `npm run check:dist`. Tests use real Chat handlers with local fixtures. No credentials are required.

MIT licensed.
