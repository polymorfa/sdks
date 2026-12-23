# Polymorfa SDK for TypeScript

Use the Polymorfa API from TypeScript or JavaScript on your server: link WhatsApp
numbers, send and receive messages, handle calls, run campaigns and manage your
team.

- [Documentation](https://docs.polymorfa.com)
- [API reference](https://docs.polymorfa.com/api/overview)
- [Examples](https://github.com/polymorfa/sdks/tree/main/examples)

## Install

```bash
npm install @polymorfa/sdk
```

The package is ESM and includes its types. It runs on Node.js 20 or newer,
Bun, Deno and Cloudflare Workers. It does not accept server credentials in a
browser. For browser code, use
[`@polymorfa/ui-kit`](https://www.npmjs.com/package/@polymorfa/ui-kit).

| Import                   | Contents                                                           | Also needs                            |
| ------------------------ | ------------------------------------------------------------------ | ------------------------------------- |
| `@polymorfa/sdk`         | API clients, errors, webhook verification, media decryption        | Nothing                               |
| `@polymorfa/sdk/calls`   | `CallsClient` for answering and placing calls with audio and video | Node.js 22, or a `WebSocket` you pass |
| `@polymorfa/sdk/node`    | Helpers that write media to files                                  | Node.js                               |
| `@polymorfa/sdk/history` | Download and decode history sync files                             | `npm install @bufbuild/protobuf`      |
| `@polymorfa/sdk/s3`      | Move media between WhatsApp and your own S3 bucket                 | `npm install @aws-sdk/client-s3`      |

`@polymorfa/sdk/calls/internal` is used by the UI Kit. Do not import it.

## Send a message

```ts
import { MessagingClient } from "@polymorfa/sdk";

const messaging = new MessagingClient({
  credential: { type: "apiKey", value: process.env.POLYMORFA_API_KEY! },
});

const response = await messaging.messages.send("support", {
  conversation: { phoneNumber: "+15551234567" },
  content: { text: "Your order has shipped." },
});

console.log(response.data.data.id);
```

`"support"` is the Connection that sends the message. You can pass its name or
its ID. The later examples use the `messaging` client created here.

## Clients and credentials

| Client            | Use it for                                                               | Credential                              |
| ----------------- | ------------------------------------------------------------------------ | --------------------------------------- |
| `MessagingClient` | Connections, messages, contacts, groups, calls, templates and QuickLinks | `apiKey`, `projectToken`, `clientToken` |
| `Client`          | Projects, Customers, webhooks, events, campaigns, billing and usage      | `teamApiKey`, `projectToken`            |
| `BridgeClient`    | Finding the regional Bridge socket for a project                         | `projectToken`                          |
| `SystemClient`    | API status, version and health                                           | None                                    |

A team key works in every project of the team. A project token works in one
project. Keep both on your server. Browsers get a short-lived
[client token](#client-tokens-for-browsers) instead.

`Client` with a team key covers the whole team. `project()` returns a view of
one project:

```ts
import { Client } from "@polymorfa/sdk";

const platform = new Client({
  credential: { type: "teamApiKey", value: process.env.POLYMORFA_API_KEY! },
});

const project = platform.project("project_123");
const events = await project.events.list({ limit: 25 });
console.log(events.items);
```

With a project token, pass the project ID when you create the client. This
client has only the project's resources. Team resources such as `members` and
`billing` need a team key.

```ts
import { Client } from "@polymorfa/sdk";

const project = new Client({
  credential: {
    type: "projectToken",
    value: process.env.POLYMORFA_PROJECT_TOKEN!,
  },
  projectId: "project_123",
});
```

### Regions

Each Connection lives in one region, `eu` or `br`. Set `region` to the region of
the Connections you use. The default is `eu`.

```ts
import { MessagingClient } from "@polymorfa/sdk";

const brazil = new MessagingClient({
  credential: { type: "apiKey", value: process.env.POLYMORFA_API_KEY! },
  region: "br",
});
```

A Connection answers only in its own region, so create one client for each
region you use. The SDK chooses the host for each request:

| Host                                                                       | Requests                                                                                                                 |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `https://eu.platform.polymorfa.com`                                        | Team, projects, Customers, billing, usage, QuickLinks, client tokens, and starting or stopping a Connection              |
| `https://eu.messaging.polymorfa.com`, `https://br.messaging.polymorfa.com` | Everything that touches WhatsApp: Connections, messages, webhooks, events, campaigns, audiences, calls, Flows, Functions |

`Client` takes the same `region` option. Use it to reach the webhooks, events
and campaigns of a project in Brazil.

### Client options

| Option              | Default        | Purpose                                                 |
| ------------------- | -------------- | ------------------------------------------------------- |
| `region`            | `"eu"`         | Region of your Connections                              |
| `timeoutMs`         | `30000`        | Time limit for one request                              |
| `maxNetworkRetries` | `2`            | Automatic retries after the first attempt               |
| `apiVersion`        | `"2026-09-22"` | `Polymorfa-Version` sent with each request              |
| `fetch`             | global `fetch` | Your own `fetch`, for example for a proxy or tests      |
| `baseUrl`           | None           | One host for every request, such as a local test server |

## Requests and responses

Every method takes request options as its last argument:

```ts
const controller = new AbortController();

const response = await messaging.connections.retrieve("support", {
  timeoutMs: 5_000,
  maxNetworkRetries: 0,
  signal: controller.signal,
});

console.log(response.data);
console.log(response.metadata.requestId, response.metadata.status);
```

`response.data` is the API response body. Many endpoints wrap their result in a
`data` field, so you read it as `response.data.data`. The types show which ones
do. Events, webhooks, deliveries, operations, Functions and usage return the
result directly in `response.data`.

`response.metadata` has the status, request ID, API version, number of attempts
and response headers. Include the request ID when you contact support.

For an endpoint without a method, use `raw`:

```ts
const response = await messaging.raw.request<{ success: boolean }>({
  method: "GET",
  path: "/messaging/support/contacts",
});
console.log(response.data.success);
```

### Pagination

Cursor-based lists return a `CursorPage`. Loop over it to read every item, or
load one page at a time:

```ts
const deliveries = await platform.webhookDeliveries.list({ limit: 50 });

for await (const delivery of deliveries) {
  console.log(delivery.id, delivery.status);
}

const secondPage = deliveries.hasMore ? await deliveries.nextPage() : null;
console.log(secondPage?.items.length);
```

Other lists return the cursor in the response body. Pass it back as `cursor`:

```ts
let cursor: string | null | undefined;
do {
  const page = await messaging.campaigns.listRecipients(
    "my-project",
    "campaign_123",
    cursor ? { cursor } : {},
  );
  for (const recipient of page.data.data) console.log(recipient.status);
  cursor = page.data.page.nextCursor;
} while (cursor);
```

## Errors

Every failure throws a `PolymorfaError`. The subclass tells you what kind of
failure it was, and `code` gives the exact reason:

```ts
import { PolymorfaError, PolymorfaRateLimitError } from "@polymorfa/sdk";

try {
  await messaging.messages.send("support", {
    conversation: { phoneNumber: "+15551234567" },
    content: { text: "Hello" },
  });
} catch (error) {
  if (error instanceof PolymorfaRateLimitError) {
    console.log("Wait", error.metadata?.headers["retry-after"], "seconds");
  } else if (error instanceof PolymorfaError) {
    console.log(error.code, error.message, error.requestId);
  } else {
    throw error;
  }
}
```

| Class                           | When                                                     |
| ------------------------------- | -------------------------------------------------------- |
| `PolymorfaConfigurationError`   | A client option or argument is wrong. Nothing was sent.  |
| `PolymorfaValidationError`      | 400, 413 or 422                                          |
| `PolymorfaAuthenticationError`  | 401                                                      |
| `PolymorfaPaymentRequiredError` | 402                                                      |
| `PolymorfaAuthorizationError`   | 403                                                      |
| `PolymorfaNotFoundError`        | 404                                                      |
| `PolymorfaConflictError`        | 409                                                      |
| `PolymorfaRateLimitError`       | 429. `rateLimitReason` says which limit.                 |
| `PolymorfaServerError`          | 5xx                                                      |
| `PolymorfaConnectionError`      | The request failed before a response arrived             |
| `PolymorfaTimeoutError`         | The request passed `timeoutMs`                           |
| `PolymorfaCancelledError`       | You aborted `signal`                                     |
| `PolymorfaMediaIntegrityError`  | A WhatsApp file failed its size, hash or signature check |

New error codes can appear at any time, so always handle an unknown `code`.
Error messages and details never contain your credential.

## Retries and idempotency

The SDK retries connection failures, timeouts and 408, 409, 429 and 5xx
responses with a growing delay, and follows `Retry-After`. It retries:

- every read
- a write that has an idempotency key

The API runs a write once for each idempotency key. The SDK creates a key for
each message send, and for every other operation that requires one, and reuses
it for automatic retries. Pass your own key to also prevent duplicates across
restarts and workers:

```ts
await messaging.messages.send(
  "support",
  {
    conversation: { phoneNumber: "+15551234567" },
    content: { text: "Your order has shipped." },
  },
  { idempotencyKey: "order-1042-shipped" },
);
```

Use the same key only for the same request. The API answers
`idempotency_conflict` when the body differs.

### When you don't know the outcome

After a timeout, a connection failure or a code such as `result_unknown`,
`send_outcome_unknown` or `idempotency_outcome_unknown`, the write may have
happened. Do not repeat it with a new key. Repeat it with the same key, or read
the current state first: the message events, the campaign, the call or the
resource you changed.

The SDK never repeats these writes by default, because the API cannot detect a
repeat: `campaigns.addRecipients`, `audiences.addMembers`,
`Client.campaigns.create` and Function invocations.

## Connections

A Connection is a WhatsApp number linked to a project. Link a number with a
QuickLink, a hosted page where its owner connects the number:

```ts
const link = await messaging.quickLinks.create({
  projectId: "project_123",
  region: "eu",
});
console.log(link.data.data.url, link.data.data.connection);

const status = await messaging.quickLinks.retrieve(link.data.data.id);
console.log(status.data.data.status);
```

Then manage the Connection by its name or ID:

```ts
const connection = await messaging.connections.retrieve("support");
console.log(connection.data.data.status);

await messaging.connections.stop("support");
await messaging.connections.start("support");
```

`connections.qr` and `connections.requestPairingCode` pair a number in your own
interface. Your team needs direct pairing turned on. Without it, the API
answers `403`.

## Messages

`messages.send` takes one kind of content: `text`, `image`, `video`, `voice`,
`file`, `sticker`, `stickerPack`, `poll`, `location`, `contact`, `buttons`,
`list`, `carousel`, `template`, `flow`, `product` and more. The types list every
field.

```ts
await messaging.messages.send("support", {
  conversation: { phoneNumber: "+15551234567" },
  content: {
    image: { url: "https://example.com/receipt.png", caption: "Your receipt" },
  },
});

await messaging.messages.send("support", {
  conversation: { phoneNumber: "+15551234567" },
  content: {
    buttons: {
      body: "Continue with this request?",
      buttons: [
        { type: "reply", text: "Continue", id: "continue" },
        { type: "reply", text: "Cancel", id: "cancel" },
      ],
    },
  },
  quotedMessage: { id: "739182640518204" },
});
```

React, mark as read, show typing, edit and delete:

```ts
const conversation = { phoneNumber: "+15551234567" };

await messaging.messages.react("support", {
  conversation,
  id: "739182640518204",
  reaction: "👍",
});
await messaging.messages.markSeen("support", {
  conversation,
  id: "739182640518204",
});
await messaging.messages.setTyping("support", {
  conversation,
  state: "typing",
});
await messaging.chats.editMessage(
  "support",
  "+15551234567",
  "739182640518205",
  { text: "Corrected text" },
);
```

Message IDs are strings. Do not convert them to numbers.

### Templates

Official API Connections start a conversation with an approved template:

```ts
await messaging.messages.send("store", {
  conversation: { phoneNumber: "+15551234567" },
  content: {
    template: {
      name: "order_ready",
      language: "en_US",
      components: [
        { type: "body", parameters: [{ type: "text", text: "Ada" }] },
      ],
    },
  },
});
```

`messaging.cloudTemplates` manages the templates of one Connection.
`messaging.templates` manages templates saved in a project, with previews and
submission to Meta.

### Message history (beta)

`messaging.chats` reads stored conversations and messages. Polymorfa does not
store messages by default. Your team must be in the beta and hosted message
storage must be on for the Connection. The credential needs `chats:read` or
`messages:read`.

```ts
const page = await messaging.chats.listMessages("support", "+15551234567", {
  limit: 50,
  order: "desc",
});
for (const message of page.data.data) console.log(message.id, message.text);
```

## Contacts and groups

```ts
const check = await messaging.contacts.check("support", "+15551234567");
console.log(check.data.data);

const groups = await messaging.groups.list("support");
console.log(groups.data.data);

await messaging.groups.addParticipants("support", "120363000000000000", {
  participants: ["+15551234567"],
});
```

A person can have a Polymorfa ID, a phone number and a username. Store the
Polymorfa ID: a phone number can be missing or change.

Groups on Official API Connections use `messaging.officialGroups`. They are in
beta and need enrollment.

### Usernames

```ts
await messaging.messages.send("support", {
  conversation: { username: "example", usernameKey: "AB12CD" },
  content: { text: "Hello" },
});
```

`username` works on Linked Devices Connections with usernames turned on. Send
`usernameKey` only when the person protects their username with a key: 4 digits,
or 6 uppercase letters and digits. A username can move to another person, so
store the `id` from the response and use it for later messages.

Manage the Connection's own username through `profile`:

```ts
const check = await messaging.profile.checkUsername("support", {
  username: "acme",
});
if (check.data.data.available) {
  await messaging.profile.setUsername("support", { username: "acme" });
}
await messaging.profile.setUsernameKey("support", { key: "0042" });
const own = await messaging.profile.getUsername("support");
console.log(own.data.data.username, own.data.data.hasKey);
```

`deleteUsernameKey` removes the key. `deleteUsername` removes both.

`identities.resolve` finds the ID behind a username. A missing key returns
`username_key_required`, and too many wrong keys return
`username_key_rate_limited`. Stop trying when you see that code.

A username key works like a password. Do not log it or put it in an error
report. The API never returns it, so store the key you set.

## Webhooks

Create a webhook for a project. The secret is returned once, so store it:

```ts
const created = await platform.project("project_123").webhooks.create({
  url: "https://example.com/webhooks/polymorfa",
  eventTypes: ["message.received", "message.failed"],
});
console.log(created.data.webhook.id, created.data.secret);
```

Verify each delivery against the exact bytes you received, before you parse
them:

```ts
import { constructWebhookEvent, isEvent } from "@polymorfa/sdk";

export async function POST(request: Request): Promise<Response> {
  const event = await constructWebhookEvent(
    await request.text(),
    request.headers.get("x-webhook-signature") ?? "",
    process.env.POLYMORFA_WEBHOOK_SECRET!,
  );

  if (isEvent(event, "message.received")) {
    console.log(event.payload.conversation, event.payload.type);
  } else if (isEvent(event, "message.failed")) {
    console.log(event.payload.error);
  }
  return new Response(null, { status: 204 });
}
```

`isEvent` narrows the payload type. Event names that this version does not know
still parse, so ignore the ones you don't handle. The same event can arrive more
than once. Store `event.id` and skip repeats.

In tests, `webhooks.createFixture()` signs an event body with your secret, and
`webhooks.verifyLocal()` checks events forwarded by `polymorfa listen`.

Look up deliveries, send one again, or send a test event:

```ts
const project = platform.project("project_123");
const failed = await project.webhookDeliveries.list({ status: "failed" });

for (const delivery of failed.items) {
  await project.webhookDeliveries.retry(delivery.id);
}
await project.webhooks.test("webhook_123", { eventType: "message.received" });
```

## Events

`events.list` reads past events. `events.stream` follows new ones without a
public URL. Event streams are in beta: your team must be enrolled and the
credential needs `events:listen`.

```ts
const stream = platform.project("project_123").events.stream({
  types: ["message.*", "connection.connected"],
});

for await (const item of stream) {
  console.log(item.event.type, item.webhook?.payload);
  console.log("Resume after", item.cursor);
}
```

The stream reconnects by itself. Save `item.cursor` after you process an event
and pass it as `since` to continue after a restart. `item.webhook` is `null` when
the event body was not kept.

## Media

Download a file from a message received on a Linked Device Connection:

```ts
import { downloadMediaToFile } from "@polymorfa/sdk/node";

const file = await messaging.media.downloadStream("media_123");
console.log(file.contentType, file.filename);
await file.body.cancel();

await downloadMediaToFile(messaging.media, "media_123", "./receipt.pdf", {
  maxBytes: 50 * 1024 * 1024,
});
```

| Method                                | Returns                                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------- |
| `media.downloadStream(id)`            | A stream with its content type, length and filename. Use it for large files. |
| `media.downloadBlob(id)`              | A `Blob`                                                                     |
| `media.download(id)`                  | The whole file in memory                                                     |
| `media.downloadUrl(id)`               | A short-lived signed URL. Treat it like a password.                          |
| `media.downloadFromWhatsApp(payload)` | The file fetched from WhatsApp and decrypted on your server                  |

When a project does not store media, message webhooks carry a `media` field in
place of `mediaUrl`. Pass the payload to `downloadFromWhatsApp`. The SDK checks
the file's hashes and signature before it returns any bytes:

```ts
import { constructWebhookEvent, isEvent } from "@polymorfa/sdk";

const event = await constructWebhookEvent(rawBody, signature, secret);

if (isEvent(event, "message.received") && event.payload.media) {
  const media = await messaging.media.downloadFromWhatsApp(event.payload);
  const blob = await media.blob();
  console.log(blob.type, blob.size);
}
```

The `media` field contains the file's decryption key. Do not log it.

### Upload once, send many times

`whatsappMedia.upload` encrypts a file and uploads it to WhatsApp. Send the
resulting descriptor as often as you like while WhatsApp keeps the file:

```ts
import { readFile } from "node:fs/promises";
import { toWhatsAppMediaSendDescriptor } from "@polymorfa/sdk";

const upload = await messaging.whatsappMedia.upload(
  "support",
  await readFile("./menu.png"),
  { mediaType: "image", mimetype: "image/png" },
);
const descriptor = toWhatsAppMediaSendDescriptor(upload);

await messaging.messages.send("support", {
  conversation: { phoneNumber: "+15551234567" },
  content: { image: { descriptor, caption: "Today's menu" } },
});
```

The descriptor contains the file's key, so store it like a secret.

## Calls

`CallsClient` follows a Connection's calls and gives you their audio and video:

```ts
import { CallsClient } from "@polymorfa/sdk/calls";

const calls = new CallsClient({
  token: process.env.POLYMORFA_API_KEY!,
  connection: "support",
  participant: "voice-agent",
});

calls.on("incoming", async (call) => {
  await call.answer({ exclusive: true });
  call.audio.on("data", (samples) => {
    console.log(samples.length, "samples at", call.audio.sampleRate);
  });
  call.on("ended", (reason) => console.log("Ended:", reason));
});

await calls.connect();

const outgoing = await calls.place("+15551234567");
await outgoing.end();
```

Audio is signed 16-bit mono PCM. Video is H.264. Every incoming call rings until
someone answers or declines it. Several participants can join one call.
`exclusive: true` claims it, and the others get `CallClaimedError`.

Pass `region` for a Connection in Brazil. `CallsClient` connects again after a
network failure, and stops when the API refuses the credential or the
Connection.

To control calls without media, use `messaging.voip`:

```ts
const placed = await messaging.voip.place({
  connection: "support",
  to: "+15551234567",
});
await messaging.voip.end(placed.data.data.callId);

await messaging.voip.updateCallSettings("support", { callsEnabled: false });
```

`platform.calls` has call records and statistics. `platform.callPolicy` and
`platform.callOptOuts` hold blocked countries and your do-not-call list.
Changing the call policy or call retention needs a team key. `platform.voice`
stores audio for calls. Voice features need your team to be enrolled, and
writes answer `voice_not_enabled` until it is.

## Campaigns

A campaign belongs to one project. Create it, add recipients, then launch:

```ts
const created = await messaging.campaigns.create("my-project", {
  name: "August launch",
  templateId: "template_123",
  recipients: [{ phone: "+15551234567", variables: { firstName: "Ada" } }],
});
const campaignId = created.data.data.id;

await messaging.campaigns.addRecipients("my-project", campaignId, {
  recipients: [{ phone: "+442071838750", variables: { firstName: "Alan" } }],
});

await messaging.campaigns.launch("my-project", campaignId, {
  scheduledAt: Date.parse("2027-08-25T09:00:00Z"),
});

const results = await messaging.campaigns.analytics("my-project", campaignId);
console.log(results.data.data);
```

Launch, pause and resume return as soon as the change is accepted. Follow the
`campaign.*` webhook events, or wait for the operation:

```ts
const launched = await platform.campaigns.launch("campaign_123", {
  projectId: "project_123",
});
const operationId = launched.data.data.operationId;
if (operationId) {
  const operation = await platform.operations.wait(operationId);
  console.log(operation.data.status);
}
```

`platform.campaigns` offers the same actions with a team key. Every call names
the `projectId`. Audiences are in `platform.audiences`, contact details and
consent in `platform.audienceProfiles`, and opt-outs in `platform.optOuts`.
Frequency caps are in beta and need enrollment.

## Customers

A Customer is one of your own clients who links WhatsApp numbers to your
product. Turn on Customers for a project, then create one and send a pairing
link:

```ts
const customer = await platform.customers.create({
  projectId: "project_123",
  name: "Ada's Bakery",
  externalCustomerId: "crm_456",
});

const pairing = await platform.customers.createPairingLink(
  customer.data.data.id,
  { projectId: "project_123", methods: ["qr", "phone"] },
);
console.log(pairing.data.data.url);
```

The link's URL is returned once.

## Client tokens for browsers

A client token lets a browser act on one Connection for a short time. Set what
it may do, then create a token for the signed-in user:

```ts
await messaging.clientTokens.updateRules("support", {
  enabled: true,
  allowedActions: "send_message,read_presence",
  recipientMode: "any",
});

const token = await messaging.clientTokens.mint({
  connection: "support",
  ephemeralId: "user_42",
  ttlSeconds: 600,
});
console.log(token.data.data.token, token.data.data.expiresAt);
```

The server credential needs `connections:manage`, `messages:write`,
`contacts:read`, `presence:read`, `presence:observe` and `mcp`.
[`@polymorfa/nextjs`](https://www.npmjs.com/package/@polymorfa/nextjs) has a
ready-made token route.

A token can cover every number of a Customer: pass `customer` in place of
`connection`. Customer tokens are in beta and need enrollment and
`customers:read`. They work for every browser action except MCP.

## Functions

Functions run your code on Polymorfa when an event arrives. Your team must be
enabled for Functions.

```ts
const functions = platform.project("project_123").functions;

const created = await functions.create({ name: "Order lookup" });
const deployment = await functions.deployments.create(created.data.id, {
  deploymentId: crypto.randomUUID(),
  language: "typescript",
  region: "eu",
  compatibilityDate: "2026-09-22",
  source: `export default {
    handler() { return Response.json({ status: "ok" }); }
  };`,
  egressOrigins: [],
  secretVersionIds: [],
});
console.log(deployment.data.id);
```

## Billing, usage and logs

```ts
const balance = await platform.billing.retrieve();
console.log(balance.data.data);

const usage = await platform.usage.summary();
console.log(usage.data);

const project = platform.project("project_123");
for await (const log of project.requestLogs.tail()) {
  console.log(log.method, log.route, log.status);
}
```

`platform.analytics.get()` returns message and call results for a project.
`platform.banSafe` reports the health of your Connections.

## Testing

Test Connections behave like WhatsApp numbers without sending anything to
WhatsApp. They need Test Connections access, with `sandbox:read` to read and
`sandbox:write` to act.

```ts
await messaging.testing.triggerEvent("project_123", "my-test-number", {
  event: "message.received",
  overrides: { text: "hi", from: "+15550100001" },
});

await messaging.testing.sendPhoneMessage("project_123", "my-test-number", {
  to: "+15550100002",
  text: "Hello from the phone",
});
```

`triggerEvent` sends a signed event with `source: "test"` to your webhooks. Each
project can send 30 test events and phone messages a minute. Use
`TEST_EVENT_FIXTURES` for the list of events. For Official API Test
Connections, use `testing.getCloud`, `testing.sendCloudInbound` and
`testing.setCloudOutboundStatus`.

## Versions and support

Until 1.0, a minor version can contain breaking changes. Read the
[changelog](https://github.com/polymorfa/sdks/blob/main/CHANGELOG.md) before you
upgrade. Report problems in
[GitHub issues](https://github.com/polymorfa/sdks/issues), without credentials
or customer data.

## License

MIT
