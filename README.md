# Polymorfa SDKs

Handwritten API clients, UI packages, and developer tooling for Polymorfa.

The repository contains the TypeScript server SDK, the UI Kit (a
framework-neutral browser runtime, shared UI contracts, web components, React
bindings, an opt-in event store and a production-gated developer assistant in
one package), and thin Next.js server helpers. The exact Messaging and Platform sources are pinned in
`contracts/source.json`; the Graph-compatible catalog, marketing status and
Flow encryption routes are pinned to the same API commit in
`contracts/cloud-api-supplements.json`. Full Graph API parity is outside this
SDK's scope; `cloudCatalogs`, `cloudMarketing.status`, and `flowEncryption` provide
typed clients for their respective Graph resources.

The API includes an enrolled hosted message history beta.
`MessagingClient.chats` has typed conversation and message reads for server
credentials. These methods do not make the beta available before enrollment,
HMS enablement, deployment, and SDK publication.

## Package architecture

| Package                            | Runtime              | Responsibility                                                                    |
| ---------------------------------- | -------------------- | --------------------------------------------------------------------------------- |
| `@polymorfa/sdk`                   | Server               | Messaging, management, system, and Bridge server clients                          |
| `@polymorfa/sdk/calls`             | Node.js 22+, Browser | Calls lifecycle, answer/join/leave, and programmatic media sockets                |
| `@polymorfa/ui-kit`                | Browser              | Client-token transport and framework-neutral product controllers                  |
| `@polymorfa/ui-kit/appearance`     | Isomorphic           | Appearance, locale, direction, motion, and diagnostic contracts                   |
| `@polymorfa/ui-kit/web-components` | Browser              | Portable custom elements for React-free, Vue, Svelte, and plain HTML applications |
| `@polymorfa/ui-kit/react`          | Browser              | React bindings over the same controllers                                          |
| `@polymorfa/ui-kit/store`          | Browser              | Opt-in IndexedDB store for webhook-shaped events, with live sources and chat data |
| `@polymorfa/nextjs`                | Server               | App Router-compatible client-token and webhook helpers                            |
| `@polymorfa/ui-kit/devtools`       | Development browser  | Configuration, theme, viewport, network, and redacted diagnostic assistant        |

The `@polymorfa/sdk` package root supports Node.js 20+, Cloudflare Workers,
Deno, and Bun for HTTP clients and native webhook verification. Its `/node`
entry contains Node.js file helpers.

SDK changes target `main`. Nightly prereleases use npm's `dev` tag after matching
staging acceptance; stable releases require matching production acceptance and
the protected release workflow. Source availability does not establish package
publication or feature availability. See [the release gates](docs/releasing.md).

The UI Kit packages are `@polymorfa/ui-kit` and its subpaths. React is an
optional peer dependency used only by `/react` and `/store/react`. See the
[UI Kit guide](packages/ui-kit/README.md) for the import map.

For a small browser preview against staging, see the [Calls example](examples/calls-example/README.md).

## Preview releases

The manual `preview` channel publishes checked SDK and UI Kit prereleases before
deployed API acceptance. Their provenance records feature holds and incomplete
SDK coverage. Preview publication does not establish API feature availability.
These packages use the `preview` npm tag and distinct `-preview.<timestamp>`
versions; `dev` and `latest` retain their acceptance requirements. After the
preview tags appear in npm, install matching packages with:

```bash
npm install @polymorfa/sdk@preview @polymorfa/ui-kit@preview
```

