# Polymorfa for Next.js

Server routes that connect the [Polymorfa UI Kit](https://www.npmjs.com/package/@polymorfa/ui-kit)
to your app: client tokens, webhooks, message history, live events, media and
templates. They use standard `Request` and `Response` objects, so they also run
on Express and Hono.

Your API key stays on your server. The browser gets a short-lived client token
with the permissions you choose.

## Install

```bash
npm install @polymorfa/nextjs @polymorfa/sdk @polymorfa/ui-kit
```

Node.js 20 or newer is required.

## Add every route at once

Create `app/api/polymorfa/[...route]/route.ts`:

```ts
import { MessagingClient, constructWebhookEvent } from "@polymorfa/sdk";
import {
  createDevelopmentInboxStore,
  createPolymorfaHandler,
} from "@polymorfa/nextjs";
import { currentUser } from "@/lib/auth";

const store = createDevelopmentInboxStore();

export const { GET, POST } = createPolymorfaHandler({
  polymorfa: new MessagingClient({
    credential: { type: "apiKey", value: process.env.POLYMORFA_API_KEY! },
  }),
  authenticate: (request) => currentUser(request),
  mint: (user) => ({
    connection: "support",
    conversations: user.conversationIds,
    allow: ["read_messages", "subscribe_events", "send_message"],
    ttlSeconds: 600,
  }),
  webhooks: {
    secret: process.env.POLYMORFA_WEBHOOK_SECRET!,
    constructEvent: constructWebhookEvent,
    onEvent: store.record,
  },
  history: store.history,
  events: store.events,
});
```

- `authenticate` returns your signed-in user. Return `null` to answer `401`.
- `mint` decides what that user can do. Return `null` to answer `403`. Set
  `conversations` to a list of conversation IDs, or to `"all"`.

Both run on every request, so a change to a user's access applies to their next
request.

`createDevelopmentInboxStore` keeps events in memory, so the inbox works before
you build storage. It loses everything on restart. Before production, replace
`onEvent`, `history` and `events` with functions that use your database.

### Routes

| Route                                | Method | Needs                                 | Purpose                                                |
| ------------------------------------ | ------ | ------------------------------------- | ------------------------------------------------------ |
| `token`                              | POST   | A signed-in user                      | Creates a client token                                 |
| `webhooks`                           | POST   | A valid signature                     | Verifies a webhook and calls `onEvent`                 |
| `media/:id`                          | GET    | `read_messages` and `media.authorize` | Serves a message's file                                |
| `history/conversations`              | GET    | `read_messages`                       | Lists the conversations the user can see               |
| `history/conversations/:id/messages` | GET    | `read_messages`                       | Lists messages. Answers `404` for other conversations. |
| `history/conversations/:id/contact`  | GET    | `read_contact`                        | Contact details                                        |
| `events`                             | GET    | `subscribe_events`                    | Live events the user can see                           |
| `connect`                            | POST   | `connect_whatsapp`                    | Creates a QuickLink and returns its URL                |
| `templates`                          | POST   | `manage_templates`                    | Lists, edits and submits templates                     |

### What each permission limits

Your routes enforce `conversations`, `read_messages`, `subscribe_events`,
`connect_whatsapp` and `manage_templates`.

The Polymorfa API enforces sending, presence, contacts and calls through the
client rules of the Connection. Set those rules with
`messaging.clientTokens.updateRules`. `allow` does not narrow them for a
Connection token.

Return `customer` in place of `connection` to cover every number of one
Customer. There, the API also applies `allow`. Customer tokens are in beta: your
team must be enrolled and the key needs `customers:read`. Take the Customer ID
from your own records, not from the request, and return only that Customer's
events from `events`.

## Express and Hono

```ts
import { toExpress } from "@polymorfa/nextjs/express";
import { toHono } from "@polymorfa/nextjs/hono";
import { handler } from "./polymorfa.js";

// Express: add this before express.json(), which would change the webhook body.
expressApp.use("/api/polymorfa", toExpress(handler));

// Hono
honoApp.all("/api/polymorfa/*", toHono(handler));
```

`handler` is the result of `createPolymorfaHandler`.

## Single routes

Use these when you need only one part.

### Client tokens

```ts
import { MessagingClient } from "@polymorfa/sdk";
import {
  createClientTokenRoute,
  createMessagingClientTokenMint,
} from "@polymorfa/nextjs";
import { currentUser } from "@/lib/auth";

const messaging = new MessagingClient({
  credential: { type: "apiKey", value: process.env.POLYMORFA_API_KEY! },
});

export const POST = createClientTokenRoute({
  authorize: (request) => currentUser(request),
  mint: createMessagingClientTokenMint({
    clientTokens: messaging.clientTokens,
    resolve: async (user) => ({
      connection: "support",
      ephemeralId: user.userId,
      ttlSeconds: 600,
    }),
  }),
});
```

The UI Kit posts to `/api/polymorfa/token` unless you set another path. The API
key needs `connections:manage`, `messages:write`, `contacts:read`,
`presence:read`, `presence:observe` and `mcp`.

For browser calls, add `voip_place`, `voip_answer` and `voip_signal` to the
Connection's client rules.

### Webhooks

```ts
import { constructWebhookEvent } from "@polymorfa/sdk";
import { readVerifiedWebhook } from "@polymorfa/nextjs";

export async function POST(request: Request) {
  const event = await readVerifiedWebhook(request, {
    constructEvent: constructWebhookEvent,
    secret: process.env.POLYMORFA_WEBHOOK_SECRET!,
  });
  return Response.json({ received: event.id });
}
```

### Templates

```ts
import { MessagingClient } from "@polymorfa/sdk";
import { createTemplateBuilderRoute } from "@polymorfa/nextjs";
import { currentUser } from "@/lib/auth";
import { connectionFor, projectSlugFor } from "@/lib/projects";

const messaging = new MessagingClient({
  credential: { type: "apiKey", value: process.env.POLYMORFA_API_KEY! },
});

export const POST = createTemplateBuilderRoute({
  templates: messaging.templates,
  authorize: (request) => currentUser(request),
  resolveProjectSlug: (user) => projectSlugFor(user.userId),
  resolveSubmissionConnection: (user) => connectionFor(user.userId),
});
```

The project and the Connection come from your server. The browser cannot change
them.

### Media

```ts
import { MessagingClient } from "@polymorfa/sdk";
import { createMediaDownloadRoute } from "@polymorfa/nextjs";
import { attachmentForUser } from "@/lib/attachments";

const messaging = new MessagingClient({
  credential: { type: "apiKey", value: process.env.POLYMORFA_API_KEY! },
});

export const GET = createMediaDownloadRoute({
  client: messaging,
  mode: "proxy",
  authorize: async (request) => {
    const attachment = await attachmentForUser(request);
    return attachment ? { mediaId: attachment.mediaId } : null;
  },
});
```

Look the file up in your own records inside `authorize`. Do not trust an ID from
the URL. Return `null` to answer `403`.

| Mode       | What it does                                                                                                                                  |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `proxy`    | Streams the file through your route.                                                                                                          |
| `redirect` | Redirects to a short-lived storage URL. Anyone with that URL can open the file until it expires.                                              |
| `whatsapp` | Downloads the file from WhatsApp and decrypts it on your server. `authorize` returns `{ message: { type, media } }` from your stored webhook. |

Common image, audio and video types open in the browser. Every other type,
including SVG, downloads as an attachment. Responses are never cached by shared
caches.

## License

MIT