See the
[release procedure](docs/releasing.md#preview-publication).

## TypeScript development install

The daily workflow checks `main` at 02:00 UTC and publishes eligible nightly
packages under the `dev` dist-tag, with versions such as
`0.1.0-dev.20260919094454`. Missing or mismatched staging acceptance blocks
publication:

```bash
npm install @polymorfa/sdk@dev
```

Pin an exact version for reproducible installs. Check
`npm view @polymorfa/sdk dist-tags` for published channels. To use unpublished
changes, check out their exact SDK commit and build packed tarballs:

```bash
git clone --branch main https://github.com/polymorfa/sdks.git
cd sdks
npm ci
npm run build:workspaces
npm pack -w @polymorfa/sdk           # add -w @polymorfa/ui-kit for browser apps
npm install /path/to/sdks/polymorfa-sdk-0.1.0-dev.0.tgz   # from your application
```

See [docs/releasing.md](docs/releasing.md) for the version scheme and the
publishing workflow.

`npm install github:polymorfa/sdks#main` does not install the SDK: the
repository root is a private workspace, and `@polymorfa/sdk` lives in
`packages/typescript`.

The published package name and root import are already stable:

```ts
import {
  BridgeClient,
  Client,
  MessagingClient,
  SystemClient,
} from "@polymorfa/sdk";
```

Node.js 20 or newer is required. The package has no runtime dependencies.

The programmatic Calls client ships inside the same package as the
`@polymorfa/sdk/calls` subpath; there is no separate Calls package to install.
`@polymorfa/ui-kit` depends on `@polymorfa/sdk` and uses this same Calls
client, so errors raised by browser calls are the classes exported from
`@polymorfa/sdk/calls`:

```ts
import { CallsClient } from "@polymorfa/sdk/calls";
```

`@polymorfa/sdk/calls` needs Node.js 22 or newer for its built-in `WebSocket`.
On older runtimes, pass a `WebSocket` implementation to `CallsClient`.

## Messaging client

```ts
import { MessagingClient } from "@polymorfa/sdk";

const messaging = new MessagingClient({
  credential: {
    type: "apiKey",
    value: process.env.POLYMORFA_MESSAGING_API_KEY!,
  },
  apiVersion: "2026-09-22",
});

const connections = await messaging.connections.list();
console.log(connections.data.data, connections.metadata.requestId);

const sent = await messaging.messages.send(
  "support",
  {
    conversation: { phoneNumber: "+15551234567" },
    content: { text: "Hello" },
  },
  { idempotencyKey: crypto.randomUUID() },
);
console.log(sent.data.data.id, sent.metadata.attempts);
```

Messaging credentials use an explicit discriminator. Team server keys
use `{ type: "apiKey", value }`, project tokens use
`{ type: "projectToken", value }`, and short-lived client tokens use
`{ type: "clientToken", value }`. A discriminator/prefix mismatch fails before
any network request. Server credentials are rejected in browser runtimes.

The handwritten Messaging resources in this milestone are:

- `banSafe`: retrieve and update project Safe Mode, warm-up, Ban Insurance
  evidence, and Health policy settings, and one Connection's Safe Mode override,
  with a team key or project token
- `connections`: list, retrieve, update, delete, start, stop, restart,
  logout, account, and entitlement-gated direct JSON QR or phone pairing
- `quickLinks`: create, retrieve, and cancel hosted QuickLink pairing flows
- `cloudOnboarding`: continue an issued Meta Cloud API QuickLink from a trusted
  server
- `cloudTemplates`: list, retrieve, create, edit and delete Meta templates for a
  Connection using the Cloud API method; separate from project template drafts
- `cloudCatalogs`: read WABA product-catalog links through the Graph facade
- `cloudMarketing`: read Meta's raw WABA Marketing Messages status strings without interpreting eligibility
- `flowEncryption`: read or register a public Flow encryption key for one Meta phone number
- `business`: manage the connected Business App profile, commerce catalog,
  products, collections, orders, compliance, linked accounts, and eligibility
- `calls`: reject an identified incoming Linked Device call
- `voip`: place, accept, reject, leave, and end Polymorfa Calls, add
  participants, read a person's call permission on a Cloud API Connection, check a
  destination before dialing, and read or update a connection's call settings
- `campaigns`: list, create (with inline recipients), retrieve, inspect
  analytics, launch, pause, resume, stop, requeue, and page or append campaign
  recipients through the Messaging control plane
- `messages`: send every contract-defined message kind through one typed send
  union, mark seen, set typing state, react, and star
- `media`: download binary media, retrieve metadata, and request durable object
  persistence
- `chats`: edit or delete sent messages, archive or unarchive chats, and set
  disappearing-message timers
- `channels`: list, create, retrieve, and delete channels; page channel
  messages and updates; and manage viewing, reactions, live-update
  subscriptions, following, and mute state
- `contacts`: list, check registration, retrieve contact metadata, inspect the
  blocklist, profile picture, user info, devices, and business profile, and
  block or unblock a contact
- `groups`: list, retrieve, create, join, leave, manage invite codes and
  participants, and update group profile and permission settings
- `labels`: list, create, update, delete, list a chat's labels, and replace a
  chat's complete label set
- `identities`: resolve one phone number, public user ID, BSUID, or username to known
  identity aliases
- `observationPolicies`: retrieve and update project ceilings and connection
  overrides for presence, typing, and label observation
- `profile`: retrieve the connection profile and set its name, status, or JSON
  URL/base64 picture source, plus delete the picture
- `privacy`: retrieve account privacy, update setting-specific values, and set
  the account default disappearing-message timer
- `presence`: set and inspect the connection's own non-authoritative presence
  snapshot, inspect retained chat observations, and subscribe to user presence
- `quickReplies`: list, create, replace, and delete remembered Business App
  quick replies
- `templates`: list, create, retrieve, update, delete, preview, and submit to
  Meta
- `users`: retrieve a display-only identity verification code for a stable
  LID-backed user ID
- `webhooks`: list, create, retrieve, update, and delete

## Management client

```ts
import { Client } from "@polymorfa/sdk";

const client = new Client({
  credential: {
    type: "teamApiKey",
    value: process.env.POLYMORFA_PLATFORM_API_KEY!,
  },
});

const projects = await client.projects.list();
const connections = await client.connections.list({
  projectId: projects.data.data[0]?._id,
});

const project = client.project("project_123");
const events = await project.events.list({ limit: 25 });
console.log(events.items, events.response.metadata.requestId);

const indexed = await project.events.list({ afterOffset: "0" });
console.log(indexed.highWatermark, indexed.nextOffset);
```

`Client` binds its ownership context when you construct it. A team
API key without `projectId` creates a team client. Call
`client.project(projectId)` to create an immutable project view, or construct a
project view directly with a team key or a `pmfa_pt_` project token:

```ts
const project = new Client({
  credential: {
    type: "projectToken",
    value: process.env.POLYMORFA_PROJECT_TOKEN!,
  },
  projectId: "project_123",
});
```

Project tokens require an explicit project ID. The server verifies the initial
token-to-project binding. A later attempt to bind that client to another
project fails before transport. `Client` also rejects browser client tokens and
the CLI-only `pmfa_ls_` listener credential before transport. Team
keys must use the single v1 form `pmfa_` plus 72 unpadded base64url characters;
project tokens must use `pmfa_pt_` plus 94. The SDK validates that grammar
without decoding the credential. Retired call-agent and socket tickets and
simulated-device capabilities are also rejected before transport.

Both team and project views expose owner-bound resources:

- `events`: list, retrieve, and replay durable events
- `webhooks`: list, create, retrieve, update, delete, test, and rotate secrets
- `webhookDeliveries`: list and retrieve deliveries, list and retrieve their
  physical attempts, and retry a delivery
- `quickLinkSettings`: retrieve and update the saved QuickLink configuration
- `operations`: list, get, wait for, list transitions of, and cancel
  asynchronous operations

Cursor list methods return `CursorPage<T>`. With `afterOffset`,
`project.events.list` returns a `FollowableIndexedEventPage`; use `nextOffset`
and `nextPage()` to continue in ingestion order. Mutations return typed receipts
with the resource, operation, and idempotency identifiers supplied by the API.

```ts
const enrollment = await client.projects.requestProductionEnrollment(
  "project_123",
  { business },
);
const done = await client.operations.wait(enrollment.data.data.operationId, {
  maxWaitMs: 10 * 60_000,
});
if (done.data.status !== "succeeded") {
  console.error(done.data.status, done.data.error?.code);
}
```

`operations.wait` chains server long-polls (up to 30 seconds each) until the
operation succeeds, fails, or is cancelled, its `sequence` passes
`afterSequence`, or `maxWaitMs` (default 5 minutes) ends. It returns the latest
state, so check `status`. `operations.get(id, { wait })` makes one long-poll
read. `operations.cancel(id)` works only while `capabilities.cancellable` is
true and sends a generated `Idempotency-Key` unless you pass one. Reads need
`operations:read`; cancellation needs `operations:cancel`. Team
clients see team and project operations and accept a `projectId` filter;
project clients see only their project.

The team view also exposes these management resources:

- `teams`: retrieve the team visible to the API key
- `apiKeys`: list key metadata and deactivate a team key
- `members`: list team members
- `auditLogs`: list the team audit trail with live action, resource,
  and limit filters
- `connectionBans`: list all or active connection bans
- `securityIncidents`: list and acknowledge leaked-credential incidents
- `projectTokens`: list token metadata for an explicit project
- `sipTrunks`: list, create, retrieve, update, delete, and rotate the
  credentials of a project's SIP trunks, and read the SIP address of each
  Connection region (`eu`, `br`) with `endpoint()` (also on project clients)
- `calls`: call statistics, paginated call detail records, and CSV or NDJSON
  export of call records for the team or one project (also on project clients)
- `voice`: Voice Automation beta audio uploads, synthesis, previews, retention,
  deletion and provider credentials, subject to API enrollment and deployment
- `callRetention`: retrieve and update how long Polymorfa keeps the team's
  call data (also readable on project clients; changes need a team API key)
- `billing`: retrieve balance and currency, inspect usage meters, list
  transactions and tier pricing
- `usage`: read metered call usage for a month, list or iterate usage records
  for a call or Connection (also on project clients), and read usage gate modes,
  limits and decisions (team clients only). Usage is measured, not
  charged.
- `banSafe`: inspect Health, telemetry collection, signal definitions, findings,
  restrictions, incidents, claims, and Health action history; report and retract
  customer incidents
- `projects`: list, create, request production enrollment, approve, and cancel;
  retrieve and update Safe Mode, warm-up, Ban Insurance evidence, and Health
  policy settings; list same-number pairs that can merge into Hybrid Link
- `connections`: list, start, stop, or delete one connection; stop or delete a bounded
  batch; review and confirm a tier change, including the Hybrid Link
  resolution or merge; create a testing connection; and retrieve or update the
  connection Safe Mode override
- `campaigns`: list, create, retrieve, update, delete, lifecycle actions,
  analytics, events, and paged or appended recipients. The single-campaign
  operations require the owning `projectId`. This resource is available only
  on team clients. `create` requires `CreatePlatformCampaignRequest`
  with `name` and `projectId`; its named JSON fields pass through unchanged.
  `update` accepts `recipientListId` to point an unlaunched draft at another
  audience, or null to detach it
- `customers`: enable Customers for a project; create, list, retrieve, update,
  archive, and restore Customers; inspect Connections and events; create, list,
  and revoke pairing links; and transfer Connections between Customers
- `audiences`: list, create from inline members or a spreadsheet import,
  retrieve, delete, create an upload URL, and add, page, or remove members
- `optOuts`: list, create one, create a batch, delete by phone number, and read
  or replace the team's STOP/START keyword settings
- `callPolicy`: retrieve and replace the team's blocked country codes for calls
- `callOptOuts`: list, add one, import up to 5,000, and remove entries on the
  team's do-not-call list
- `media`: retrieve a URL, delete, and create an upload URL

Customer creation and pairing-link creation require caller-supplied
idempotency keys. The SDK returns the pairing URL only on the first successful
creation attempt. Customer list responses retain their cursor metadata under
`response.data.page`.

Audience creation and membership, campaign creation and recipients, and opt-out
settings are fully typed. The remaining campaign, audience, opt-out, and media operations
expose their payloads as open objects in the pinned contract, so those methods
use the exported `PlatformPayload` type instead of claiming fields the contract
does not define.

`Client.campaigns.recipients` returns a cursor page. `status` finds, for
example, the recipients a campaign skipped because they opted out:

```ts
let cursor: string | undefined;
do {
  const page = await client.campaigns.recipients(campaignId, {
    projectId,
    status: "skipped",
    ...(cursor === undefined ? {} : { cursor }),
  });
  for (const recipient of page.data.data) {
    console.log(recipient.phone, recipient.lastError);
  }
  cursor = page.data.page.nextCursor ?? undefined;
} while (cursor !== undefined);
```

Appending recipients or audience members accepts partial success: the result
reports `added`, `duplicateCount`, `invalidCount` and up to 20 `invalidRows`.

Platform template and Flow endpoints require a live dashboard bearer and reject
team server keys. They are intentionally absent from `Client`;
browser template tooling must reach them through an application-owned server
adapter that authorizes the signed-in user.

### WhatsApp analytics

`client.analytics.get({projectId, connectionId, start, end})` reads activity,
completed 24-hour direct-chat delivery/read/reply cohorts, response times and
connection vitals. Times are Unix milliseconds and the range is at most 366
days. A project-bound client confines the request to its own project. Requires
`connections:read` and Analytics enabled by a team owner or admin in the Console.
Disabled results contain no business data. Missing coverage has null rates;
read receipts do not prove an app open. `measured` distinguishes observed zero
activity from a Connection without telemetry. No contact identities or message
content are returned. See the [Analytics guide](https://docs.polymorfa.com/console/analytics).

### Recipient observations

`analytics.get()` exposes optional `recipientActivity` on the combined summary
and each Connection. Hourly rows preserve recipient numbering country, complete-list
linked-device count range and primary/linked/unknown signal source. Country and
count fields also appear on joint `conversationBreakdown` rows; older buckets use
Unknown. `primary_only`, `one_linked` and `two_plus_linked` exclude device zero from
the linked count.

Delivery receipts indicate delivery to a device, independently of read receipts.
Multiple devices can receipt the same message. Quiet-gap sums and completed sample
counts support weighted means; quiet does not establish offline or power state.
Check `measured`, `complete`, `droppedSignals` and `truncated` before interpreting
averages. Message type/length/source filters do not apply to recipient activity
rows because those dimensions are not collected together.

These additions are pinned to the producer in
`contracts/analytics-device-signals.json`; source availability does not publish a
package or advance the accepted API contract. Publication requires matching
runtime acceptance. Linked Devices produces these aggregates; Official messaging
Analytics remains unmeasured.

### Collector metrics

`client.analytics.metrics({windowHours: 24, format: "openmetrics", segments: true})` returns Prometheus/OpenMetrics text with HTTP metadata, on root and project clients.
Counts are overlapping-window gauges, with denominators, measurement coverage and observation times.
Requires `connections:read` and the same Analytics opt-in. Disabled exports contain only
enablement and window metadata. [Collector configuration](https://docs.polymorfa.com/console/analytics-collectors).

Analytics responses also expose completed observed phone activity spans and
quiet gaps, duration sums, sample counts and weighted averages. Ranges up to
48 hours use hourly activity buckets; longer ranges and call series use daily
UTC buckets. These signals do not establish phone online/offline or power state.
See the [measurement definitions](https://docs.polymorfa.com/console/analytics#phone-polymorfa-and-customer-activity).

### Device analytics

`client.analytics.get({start, end, projectId, connectionId})` reads scoped Analytics.
A project-bound client is confined to its project. Requires `connections:read` and
Analytics enabled by a team owner or admin. `deviceAnalytics` counts observed
live direct messages by estimated sending client family, separately for people
messaging your Connections and for your own Connections sending. Message ID prefixes are
estimates, not hardware verification. Unknown is included; incomplete coverage
has null shares. Older retained buckets have no device measurements.

`connections[].deviceAnalytics.inventory` lists up to 25 observed device indexes
belonging to that Connection, with a coarse reported class and last
observed sending activity. A later device-list change sets `listCurrent=false`
and makes the count/membership unknown until a fresh list arrives. The combined
summary has no inventory. No recipient device identities or raw message IDs
are retained in Analytics.

For a fresh list of a recipient's linked-device indexes, use
`client.messaging.contacts.devices(connectionId, contactId)`. This existing
scoped read does not establish OS, model or device ownership. See the
[device guide](https://docs.polymorfa.com/sdks/typescript/devices).

`client.analytics.metrics({windowHours:24, format:"openmetrics"})` exports
windowed gauges for platform message counts/shares and owned-device list coverage.
Do not apply `rate()` or `increase()` to overlapping windows.

### Request logs

`client.requestLogs` reads a project's API and MCP requests from the last 30
days (`logs:read`). A team client passes `projectId`; a project client reads
only its own project.

```ts
const page = await client.requestLogs.list({
  projectId,
  status: ["4xx", "5xx"],
  limit: 20,
});
// page.nextCursor lists older requests; page.followCursor lists newer ones.

const controller = new AbortController();
for await (const log of client.requestLogs.tail({
  projectId,
  backfill: 10,
  intervalMs: 2000,
  signal: controller.signal,
})) {
  console.log(log.createdAt, log.method, log.route, log.status, log.traceId);
}
```

`tail` yields new requests oldest first. It polls every `intervalMs` (1,000 to
60,000) while idle, reads again at once while more requests are waiting, and
waits for `Retry-After` when the API rate limits reads. Entries carry the
request ID and the W3C trace ID returned in `X-Trace-Id`. See
[Read and tail request logs](https://docs.polymorfa.com/api/request-logs).

## Call consent

Polymorfa checks every call against the team's call policy before the
destination rings. The policy is team-wide and needs a team key;
project tokens and client tokens receive `403`.

```ts
import { Client, MessagingClient } from "@polymorfa/sdk";

const client = new Client({
  credential: {
    type: "teamApiKey",
    value: process.env.POLYMORFA_TEAM_KEY!,
  },
});

const policy = await client.callPolicy.retrieve();
await client.callPolicy.update({
  blockedCountryCodes: ["44", "1876"],
  expectedRevision: policy.data.revision,
});

const added = await client.callOptOuts.create({
  phoneNumber: "+14155550123",
  note: "Asked not to be called on 2026-09-18",
});
added.metadata.status; // 201 for a new entry, 200 when already listed

for await (const entry of await client.callOptOuts.list({ limit: 100 })) {
  console.log(entry.phoneNumber ?? entry.bsuid, entry.source);
}
```

Blocked codes are country calling codes or longer dialing prefixes, 1 to 4
digits without `+`. `update` replaces the whole list; send `[]` to allow every
country. Pass the `revision` you read as `expectedRevision` to refuse an
overwrite (`409 state_conflict`). `import` adds up to 5,000 entries at once and
reports invalid ones in `rejected`. A full list (100,000 entries) fails with
`409 call_opt_out_limit`.

A Cloud API Connection can call a person only after that person grants permission.
Ask with `callPermissionRequest` content, then read the answer:

```ts
const messaging = new MessagingClient({
  credential: {
    type: "apiKey",
    value: process.env.POLYMORFA_MESSAGING_API_KEY!,
  },
});

await messaging.messages.send("support", {
  conversation: { phoneNumber: "+14155550123" },
  content: {
    callPermissionRequest: {
      body: "We would like to call you about order 1522.",
    },
  },
});

const permission = await messaging.voip.retrieveCallPermission(
  "support",
  "+14155550123",
);
permission.data.data.status; // "none" | "temporary" | "permanent" | "revoked"

const check = await messaging.voip.check({
  connection: "support",
  to: "+14155550123",
});
check.data.data.refusal; // null, or the first reason a call would fail
```

`retrieveCallPermission` asks WhatsApp during the request: `fresh` is `false`
when WhatsApp could not be reached and the stored state is returned with
`actions: null`. `check` runs the same checks a placement runs without placing
a call or reserving anything. Both need a server credential.
`retrieveCallPermission` answers `409 unsupported_for_connection` on a
Linked Device Connection; `check` supports Linked Device Connections and returns
`permission: null` for them. If required call-check state is unavailable,
`check` raises `PolymorfaServerError` (`503 service_unavailable`); no allow or
refusal result is returned.

A send refused by WhatsApp's request limit raises `PolymorfaRateLimitError`
with `code` `call_permission_request_limited`, `rateLimitReason`
`call_permission_request`, and the `retry-after` header in
`error.metadata.headers`. An already permanent permission raises
`PolymorfaConflictError` (`call_permission_granted`). A refused placement
raises `PolymorfaAuthorizationError` with `call_recipient_opted_out` or
`call_destination_blocked`.

Permission changes arrive as the `call.permission_changed` webhook event, typed
as `CallPermissionChangedPayload`. No event is sent when a temporary permission
reaches `expiresAt`.

## System and Bridge clients

`SystemClient` calls the credential-free status, version, readiness, and
liveness routes. It does not accept a credential:

```ts
import { SystemClient } from "@polymorfa/sdk";

const system = new SystemClient();
const [status, version, health, ping] = await Promise.all([
  system.status(),
  system.version(),
  system.health(),
  system.ping(),
]);
```

`BridgeClient` accepts only a project token and exposes one discovery method:

```ts
import { BridgeClient } from "@polymorfa/sdk";

const bridge = new BridgeClient({
  credential: {
    type: "projectToken",
    value: process.env.POLYMORFA_PROJECT_TOKEN!,
  },
});

const route = await bridge.routes.resolve();
console.log(route.data.wsUrl, route.data.expiresAt);
```

Route discovery returns the regional Bridge connection details. The client does
not open the WebSocket, manage reconnects, or participate in the CLI listener
protocol. A `pmfa_ls_` listener credential is rejected before transport.

## Response metadata and errors

Every request resolves to an `ApiResponse<T>`:

```ts
interface ApiResponse<T> {
  readonly data: T;
  readonly metadata: {
    readonly status: number;
    readonly requestId?: string;
    readonly apiVersion?: string;
    readonly attempts: number;
    readonly headers: Readonly<Record<string, string>>;
  };
}
```

Failures use exported error classes for configuration, validation,
authentication, authorization, not found, conflict, rate limiting, server,
connection, timeout, and caller-cancellation cases. HTTP errors carry status,
request ID, decoded details, and response metadata when the server supplied
them.

Every API error also exposes the fields from its error body:

```ts
import { PolymorfaError, PolymorfaRateLimitError } from "@polymorfa/sdk";

try {
  await messaging.messages.send("sales", message);
} catch (error) {
  if (error instanceof PolymorfaError) {
    error.code; // "conversation_window_closed", typed as PolymorfaErrorCode
    error.requestId; // body `request_id`, else the X-Request-Id header
    error.requestLogUrl; // Console request log, for team keys and project tokens
    error.docUrl; // https://docs.polymorfa.com/api/errors#conversation-window-closed
  }
  if (error instanceof PolymorfaRateLimitError) {
    error.rateLimitReason; // "whatsapp", "request_rate", ...
  }
}
```

`PolymorfaErrorCode` lists the documented codes, including
`recipient_not_on_whatsapp`, `conversation_window_closed`,
`template_not_approved`, `media_too_large`, `whatsapp_rate_limited`,
`new_chat_limit_reached`, `whatsapp_account_restricted`, the BanSafe codes, the Calls and SIP trunk codes,
and the call consent codes (`call_recipient_opted_out`,
`call_destination_blocked`, `call_permission_request_limited`,
`call_permission_granted`, `call_opt_out_limit`),
and still accepts codes a newer API adds. `POLYMORFA_ERROR_CODES` and
`isKnownPolymorfaErrorCode()` are exported. `requestLogUrl` is absent for
client tokens and for requests the API did not log. `BrowserError` exposes
`code`, `requestId`, and `docUrl` from the same body, so browser callers get the
request ID even when the `X-Request-Id` header is not readable.

## Timeouts, cancellation, retries, and idempotency

Client defaults are a 30-second timeout and two network retries. Configure
them on the client or override them for one request:

```ts
const controller = new AbortController();

const response = await client.projects.create(
  { name: "Support" },
  {
    signal: controller.signal,
    timeoutMs: 5_000,
    maxNetworkRetries: 1,
    idempotencyKey: "project-support-2026-08-19",
  },
);
```

GET, HEAD, and OPTIONS requests can retry transient connection failures,
timeouts, HTTP 408, 409, 429, and server failures. POST, PUT, PATCH, and DELETE
requests retry only when the caller supplies an idempotency key. The transport
honors `Retry-After`, then uses bounded exponential backoff with jitter.

Campaign recipient and audience member appends (`campaigns.addRecipients` on
both clients and `audiences.addMembers`) are sent once. The API does not replay
them, so a retry after a lost response would count the first attempt's rows as
duplicates. They retry only when that request sets both `maxNetworkRetries`
and `idempotencyKey`; the key does not make the API replay the append.

## API versions and raw requests

Set `apiVersion` on a client or a single request. Use a date-form API revision,
such as `2026-09-22`. The SDK sends it as the `Polymorfa-Version` header.
Native calls default to `2026-09-22`, which is also the oldest revision the API
accepts. Earlier pins, including `2026-03-20`, return a `400` error.

Every client exposes `raw.request<T>()` for deliberate API escape hatches:

```ts
const response = await client.raw.request<{ data: unknown }>({
  method: "GET",
  path: "/platform/events/event_123",
});
```

Team raw paths remain relative API paths. Project raw paths are
relative to the bound project and receive the encoded
`/platform/projects/{projectId}` prefix automatically. Project raw requests reject
absolute URLs, traversal, explicit project prefixes, backslashes, and
`Authorization` overrides before transport. Raw requests retain typed errors,
metadata, cancellation, API versions, retry rules, and idempotency.

`raw.paginate()` accepts a page decoder and returns `CursorPage<T>`, which
supports `items`, `nextCursor`, `hasMore`, `nextPage()`, and async item
iteration. The current contract has few cursor endpoints; the primitive is
available for new endpoints without reimplementing transport behavior in the
CLI.

## Webhooks

Verify the exact raw request body before parsing:

```ts
import { isEvent, webhooks } from "@polymorfa/sdk";

const event = await webhooks.verify({
  body: rawBody,
  signature: signatureHeader,
  secret: webhookSecret,
});
if (isEvent(event, "message.received")) {
  console.log(event.payload);
}
```

Native deliveries use the hexadecimal `X-Webhook-Signature` value. The helper
also accepts the `sha256=<hex>` compatibility form. Verification uses
HMAC-SHA256 and constant-time comparison over the unmodified bytes. Recognized
events narrow to exported payload types, including messages, connections, groups,
presence, contacts, chats, calls, labels, history sync, Meta Cloud API contact
sync and Business app echoes, command results, call permission changes, and business quick replies. Unknown event names and payloads are preserved for
forward compatibility.
`webhooks.verifySignature()` returns a boolean without parsing.
`webhooks.createFixture()` creates exact-byte local fixtures, and
`webhooks.verifyLocal()` verifies payloads re-signed by local CLI forwarding.
The older `constructWebhookEvent` and `verifyWebhookSignature` exports remain
available through the first stable major. A later major can remove them with a
migration release.

Messaging server credentials can manage webhook registrations through
`MessagingClient.webhooks`. The management `Client` owns the separate durable
team and project event, webhook, delivery, attempt, and operation
resources described above. Dashboard and staff routes retain their separate
credential requirements.

`Client.events.stream()` exposes the server event stream as an `AsyncIterable`,
and `Client.events.liveSource()` adapts it for `@polymorfa/ui-kit/store`. Both require
the server event stream's scope and beta access. `polymorfa listen` connects to
a separate CLI-only forwarding protocol; its `pmfa_ls_` credential cannot be
used by `Client`, `MessagingClient`, or their raw request helpers.

## QuickLink lifecycle and settings

`MessagingClient.quickLinks.create()`, `retrieve()`, and `cancel()` map the
authenticated hosted lifecycle at `/messaging/quicklinks`. They accept team
API keys or project tokens with `quicklink:manage`; browser client tokens fail
before transport. Team keys can set `projectId` on creation, while a
project token remains bound by the server.

These methods expose the short-lived connection URL and status record. They do
not add list, recovery, or history operations that the API does not provide.

`client.quickLinkSettings.retrieve()` and `update()` map only the management
`GET /platform/quicklink` and `PUT /platform/quicklink` settings contract. The same methods
on `client.project(projectId)` use the immutable project ownership context.

Saved settings hold the project's `successCallbackUrl` and `failureCallbackUrl`
HTTPS destinations and `allowPhoneChange`, which controls whether recipients can
replace a prefilled number (default `false`). The API copies callback
destinations into each link when it is issued. Settings have no redirect-URI
allowlist. `hideWatermark: true` requires an active Branded QuickLink add-on.

## Browser controllers and UI

Browser code accepts only short-lived `pmfa_ct_` tokens returned by an
application callback. It rejects server credentials and absolute request URLs.
The framework-neutral controllers cover conversations, composing,
template building, and one-to-one and group calls. They expose immutable snapshots through
`getSnapshot()` and `subscribe()`; React and Web Components render those same
objects rather than reimplementing product state.

QuickLink is a hosted Polymorfa page, not a browser SDK surface. Create the link
on your server with `MessagingClient.quickLinks.create()` and send the person
to the returned `data.url`.

```ts
import {
  BrowserMessagingClient,
  createClientTokenProvider,
} from "@polymorfa/ui-kit";

const getClientToken = createClientTokenProvider();
const messaging = new BrowserMessagingClient({
  connection: "support",
  getClientToken,
});

await messaging.messages.setTyping({
  conversation: { id: "739182640518203" },
  state: "typing",
});
```

The browser Messaging client is connection-bound and exposes only the runtime's
exact client-token action allowlist. `createBrowserComposerActions` connects
text/reply compose boxes to that client. Conversation history, template
management, media upload, and call lifecycle/control stay behind explicit
application-owned adapters because client tokens cannot call those routes.

The canonical template builder is the paired path for template management:
`MessagingClient.templates` performs server operations,
`createTemplateBuilderRoute` authorizes and scopes same-origin browser actions,
and `createSameOriginTemplateBuilderTransport` connects the framework-neutral
controller without exposing a server key, project slug, or submission connection.
The controller models standard, carousel, authentication, and limited-time
offer definitions and keeps saving separate from Meta submission.

The UI Kit web components in `@polymorfa/ui-kit/web-components` are custom
elements for plain HTML and for frameworks that interoperate with the Custom
Elements standard. The UI Kit React components in `@polymorfa/ui-kit/react`
provide idiomatic hooks and components, including controlled and SDK-owned
controller lifecycles.

### Call links in this source revision

`MessagingClient.voip.createCallLink` and `previewCallLink` require a server
credential with `connections:manage` and a Linked Device Connection with calling
enabled. They are source additions pending matching API deployment and SDK
publication; client tokens are refused. They do not place or join a call.

```ts
const created = await messaging.voip.createCallLink({ connection: "support" });
const preview = await messaging.voip.previewCallLink({
  connection: "support",
  token: created.data.data.token,
  video: created.data.data.video,
});
```

Keep the returned URL and token private. Preview returns the creator's public
identity, `approvalRequired` and WhatsApp's `isAdmin` report. It does not grant
API permissions or change approvals. Both methods make one request and refuse
`idempotencyKey`; do not retry an unknown creation outcome. The exported types
are `VoipCreateCallLinkRequest`, `VoipPreviewCallLinkRequest`,
`VoipCreatedCallLink`, and `VoipPreviewedCallLink`.

### Client-token action ceilings

Client tokens accept an immutable `allow` ceiling for a connection or Customer.
Every request still requires live Connection rules and current ownership. Connection
`allow` requires the action-ceilings beta. Until it is enabled, connection `allow`
is refused and omission keeps the existing token format. After enabling it,
omitting `allow` snapshots a connection's configured actions; Customer omission selects the
original Customer action set. `chats_read`, `chats_manage`, `contact_write`, and
`contact_delete` are reserved for enrolled regional beta access. These types do
not establish regional availability or enable access by themselves.

An explicit empty connection list seals zero actions. Keep it distinct from
omission when constructing the server-side mint request:

| SDK        | Omit the connection ceiling                                 | Seal zero connection actions |
| ---------- | ----------------------------------------------------------- | ---------------------------- |
| TypeScript | Omit `allow`                                                | `allow: []`                  |
| Go         | `Allow: nil`                                                | `Allow: []string{}`          |
| Python     | Omit the `allow` key                                        | `"allow": []`                |
| PHP        | Omit the `allow` key                                        | `'allow' => []`              |
| Rust       | `ClientTokenTarget::Connection { connection, allow: None }` | Set `allow: Some(vec![])`    |
| C#         | Omit `Allow` or use `null`                                  | `Allow: []`                  |

Rust uses `ConnectionClientAction` for connection ceilings and `CustomerClientAction`
for Customer ceilings. Customer lists remain non-empty. The API validates
actions, enrollment and live rules; these request types grant no authority.

### Calls

`createBrowserCalls` connects the shared `@polymorfa/sdk/calls` model to the
existing browser controller and WebRTC media. It places calls directly with a
short-lived client token, receives lifecycle events, and exposes the active
model as `controller.call`. Pass its controller to React or Web Components.

```ts
import { createBrowserCalls } from "@polymorfa/ui-kit";

const calls = createBrowserCalls({ connection: "support", getClientToken });
await calls.connect();
await calls.controller.place("+15550100");
// Release the widget and connections when leaving the application.
await calls.dispose();
```

The token needs `voip_place`, `voip_answer` and `voip_signal` actions. Your
server mints it with `POST /platform/client-tokens`; the browser uses it
directly for REST calls and for the first frame of each call socket. No
calling ticket is involved. Requests use the token's bound connection.

Incoming calls ring until a participant answers or declines them. Several
calls can ring at once, and the widget never declines one for you. Answer
takes an `exclusive` choice: `false` (the default) leaves other participants
ringing so they can join, and `true` claims the call. A call another
participant answered without a claim offers Join; a claimed call shows as
answered elsewhere. Leave closes only this browser's connection; hang-up ends
the call for everyone. A call you placed offers only hang-up until it
connects, and a microphone failure while it rings ends it. Each remote participant's video arrives as its own
stream in `controller.remoteVideos`; call audio is merged. Signaling, media
negotiation and socket transports are internal to the SDK; the packages export
only these calling operations.

Each call reports its `capabilities` (`video`, `invite`, `mute`), and every
component gates its controls on them. A placed call starts with video and
invitations allowed and takes the platform's report when the callee answers.
The
controller also owns capture/playback device choice (`setPreferredDevices`,
`switchDevice`, `refreshDevices`) so a microphone or camera swap mid-call is a
track replacement, not a renegotiation. The shared call model supports
participant invitations. Browser WebRTC calls receive live participant joins,
state changes, and departures through the lifecycle stream.

The browser and Calls clients send call diagnostics for their own media
connections (quality figures and error codes, no personal data) so the Console
can show why a call sounded bad or failed. Pass `diagnostics: false` to turn
this off; `MessagingClient.voip.report()` sends your own.

`@polymorfa/ui-kit/react` ships the complete call UI: `CallSurface` (incoming card,
stage, control dock, and a pop-out window), plus `IncomingCallCard`,
`CallStage`, `CallControls`, `ParticipantVideoGrid`, `ParticipantList`, and
`DialPad` for composition. The design mirrors
the official WhatsApp desktop call windows in a monochrome Material-3 voice;
colors derive from the shared appearance variables.

### Local event store

`@polymorfa/ui-kit/store` keeps an opt-in IndexedDB copy of webhook-shaped events for
applications that store messages themselves. Your backend receives webhooks
and streams them to the browser; the store files messages, conversations,
contacts, presence, calls, labels, connections, templates, and other events into
separate stores and feeds `ConversationController` through
`createStoreConversationSource()`. Message content is written to the device;
see the [store guide](packages/ui-kit/docs/store.md#privacy) for encryption,
redaction, and retention.

## Next.js and dev mode

`@polymorfa/nextjs` builds Web `Request`/`Response` handlers, so it has no Next.js
runtime dependency. Applications provide their own authorization and minting
logic; webhook helpers read raw bytes once and delegate verification to
`webhooks.verify` from the server SDK.

Template routes use the same application-owned authorization boundary. Project
scope and Cloud API connection selection are resolver callbacks that run only on
the server; browser-provided replacements are ignored.

`@polymorfa/ui-kit/devtools` provides an explicit development overlay for appearance,
RTL, motion, viewport and network testing plus redacted request diagnostics. It
only enables when trusted build and token environments match and are both
non-production. Query-string flags cannot enable it, and the `production`
subpath exports an inert mount function.

## Coverage status

`contracts/coverage.json` records every Messaging and Platform operation in its
pinned contracts. Covered mappings include methods in the server, browser, and
Calls packages. A mapping records an HTTP operation, not package publication or
live-call readiness. The durable management resources and QuickLink settings
map to typed `Client` resources; dashboard, staff, and CLI-listener routes keep
explicit credential-boundary exclusions.

`npm run check:coverage` requires every contract operation to have a ledger
row. It permits explicit missing and excluded entries; passing that check does
not establish API parity. Raw requests never count as typed coverage. See the
[contract notes](contracts/README.md) for source hashes and reconciliation
rules.

## Development

The repository is an npm workspace: `packages/typescript` is `@polymorfa/sdk`,
and `packages/calls` is a private workspace compiled into
`@polymorfa/sdk/calls`.

```bash
npm install
npm test
npm run lint
npm run format:check
npm run typecheck
npm run build
npm run build:workspaces
npm run check:coverage
npm run check:names
```

Package publication, tags, and GitHub releases require a separate explicit
release instruction.

## Contract update notes

The typed webhook catalog includes `connection.restriction_updated` with
`type`, `active`, `enforcementType`, `expiresAt`, and `observedAt`.
`connection.logged_out` requires a numeric `code` and a `reason` of `banned`,
`device_removed`, or `unknown`. Test event requests support the restriction
fixture with `restrictionActive` and the call-end reason `call_restricted`.

`Client.callRetention` covers the team call-retention settings. `Client.calls`
covers the three public call analytics and export operations. `Client.voice`
covers the Voice audio and credential operations. `Client.callPolicy` and
`Client.callOptOuts` cover consent controls. The contract snapshot is pinned
to API source commit `2dd0c1563b1fc4e6525f708afc12e0685110cfe0`, now
merged into API `dev` by PR #260.

## Native message provider references

Message receipts and webhook message references expose `whatsapp_ids`, with
`linked_devices`, `official_api`, or both observed provider references. Unknown
keys are omitted. A temporary optional `whatsapp_id` alias remains for older consumers. Use the separate Polymorfa `id`
for replies and actions. The server SDK exports `WhatsAppMessageIds`; the browser
SDK exports `BrowserWhatsAppMessageIds`. See the pinned component revision in
[contract notes](contracts/README.md#message-provider-references).

## Hybrid Link contract additions

The development SDK types include Hybrid Link controls. Their presence does not
enable the private preview: the API checks live team/project enrollment, Connection
entitlement, and operational availability. Browser client tokens cannot use the
Hybrid control or message-operation methods, and Hybrid sends through browser
client tokens are unavailable in this preview.

Use `quickLinks.availability({projectId, connection})` before offering an added
method. Initial setup uses `quickLinks.create({connectionGoal: "hybrid"})`;
adding a method uses `purpose: "add_method"`, the existing `connection`, and
`addMethod: "linked_devices" | "official_api"`. The Connection and Customer stay
the same. `configuration.connectionPreference: "both"` still chooses one transport.
QuickLink status includes `hybridPhase` for Cloud setup, Linked pairing, repair,
and readiness.

Native send/reaction requests and edits accept `transport: "auto" |
"linked_devices" | "official_api"`. `chats.deleteMessage` accepts the choice in
its options. Explicit choices never fall back. Raw Graph-compatible requests can
use `graphTransportHeaders(transport)`; Other Graph operations remain outside handwritten method
coverage. Routing details appear in response `metadata.transport`,
`metadata.routingReason`, and `metadata.operationId` when supplied by the API.

An accepted uncertain send raises `send_outcome_unknown` with its operation ID.
The SDK stops automatic retries when a response carries an accepted operation ID,
even if its body cannot be read. In that case the thrown error carries the ID in
`error.metadata.operationId`.
Read `messages.operationStatus(connection, operationId)` with the original issuing
server principal. `pending` and `unknown` do not permit another send or a
transport switch. A terminal `rejected` result carries
`rejectionCode: "hybrid_authority_unavailable"` and proves that this operation
ended before the provider effect. Fix the cause before starting a new operation.

`hybridLink.getPolicy(scope)` and `setPolicy(scope, body)` preserve team, project,
or Connection authority. Writes require the exact `expectedRevision`, `prefer`, and
`allowedTransports`; narrower policies cannot widen ancestor restrictions.
`hybridLink.state(connection)` reads connection status. `setPaused(connection,
{expectedRevision, paused})` changes routing at the exact current revision.

## License

MIT

Treat every Polymorfa credential as an opaque string. Never parse it or assume a fixed length. Credential storage must support at least 512 characters, preferably unrestricted text. Client-token length varies with its bindings and Customer scope.

Event-stream items expose a decoded Connection view. A retained native body's
old account selector becomes `connection` in that view. The event's encoded
payload keeps the original bytes. Mixed selector generations are refused;
active webhook verification and parsing keep the current envelope contract.

## Business account-mode supplement

All six SDKs expose the Test Connection account-mode operation, the corresponding
QuickLink testing fields and optional business contact encryption values. See
the package READMEs for the native calls. The separately produced
`contracts/business-account-modes.json` binds API source
`15db8b1c9d88e2ceccb58c851e731feabb659a39`; it does not replace the API baseline
or other supplements. `contracts/native-business-account-modes.json` attributes
the native fixtures. Check receipts and package consumers remain separate gates.
This source is not a package release or proof that the API is deployed.

The existing documentation snippet catalog must be rebound to the actual combined
SDK source after these public changes. It retains its baseline recipes. The new
account-mode operation has no catalog recipe until the consuming API reference
can bind this separate supplement; it keeps the documented cURL fallback.

## Regional SIP endpoint supplement

All six SDKs return one SIP address per Connection region from the SIP endpoint
method: `eu` for Connections in the EU region and `br` for Connections in the
Brazil region. Each entry keeps the existing hosted or `sip_not_hosted` shape.
This replaces the single endpoint result and has no compatibility alias. See the
package READMEs for the native calls. `contracts/sip-regional-endpoints.json`
binds API source `14425b5e17027ded6ab17fb49d65ffb6c6477cea`
(polymorfa/polymorfa#1226); it does not replace the API baseline or other
supplements. `contracts/native-sip-regional-endpoints.json` attributes the
native fixtures. The release gate holds nightly and stable publication until
the baseline is reconciled with an accepted API source. This source is not a
package release or proof that the API is deployed. The operation has no
documentation snippet recipe and keeps the cURL fallback.
