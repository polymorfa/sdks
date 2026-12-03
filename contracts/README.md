# Contract coverage

## Ban Credit claim waivers

`ban-credit-waivers.json` pins the `BanSafeClaim` and `BanSafeClaimPayload`
verdict enums and the `linkedDeviceInteractive` claim evidence field to API contract revision `f180dc1ee2bd45dbecf01702f73bdd75c664634b`
(polymorfa/polymorfa#845, merged; that revision merged to API `dev` as
`a3db53e74c` with byte-identical specifications). It is held with `published: false`.
`ban-credit-waivers-contract.test.ts` checks the TypeScript types against it;
each native package has a decoding test. No operation is added. The full
snapshots here already contain the verdict, so this supplement stays as the
explicit pin that the decoding tests read.

## Number-scoped Test phone and events

The full Messaging snapshot at API `f180dc1ee2bd45dbecf01702f73bdd75c664634b`
contains the six Number-scoped Test operations (`getTestingPhone`,
`sendTestingPhoneMessage`, `unlinkTestingPhoneDevice`, `triggerTestEvent`,
`listTestEventFixtures` and `createTestingHistoryFixture`), so the ledger
covers them from the global baseline with no per-operation source override.
`testing-phone.json` and `testing-events.json` are focused extracts of those
operations and their schemas from the same snapshot. This is a breaking SDK
change: the earlier project-scoped `/messaging/testing/...` methods are gone.

## Idempotency response replay

`idempotency-replay.json` is produced by
`scripts/sync-idempotency-replay-contract.mjs` from committed generated API
documents. It records the exact backend source, both complete input hashes,
the idempotency error enums and 28 unchanged one-hour header parameters.
It also explicitly pins conversion deduplication: different details for an
existing `eventId` return `422 idempotency_conflict` in this source contract.
The older baseline remains unchanged, and the transport still maps a received
409 to `PolymorfaConflictError` and a received 422 to `PolymorfaValidationError`.
The global baseline snapshots remain unchanged. The error catalog recognizes
both the new replay-unavailable code and legacy completed responses.

The supplement is source-only and has `published: false`. It does not establish
deployed access or a sensitive-content retention exception. Opaque message and
campaign responses are not retained by default. Missing replay data preserves
the execution fence; clients must reconcile an uncertain outcome before deciding
whether another write is safe. SDK package publication requires matching API
acceptance through the existing release process.

## Campaign and custody additions

`campaign-custody-20261014.json` pins thirty machine-accessible operations and
their referenced components to API source
`f97ad78b172e80788c33bdc0fcf28f75db9283ec`. TypeScript's new typed helpers select
`2026-10-14` when request options omit a version. The global API default and
579-operation baseline snapshots remain unchanged.

The supplement is held with `published: false`, and the release gate checks
both source audiences. The five native ports, remaining 625-operation contract
reconciliation, accepted staging/production API evidence, and publication are
separate unfinished gates. `campaign-20261014-contract.test.ts` checks all thirty
wire operations; it does not establish provider delivery or deployed access.

## Interactive message candidate

`interactive-messages.json` pins button, carousel and list branches to draft API PR #562.
Linked Devices accepts ten total controls and at most three CTAs. Replies can mix with URL/call; copy/catalog cannot mix with replies. Carousels contain 2–10 image/video cards with homogeneous controls within each card. Media headers and carousel payloads remain one send.
Native list bounds follow the thirty-row contract; Official lists retain ten rows.
Official API replies retain the three-button limit. SDK arrays preserve all
parameters. Replace the draft pin with the accepted API revision and verify
matching staging before package publication.

`native-interactive-messages.json` attributes the pinned media-header and carousel
fields to public source and native wire fixtures in all six languages. It also
records the existing composed-campaign stable Reply ID fixtures without adding
an accepted campaign contract. Each language registers this inventory in its
coverage ledger. Both shared coverage commands check the pin, snapshot bytes,
public mappings and evidence; removed registrations or stale attribution fail.
The accepted API/SDK baseline stays unchanged. These checks establish source
attribution. Native execution, physical package checks and matching API acceptance
remain separate requirements.

## Request log supplement

`request-logs.json` pins `GET /platform/projects/{projectId}/request-logs` and
its `RequestLog` and `RequestLogPageMetadata` schemas to API merge commit
`f97fb511cf3cd7bf14fbccf21a679c0f7a6ebbf3` (polymorfa/polymorfa#549).
`Client.requestLogs` is checked against it in `request-logs-contract.test.ts`.
The release gate requires this pin to match the global source before
publication, so the method publishes only with a reconciled, accepted contract.

## Webhook phone offline start day

`webhook-phone-offline.json` pins `phoneOfflineStartDay` on the nine Platform
and Messaging webhook schemas that carry it to API source commit
`4380e1113f4b6e5830852f35b13e0ee15b6e340b`, the merge of polymorfa/polymorfa#631
into dev. `webhook-phone-offline-contract.test.ts` checks the SDK types and
`PHONE_OFFLINE_START_DAY` against it. Refresh the global snapshots in a later
snapshot update.

## Message provider references

Native message receipts, webhook references, acknowledgements, history, and
channel messages expose `whatsapp_ids`, with `linked_devices`, `official_api`,
or both observed provider references. A temporary optional `whatsapp_id`
output alias remains for older consumers. The Polymorfa `id` remains the
action and reply identifier. The server and browser SDK types reflect both
fields; the alias does not select a transport.

Hybrid Link adds six covered server methods: `quickLinks.availability`,
`messages.operationStatus`, and `hybridLink.getPolicy`, `setPolicy`, `state`,
and `setPaused`. Native send, reaction, edit, and delete requests accept an
explicit transport. Graph-compatible calls remain outside typed API coverage;
`graphTransportHeaders` supplies their routing header. The API enforces
preview enrollment and live Number authority independently of these SDK types.

## Test-event supplement

The integrated snapshot uses Hybrid Link API source commit
`2dd0c1563b1fc4e6525f708afc12e0685110cfe0`, now merged into API `dev`
by PR #260. It includes the merged
campaign, usage, voice, and HMS history API contracts. SDK package publication
remains separate.
`Client.callPolicy` and `Client.callOptOuts` cover six team-policy operations;
`MessagingClient.voip.retrieveCallPermission` and `.check` cover two Messaging
operations. The six Console counterparts are excluded. Message content and
`call.permission_changed` are typed in server and browser packages where
applicable.

`testing-events.json` records the four test-event schemas from the same API
source commit as the full snapshots, including the source path and file hash.
The TypeScript test-event catalog and override types use that revision.
`testing-events.json` records the four test-event schemas from API source commit
`6839976e7ad54e044c4d789fd296edc44772a907`, including the source path and file
hash. The TypeScript test-event catalog and override types use that revision.
Local schema references are rebased to this supplement's `schemas` root.
The fixture contract test compares the exported catalog against this snapshot.
It includes `session.restriction_updated`, its boolean `restrictionActive`
override, and `call_restricted` in `callEndReason`. The retired BanSafe test
fixtures are absent. CLI consumers require a
published SDK package before updating their pinned dependency.

## Testing phone supplement

`testing-phone.json` records the three Test number phone operations
(`getTestingPhone`, `sendTestingPhoneMessage`, `unlinkTestingPhoneDevice`) and
their schemas from API commit `f180dc1ee2bd45dbecf01702f73bdd75c664634b`, with
the source path and file hash. `MessagingClient.testing.getPhone`,
`sendPhoneMessage` and `unlinkPhoneDevice` use this revision; a contract test
compares their paths and fields. The full snapshots are not repinned here.

## Full snapshots

## Contract revision f180dc1ee2

The snapshots are byte-identical copies of `apps/api/docs/openapi.json`
(sha256 `0c66f1ee…b071`) and `apps/api/docs/openapi.management.json`
(sha256 `bee9be6c…c485`) at `polymorfa/polymorfa` commit
`f180dc1ee2bd45dbecf01702f73bdd75c664634b`, the pushed head of #887. #887
merged into `polymorfa/polymorfa` `dev` as
`a3db53e74c6e24507ca01e2ff6ecba19358422c7`, whose two API specifications are
byte-identical to these snapshots (same hashes). `source.json` and the ledger
keep `f180dc1ee2` as the pinned contract revision. It
contains the team rename and later API dev changes. The ledger holds 671
operations. All 579 earlier rows were re-fingerprinted. 285 changed only by
documented response headers; the shared `PublicError` enum grew for every
operation. An operation whose request gained a field or enum value that a
language does not type is `partial` for that language, with the field names in
the reason. A covered row whose response gained fields that a language does not
type lists them under `untypedResponseFields`; the call itself is unaffected.
Both come from a name search of each package's source, not a field-level proof.
The 98 operations added or moved since 171a9683 are `covered` where the
campaign-supplement and official-round-2 inventories attribute native methods,
`excluded` for credential-free pages and dashboard-identity routes, and
`missing` otherwise, including operations whose typed methods exist only in
separately pinned TypeScript supplements. `retiredOperations` lists the six
operations whose paths left the specification; their SDK methods still exist.
The `selfhost` and `platform-native` specifications are not SDK inputs.

The current snapshots are byte-identical copies of the Messaging and Platform
contracts at API dev merge commit `171a9683ff45d11a4b5d3917dc428ad2722b0d99`.
The full revision contains the inherited Logs and Usage contracts and all four
public Analytics reads. Each language ledger contains 579 operations: 442
covered and 137 excluded, with no missing, partial or changed fingerprints
against these pinned snapshots. The three campaign update/reschedule methods
are verified in the TypeScript, Python and Rust wire suites; their old PR-owner
exclusions are removed. This baseline does not establish parity with newer API
contracts or package publication. Six reviewed
Console changes cover analytics projections, consent preferences, operational
error vitals and shared drains. They require dashboard identity and remain
excluded from server SDK authority.

The seven financial operations cover limits, priorities, complete ordering and
one-resource combined read/save. Project priority takes precedence. Numbers
inherit customer priority; a higher number priority overrides it within the
project. Customer limits include all assigned numbers. Initial real QuickLink
creation accepts optional billing controls before admission. These methods
operate actual monthly credit-debit limits; the separate nested included-usage
quota prototype remains outside those methods. Reads require `billing:read`;
writes require `billing:manage`, live team authority and Pay-As-You-Go.
SDK publication and API deployment remain separate gates.

The preceding repin at `b8fa167e47c901131d3bd9865e6479b153ad5157`
added only the private Console `listConsoleNumberOptions` operation,
a bounded searchable number-label read with keyset pagination. Its dashboard
identity requirement excludes it from server SDK methods. All 568 preceding
operation fingerprints and the public API contract remain unchanged. The ledger
then contained 569 operations: 429 covered and 140 excluded.
The preceding private `usageInsight` contract at
`49b529fd74f42fdd6bb30671ebd4b0ec8e9558f3`
added exact team/project/number scope metadata and immutable-number filtering.
The selected number's current UTC monthly completed outgoing calls and included
allowance remain separate from the chart period. Unknown tiers have no allowance
read; known unlimited tiers are explicit. Request logs and serverless receipts
have no number attribution, so their number measurements are unavailable.
No per-number allowance is pooled into a project/team quota; credit caps still use
their separate financial read. The preceding private read at
`9aa751ef923990c4b9ff6df56f64e35c7ae78027` distinguished catalog pricing from
measured quantities and actual charged credits across 18 aggregate categories.
Completed outbound calls match the monthly gate; serverless counts surviving
admitted project receipts, without number attribution or durable billing authority.
Complete WhatsApp media/HMS GB-month usage remains unavailable. The total
production-number metric does not treat the legacy session limit as a cap.
The preceding source,
`61d0a0e6e2c7b0eca1971657afc80926b4d4142b`, added registered consumption meters.
The earlier source, `ba09326dd3c6688f05320c1f7685aeb0290a0ed2`,
added project-filtered priority reads and mixed customer/number ordering; those
public operations retain their typed SDK methods and unchanged fingerprints.
Usage insights require dashboard identity; no server SDK method grants access
to that Console route. The three Console-only setup operations also remain
excluded from SDK authority.
Reads require team keys with `billing:read`; writes require
`billing:manage`, live team authority and Pay-As-You-Go. Existing credential masks
do not gain these permissions. Paid service continues through its window when a
limit is reached. The older Graph and test-event supplements keep their independent
pins; these financial operations do not change them. API deployment, SDK and CLI
publication remain separate gates.

The preceding snapshots were described as follows.

The two public Flow draft reads in the pinned Platform snapshot are covered by
`Client.project(projectId).flows.list` and `.retrieve`. The API declares both
public, project-bound, and `sessions:read`.

The six dynamic Flow endpoint and managed Flow key operations (API PRs #428 and
#434) are covered by `Client.project(projectId).flows.endpoint`, `setEndpoint`,
`deleteEndpoint`, `endpointReceipts`, `encryptionKey` and
`rotateEncryptionKey`. The API withholds them from its public spec while the
Cloud onboarding beta has no audience.

The snapshots are byte-identical copies of the Messaging and Platform OpenAPI
files at `polymorfa/polymorfa` commit
`5c8014d7d58b4d3e483d9d124ee9d88bd85820f9`, the merge of PR #388 into API
`dev`. `testing-events.json` uses the same commit; its four schemas are
unchanged. The response to feature evaluation includes a nullable
`experimentRevision`; both evaluation routes remain excluded from SDK methods
because they require a host runtime or live dashboard identity. The Platform
referral route was removed on API `dev` before this merge, so the snapshot has
no `/platform/referral` operation; referrals stay Console-only. `source.json`
records the exact source paths and SHA-256 hashes. SDK package publication
remains separate.

Moving from PR source commit `2f24c1d62` to the merge commit adds 17
operations and changes 236 fingerprints; no operation was removed. The
fingerprint changes were reviewed:

- 211 operations only add documented `X-RateLimit-Limit`,
  `X-RateLimit-Remaining` and `X-RateLimit-Reset` response headers. Most of
  the other changed operations add the same headers.
- Campaigns add `sendWindow` on both surfaces. `Campaign.sendWindow` is
  `CampaignSendWindow | null`; Messaging create and update, and Platform create
  and update, accept `CampaignSendWindowRequest` (update and Platform create
  accept null to remove it). Platform list, get, create and update now declare
  `PlatformCampaign`, an open object with the Messaging campaign fields, so
  those methods return it instead of `PlatformPayload`. The Platform update
  body names `name`, `senderConfig`, `scheduledAt` and `sendWindow` and stays
  open.
- QuickLink create, get and status add the `reauthorization` purpose to
  `QuickLinkPurpose`. The public QuickLink token routes stay excluded.
- Hosted-history message reads add `mediaRetrieval` (`HistoryMediaRetrieval`).
- `VoipParticipant` adds optional `handRaised`.
- `POST /messaging/voip/calls` now accepts exactly one of `to`,
  `participants` or `groupId`. `MessagingClient.voip.place` types only `to`
  here, so the row is partial; group placement is implemented on SDK `dev`.
- The two account feature routes add a body `projectId`; they stay excluded.

The 17 added operations are recorded as follows. Two Console account-health
routes (`/api/account/cloud-health` and its export) are excluded because they
require dashboard identity. Six Calls operations (call links, link preview,
raised hand, ring participant, call reaction and `GET /platform/calls/{callId}`)
have typed methods on SDK `dev` and are missing on this branch until `dev`
merges. Nine Official API operations are missing: four Cloud template routes
(proposed in SDK PR #308), stored message media download (proposed in SDK PR
#316), the customer service window, credential health, credential
reauthorization and the Meta pricing summary.

Webhook payload types follow the same commit: `message.received` adds
`replyChoice` and `parentMessageId` and three linked-device message types,
`message.ack` adds optional `pricing` (`MetaPricingReport`), and call
participants add optional `handRaised`.

`MessagingClient.campaigns.update` covers the new draft update route, while
`MessagingClient.campaigns.reschedule` and `Client.campaigns.reschedule` cover
moving a launched campaign that is waiting to start. The Messaging update is
sent once after an uncertain response because its route has no replay key;
reschedule uses the API's idempotency key. The Platform reschedule request names
`projectId` for a team key. The other refreshed operation
fingerprints were checked against their existing method paths and types.
files at API `dev` merge commit `e818ba62830d3727a7822379bb46c1fece90ef1b`
(API PR #433, which corrects the payment order amount and status schemas from
PR #429, on top of PR #431). PR #433 changes only the `sendMessage`
fingerprint: `tax`, `shipping` and `discount` become single closed objects
and `OrderStatusContent` requires `order` or `payment`. Moving from
`ee217bf7bf6320e20bce341335589f17357e374c` adds no operation. It changes 251
operation fingerprints, all reviewed: every Messaging and Platform error code
enum gains `order_status_transition_invalid` and `order_cancellation_failed`,
`MessageContent` gains `orderDetails` and `orderStatus`, and the webhooks gain
`order.payment_updated`. Earlier releases pinned `29abb7b66a8e225af4df5cf354e9836ccb2ce04c`
(API PR #362). This single revision contains every merged Official API
contract the SDK consumes: Number-scoped Cloud templates and template editing,
customer service windows, Meta pricing counts, Cloud credential health and
reauthorization, QuickLink sync receipts, typing with an inbound message ID,
the Meta lifecycle webhook payloads, and the Flow provider lifecycle. It also
contains the merged campaign send windows and rate-limit headers.

- Brazil payment orders (beta): `messages.send` accepts `orderDetails`
  (`OrderDetailsMessageContent`, Pix dynamic code, payment link and boleto) and
  `orderStatus` (`OrderStatusMessageContent`) content. `order.payment_updated`
  is typed as `OrderPaymentUpdatedPayload`. The API enforces beta enrollment,
  Official API routing and the order checks; Polymorfa relays orders and payment
  reports and does not process funds.
- `MessagingClient.officialGroups` (beta) covers the twelve Official group
  operations: list, create, retrieve, update, delete, getInviteLink,
  resetInviteLink, removeParticipants, listJoinRequests, approveJoinRequests,
  rejectJoinRequests and pin. Changes make one network attempt even with a
  retry override and pass `Idempotency-Key` through. `Client.campaigns`
  `recordConversion` and `conversions` cover the two conversion operations.
- `MessagingClient.cloudTemplates` covers list, retrieve, create, edit and
  delete. Create, edit and delete make one network attempt even when a caller
  supplies an idempotency key or retry override. Create and delete accept the
  API's `Idempotency-Key`, so a manual retry with the same key returns
  `409 idempotency_completed` rather than writing again.
- `MessagingClient.chats.getServiceWindow`, `MessagingClient.sessions.getMetaPricing`,
  `getCloudCredentialHealth` and `reauthorizeCloudCredentials` cover the four
  new Number reads and the reauthorization link. Reauthorization makes one attempt.
- `Client.project(projectId).flows` covers create, update, delete, upload,
  publish, deprecate, discard, sync and receipts. The API now accepts server
  API keys for these routes, so the earlier dashboard-only exclusions are
  replaced. Provider writes make one attempt; `sync` reconciles an uncertain
  operation without repeating it.
- The two Console-only account health reads are excluded.
- Campaign records type the stored `sendWindow`; create and update requests on
  both surfaces accept it.

250 fingerprints changed. Each was reviewed: 202 changed only by the new
`cloud_template_authority_restricted` public error code and the documented
`X-RateLimit-*` response headers. The rest add campaign `sendWindow`, the
QuickLink `sync` status and `reauthorization` purpose, the typing `id`, the
template `Idempotency-Key` header, typed Flow `metaLinks`, the feature
decision `experimentRevision`, and closed Platform campaign shapes. SDK types
follow each change on covered operations; feature evaluation stays excluded. `cloud-api-supplements.json` pins the Graph-compatible
catalog and Flow encryption routes to the same commit.

API PR #377, merged in this snapshot, rejects invalid project-template
drafts with 400 before submission. The typed `MessagingClient.templates.submit`
method makes one network attempt, including when callers supply an idempotency
key or retry override; the route declares no replay contract.

API PR #380, merged at the pinned commit, adds the read-only linked-catalog
product page. `MessagingClient.cloudCatalogs.listProducts` follows its WABA and
catalog path, `sessions:read` credential boundary, projected product fields,
and opaque cursor response. It does not establish live catalog access.

API PRs #333 and #385, merged at the pinned commit, add the Official API
message-media retrieval status and the stored-copy download route.
`MessagingClient.chats.downloadMessageMedia` and `downloadMessageMediaStream`
cover the route; `HistoryMessage.mediaRetrieval` types the status. This does
not establish deployed HMS beta access or SDK package publication.

The merged Campaigns failed-state follow-up updates the `campaign.failed`
reason example and the public archive/delete `409` descriptions. It changes no
operation fingerprint or SDK method mapping.

The API merge also incorporates two unrelated routes from API PRs #333 and
#332. Hosted-history media download is covered by `MessagingClient.chats`; Messaging
campaign update is assigned to SDK PR #307. Both are intentional exclusions in
this Calls ledger. Existing hosted-history message reads now type the optional
`mediaRetrieval` status and remain covered.

The Platform event-list contract adds `afterOffset` and indexed page metadata
for both team and project routes. `Client.events.list` and project-view
`events.list` expose `FollowableIndexedEventPage` in that mode; `nextPage()` follows
`nextOffset` rather than combining an offset with a cursor.
Both views also expose `events.listIndexed` with explicit `page.nextOffset` and
`page.highWatermark` metadata for callers that manage their own polling loop.

The preceding refresh added 17 operation rows and removes eight. Eight removed Console
operation routes moved to `/platform/operations` and
`/platform/projects/{projectId}/operations`; the existing `Client.operations`
and project-view `operations` resources cover list, get, transitions and cancel.
Three new Console retention and SIP discovery operations stay excluded.
`Client.callRetention` covers `GET` and `PUT /platform/call-retention`, merged
from SDK `dev`. The three public Calls analytics operations are covered by
`Client.calls.list`, `Client.calls.export`, and `Client.calls.stats`.
`Client.calls.exportAll` walks export pages. The 13 public Voice operations are
covered by `Client.voice.audio` and `Client.voice.providerCredentials`; their
13 Console counterparts are excluded. The full 536-operation snapshot includes
all 15 Functions routes already merged to API `dev`.

HMS history adds four server-only Messaging reads under
`MessagingClient.chats`: `list`, `retrieve`, `listMessages`, and
`retrieveMessage`. All four are covered; they require a team key or
project token, their respective `chats:read` or `messages:read` scope, HMS on
the Number, and `messaging.history` beta enrollment. Client tokens are refused
locally. Pagination retains both cursors and the data-region response header.
The only pre-existing schema change is `hms_not_enabled` in the shared public
error enum, which changes 166 Messaging and 46 Platform fingerprints. Those
fingerprints were reconciled against the source specs; no pre-existing route or
response shape changed.

SDK `dev` through `8392f66` adds `Client.sipTrunks.endpoint()` for
`GET /platform/sip/endpoint`. Its `SipEndpoint` result is a discriminated union:
`hosted` carries the host, transports and RTP range; `sip_not_hosted` carries
null host/RTP and no transports. Those existing types and request tests match
this exact snapshot, so the operation is covered. The merge also retains the
release script's compiled-version stamping and the single BanSafe payload block.

The preceding 192 refreshed fingerprints were reviewed. Most reflect `number_restricted`
in the shared public error enum. Testing fixtures add
`session.restriction_updated`, `restrictionActive`, and the `call_restricted`
call-end reason. SIP transport schema wrappers preserve their existing type.
QuickLink settings declare an add-on-required `402`, handled by the existing
payment-required error class. The webhook catalog also adds the restriction
payload, requires `code` on `session.logged_out`, narrows its reason enum, and
narrows the previous BanSafe health band; SDK types follow those schemas.

An earlier schema refresh changes only `POST /platform/campaigns`: its required
body is now `CreatePlatformCampaignRequest`, with required `name`, named optional
fields, and no additional top-level properties. The SDK requires `projectId`
because its Platform campaign resource belongs to team clients. The
six opaque JSON fields remain `unknown`, while `senderConfig` remains an open
object. No routes were added or removed by this schema refresh.

This revision also covers `GET /platform/usage`, `/platform/usage/records`,
and `/platform/gates` through `Client.usage.summary`, `listRecords`, and
`listGates`. `iterateRecords` follows record-page cursors. Usage is measured
but not charged; gate state requires a team key.

The Campaigns P0 revision added these operations. Audiences gain member
management (`POST`/`GET /platform/audiences/{listId}/members` and
`DELETE .../{phone}`), campaigns gain recipient append and listing on both
surfaces, and the team gains STOP/START keyword settings
(`GET`/`PUT /platform/optouts/settings`). All eight are covered by
`Client.audiences`, `Client.campaigns`, `Client.optOuts` and
`MessagingClient.campaigns`.

Two campaign contracts changed in a way callers can observe.
`GET /platform/campaigns/{campaignId}/recipients` answers with `{ data, page }`
and a `status` filter instead of a bare array, and each recipient carries
`sentAt`, `deliveredAt`, `readAt`, `failedAt` and `respondedAt`;
`Client.campaigns.recipients` was updated to match. Campaign stop answers with
`CampaignStopOperation`, whose `operationId` is null when the campaign had no
active delivery run and was cancelled immediately;
`MessagingClient.campaigns.stop` no longer shares `CampaignOperationResponse`.
Campaign create on both surfaces accepts inline `recipients`.

This revision also declares `projectId` as a query parameter on the
single-campaign Platform operations: `GET`, `PATCH` and `DELETE`
`/platform/campaigns/{campaignId}`, plus `/analytics`, `/events` and
`/recipients`. It is deliberately `required: false`: a team API key is not
bound to one project and must name the owning project, while a project token is
bound to its own project and must omit it at the API. The SDK exposes
`Client.campaigns` only on team clients, so its types require
`projectId`; project views and project-token clients do not expose that resource.
`Client.campaigns.retrieve`,
`update`, `delete`, `analytics` and `events` take a `PlatformCampaignParams`
argument for it, and `recipients` carries it in its existing params.

`PATCH /platform/campaigns/{campaignId}` accepts `recipientListId`, a string or
null, which points an unlaunched draft at another audience or detaches it. The
API refuses the change once the campaign has launched or its audience has been
copied into recipients. The contract still declares this request body as an
open object, so the SDK does not close it: `UpdatePlatformCampaignRequest`
names `recipientListId` and keeps an index signature for every other field.
The operation declares `409` for the refusal after launch, which the transport
already maps to `PolymorfaConflictError`; no SDK change was needed for it.

The webhook catalog adds `contact.opted_out` and `contact.opted_in` with the
exported `ContactOptPayload`. That earlier revision registered
`bansafe.health_changed` and `bansafe.risk_changed`; the current API source has
retired both events and `bansafe.enforcement`.

| Status                                                                           | Operations |
| -------------------------------------------------------------------------------- | ---------: |
| Covered                                                                          |        381 |
| Missing                                                                          |         15 |
| Excluded                                                                         |        132 |
| Partial                                                                          |          1 |
| Changed fingerprint                                                              |          0 |
| Total                                                                            |        529 |
| The webhook catalog includes `contact.opted_out` and `contact.opted_in` with the |
| exported `ContactOptPayload`. The unproduced `bansafe.health_changed`,           |
| `bansafe.risk_changed`, and `bansafe.enforcement` names are retired. Historical  |
| signed events with these names still decode as unknown events.                   |

The base contract snapshot below excludes the four WhatsApp business analytics
reads described at the end of this document.

| Status              | Operations |
| ------------------- | ---------: |
| Covered             |        422 |
| Missing             |          0 |
| Excluded            |        136 |
| Partial             |          0 |
| Changed fingerprint |          0 |
| Total               |        558 |

This revision adds test event triggering
(`POST /messaging/testing/{projectId}/events`) and fixture listing
(`GET /messaging/testing/{projectId}/events/fixtures`), covered by
`MessagingClient.testing.triggerEvent` (with the optional `Idempotency-Key`
header through `options.idempotencyKey`) and
`MessagingClient.testing.listEventFixtures`.

An earlier revision added app-reported call diagnostics
(`POST /messaging/voip/calls/{id}/reports`, covered by
`MessagingClient.voip.report`, and sent automatically by the browser and
Calls clients), replaces `includeSelfAudio` with `conferenceMode` in session
call settings, and moves Console call detail from `clientReports` to
`appReports` (excluded, Console-only). Earlier revisions added
`hostCloudApiCalls` to session call settings, a `sip`
connection transport in Console call detail, and the SIP trunk operations, covered by `Client.sipTrunks`,
and the calling switch, routing and revision fields of session call settings. The SIP error codes and
`calls_disabled` added to the shared public error enum changed the fingerprint of every
operation that references it; those operations were reviewed and only the
error enum differs. The Console SIP trunk and call operations are excluded.
`createProject` and `requestProductionEnrollment` match `CreatedProject` and
the `billingMode` field of the production enrollment result.

Coverage spans the TypeScript server SDK, browser transport, and Calls package.
It does not claim coverage in other languages, package publication, or a
successful live call.

## Reconciliation

Revision `2259a1fd` adds the project event stream. `Client.events.stream`
covers `GET /platform/projects/{projectId}/events/stream` with reconnect and
resume, and `Client.events.acknowledgeStream` covers its manual
acknowledgement route. The source pinned here corrects the
`PlatformAccessEventStreamFrame` discriminator to reference the defined,
Platform-prefixed schemas. Revision `2259a1fd` also adds
`conversationTtlSeconds` to client rules, turns `recipientMode` into an enum,
and sets a minimum of 0 on `rateLimit` and `maxDaily`; the client-rules types
follow.

Revision `51026bfe` adds the optional `Idempotency-Key` header and its `409`
outcomes to seven Messaging writes, and four `idempotency_*` public error
codes to the shared error schema. That schema change moves the fingerprint of every Messaging
operation that references it; each keeps its existing typed method.

This revision adds `request_id` (required) and `request_log_url` to every
error object, and extends the `PublicError` code enum with the WhatsApp codes
(`recipient_not_on_whatsapp`, `conversation_window_closed`,
`template_not_approved`, `media_too_large`, `whatsapp_rate_limited`,
`new_chat_limit_reached`, `whatsapp_account_restricted`) and the BanSafe codes
the API now delivers. That moved 384 fingerprints; each was reviewed, and all
but three changed only in error responses. The other three are `createProject`
and `requestProductionEnrollment` (upstream Pay-As-You-Go changes, now typed as
`CreatedProject` and `ProductionEnrollmentResult.billingMode`), and the
excluded console logs read. `PolymorfaError` exposes the new fields.

This revision replaces raw account platform codes with `phonePlatform` and
`accountType` on the session account, profile, and `session.connected`
contracts, and removes the unreturned `verifiedJids` client-rules field. The
three changed operations keep their existing typed methods.

This refresh retires direct session creation and observation-policy writes. QuickLinks supply typed configuration and test simulation. The SDK adds project history fixture upload, saved defaults, and trusted-server Meta continuation tied to an existing QuickLink.

Public Number, conversation, user and message identifiers remain supported.
Message responses expose exact provider IDs in `whatsapp_ids`; the temporary
optional `whatsapp_id` alias remains for older consumers. Channel
actions use the public message ID; call participants expose public identities;
history events carry a public message index and a separate provider archive.
The raw LID resolver is replaced by `MessagingClient.identities.resolve`.

The ledger reconciles moved Messaging and Platform paths against the exact
source revision. Component references are resolved before fingerprinting, so a
referenced request or response change cannot pass unnoticed. Removed console-only
operation polling and unsupported browser handoff methods are not SDK APIs.

BanSafe is reconciled against these same snapshots. `Client.banSafe`,
`Client.projects`, and `Client.sessions` cover the 25 Platform Health,
telemetry, findings, enforcement, incident, claim, and settings operations.
`MessagingClient.banSafe` covers the 10 Messaging Safe Mode, warm-up, Ban
Insurance evidence, and Health policy operations. Finding acknowledgement and
enforcement appeals are Console-only and stay excluded. No BanSafe gap remains.

The Platform `BanSafeNumberDetail` schema at this revision lists `sessionId`,
`session`, `phoneNumber`, `projectId`, and `enforcement` as required but omits
them from `properties` while setting `additionalProperties: false`. The API
handler returns those fields, so `BanSafeNumberDetail` keeps them. Console,
staff, browser-owned onboarding, and capability-token routes have explicit
exclusion reasons. No whole-contract parity or package release is claimed.

`MessagingClient.voip` covers the Calls place, accept, reject, leave
(`voipLeaveCall`), end, and add-participant operations and the session call
settings (`getCallSettings`, `updateCallSettings`). Request tests invoke these
methods and check the HTTP method, encoded path, body, authentication, and
response handling. Calls contract revision 1 removed the mode, socket-ticket,
agent-token, and browser-token routes. It also added three call-state codes
to the shared `PublicError` enum, which changes the fingerprint of every
Messaging operation that returns it. The Console-only
`/console/call-settings/{sessionId}` routes are excluded.

The unified `Client` owns team control-plane resources and creates
immutable project views with `client.project(projectId)`. QuickLink management
uses `Client.quickLinkSettings`; obsolete `/v1/widget` mappings are gone.
Credential-free service probes use `SystemClient`, project-token Bridge route
discovery uses `BridgeClient`, and the CLI listener protocol stays CLI-only; the public event stream is a separate SDK method.

## Updating the ledger

1. Select one exact source commit on the matching branch. Record whether it is
   merged or a coordinated PR dependency. Copy both
   authoritative OpenAPI files without editing or formatting them.
2. Run `scripts/check-coverage.mjs` against the new files and the existing
   ledger without `--strict` to inspect gaps and removed operations. Determine
   absent rows by their family, HTTP method, and path; an old reason string is
   not evidence that a row is absent.
3. Inspect the real SDK transport before assigning coverage. A renamed API
   route does not inherit coverage from a method that still calls its old
   path. Keep unimplemented methods missing and explain credential-based
   exclusions. Raw requests do not count as typed methods.
4. Update the ledger, source revision, hashes, and mapping tests together.
   Remove obsolete rows after reviewing their replacements.
5. Run the full SDK CI checks. The repository coverage tests require the
   reviewed counts, zero changed fingerprints, valid public method mappings,
   and source snapshot integrity.

`npm run check:coverage` uses the checked-in snapshots. The checker always
validates interactive supplement registration when reading the repository's
`contracts/coverage.json`; use `--interactive-supplement` when checking a candidate
copy of that ledger. Independent contract fixtures remain generic coverage
inputs and do not inherit the repository's separately pinned supplement.
Its strict flag requires
a ledger row for every operation; it does not require every row to be covered.
The cross-repository workflow compares an exact source revision and reports
missing or changed contracts for follow-up. Its dedicated GitHub App must have
access to read SDK contents and write coverage issues. A token-creation failure
occurs before comparison and says nothing about SDK parity.

The merged Platform and billing adjustments reuse reviewed source from SDK commit
`75146778f7a20257a6c0f0f3139329ab308f40f0` (billing API parity): client-token administration, session lifecycle
routes, paid-number expiry, tier quotes and confirmation, and payment-required
errors. They are checked against these same canonical API snapshots. Removed
dashboard-only billing reminders and client-token session start/status helpers
are not retained as compatibility aliases.

## Functions contract

Functions is tracked separately in `functions/openapi.json`, with its exact
monorepo source commit and extraction hash in `functions/source.json`. This
snapshot contains only the 15 Functions operations and their transitive schemas.
`npm run check:functions` verifies their ledger; SDK tests exercise every method.
The main Messaging and Platform snapshots use the pinned Hybrid Link API branch;
Functions subset retains its separate source revision.

All 15 Functions methods require `client.project(projectId).functions` and an
team enabled for Functions. The SDK never retries Function mutations or
invocations automatically. Browser/client-token SDKs do not expose this server
control plane. A local implementation or installed method does not establish
hosted availability.

The current dev reconciliation changes Campaigns error declarations only:
draft reads/writes no longer declare a plan-related 402, and launch/live sender
edits declare the existing public 503 envelope. Request and successful response
shapes remain unchanged for all eleven refreshed fingerprints; the existing
transport error handling applies. Focused Campaigns and contract checks pass.

The Graph coverage exclusion applies to the full Graph API, not the separately
typed `cloudCatalogs` and `flowEncryption` subsets recorded in
`cloud-api-supplements.json`.

## Campaign conversion supplement

`campaign-conversions.json` records the two beta campaign conversion
operations and their four schemas from API source commit
`7d1b7d6eb035447dc8c5d20420e4cc172ba99b37` (polymorfa/polymorfa PR #427), with
the source file hash. The operations are withheld from the public Platform
spec while the beta has no audience. The full snapshots stay pinned to
`source.json` until the next repin, which will add both operations to the
coverage ledger as `Client.campaigns.recordConversion` and
`Client.campaigns.conversions`. `campaign-conversions-contract.test.ts`
compares the exported types with the supplement.

## WhatsApp business analytics contract

`Client.analytics.get` covers the team and project Analytics reads.
The strict response contains number/project-scoped messaging aggregates,
retained-call outcomes, measured timings, quality, failure categories,
missed-call follow-up and daily call series. `Client.analytics.metrics` covers
the two collector reads and returns Prometheus/OpenMetrics text rather than
a JSON envelope. All four use scoped reader authority and Analytics opt-in.

The full Platform snapshot, each Analytics operation and `source.json` pin the
same API source revision. Reconciliation tests check exact snapshot hashes and
strict operation fingerprints. Counts do not establish package publication or
customer access.

## AB props capabilities

`abprops-capabilities.json` pins the stored group read and canonical number-change
webhook to backend source `2f9efad933b3a7a455f73245a566c827ac004608`. Both consumers use this exact
revision. The full legacy snapshots retain their recorded revision; unrelated
API drift is not declared covered by this scoped update. The capability methods
remain subject to the enrolled beta. Source integration does not publish a package.

## Campaign message variation supplement

`campaign-message-variations.json` records the weighted message variation
schemas and the `messageVariations` fields of the Messaging and Platform
campaign create, update and response schemas from API `dev` merge commit
`9dc523d940edc5954a37ad85647b89be1cd58e3c` (polymorfa/polymorfa#409), with
both source paths and file hashes. `campaign-message-variations-contract.test.ts`
checks the SDK types against it. The full snapshots stay pinned to
`contracts/source.json` until the next repin.

## Campaign A/B test supplement

`campaign-ab-tests.json` records the A/B variant, strategy, outcome and result
schemas, and the related Messaging and Platform campaign and analytics fields,
from API `dev` merge commit `8d248b578a7c76034b30a5a97349adcd15ce5c55`
(polymorfa/polymorfa#406), with both source paths and file hashes.
`campaign-ab-tests-contract.test.ts` checks the SDK types against it.

## Feature evaluation supplement

`feature-evaluation.json` records the four feature availability operations and
their referenced components from API `dev` merge commit
`2e38a3342b0692e62c3fa62f432d98b8d681c5bb` (polymorfa/polymorfa#816), with both
source paths and file hashes. `scripts/sync-feature-evaluation-contract.mjs`
extracts it without changing the operation objects. Run it with a monorepo
checkout and an exact commit to refresh the supplement.

The supplement was first pinned at `d36e12ff05` (polymorfa/polymorfa#561).
That PR added the optional request `locale` (`en` or `pt-BR`) and the item
fields `state` (`off`, `opt_in` or `on`), `terms` and `enrollmentSource`
(`customer`, `staff` or null). `exposureToken` is always null, and
`measurementAllowed` is accepted with no effect. The enrollment and exposure
routes changed only in their descriptions; the exposure route always returns 403.

The October 27 repin to #816 adds native experiments to both evaluate
operations. Each returned feature has a required `experiments` array of
`{ key, variant, revision, assigned }`. The single-experiment decision fields
are deprecated with fixed values: `variant` and `experimentRevision` are always
null, and `experimentAssigned` is always false. `measurementAllowed` is marked
deprecated. The resolved `evaluateFeatures` component set also picks up shared
`PublicError` codes added on API dev since #561, such as
`team_deletion_scheduled` and `whatsapp_number_not_registered`; no SDK type
reads them from this supplement.

All four operations stay excluded, with the reasons in `coverage.json`, and no
SDK package calls them. `evaluateFeatures` accepts team and project
credentials; callers use an authenticated request. The three account routes
require dashboard identity. `feature-evaluation-contract.test.ts` checks that
the stored operations reproduce the recorded fingerprints with
`check-coverage.mjs`, that the reviewed request and response fields (including
`experiments`) are present, and that the ledger and SDK sources keep the
exclusions.

The full snapshots and `coverage.json` stay pinned to `contracts/source.json`.
At the next full repin, these four rows change as recorded here. No SDK method
or type depends on this supplement, so `scripts/release-gate.mjs` does not hold
publication for it.

## Campaign webhook metadata supplement

`campaign-paused-reasons.json` pins the two accepted webhook schemas at API
`9bb1e2ed92d8b4a07ff727f8e7ae185498f0868f`, with the exact Messaging spec hash.
The original pause producer is API326 `a6812f1570814346d5e2a973ed1b855026981793`.
Pause `reason`/`code` remain optional open strings. The accepted recipient-skip
schema also includes optional cap `messageIndex`/`followUpId`; the old326 full
skip schema is not claimed equivalent. Pause timestamps are seconds and skip
timestamps milliseconds. `webhook-contract.test.ts` overlays only these scoped
schemas; all-six source/test attribution is in
`native-campaign-webhook-metadata.json`. Compatibility and source-only package
examples are in `docs/campaign-webhook-metadata.md`. Full baseline snapshots,
coverage operation pins and API date remain unchanged.

## Campaign follow-up supplement

`campaign-follow-ups.json` records the receipt-timed follow-up schemas
(`CampaignFollowUp`, `CampaignFollowUpSummary`, `CampaignFollowUpReport`) and
the `followUp`/`followUps` fields of the Messaging and Platform campaign,
create, update, recipient and analytics schemas from API `dev` merge commit
`87b25fd9e2494d90f01f7511fb47be6a28845fa1` (polymorfa/polymorfa#503), with both source paths and file
hashes. `campaign-follow-ups-contract.test.ts` checks the SDK types against it.
The full snapshots stay pinned to `contracts/source.json` until the next repin.

## Campaign contact frequency caps (beta)

`client.campaigns.getFrequencyCap()` reads team limits and their revision.
`client.campaigns.updateFrequencyCap({ maxPer24Hours: 2, maxPer7Days: 5, revision })`
replaces both windows. Send both limits as null to remove them. A stale revision
raises `PolymorfaConflictError`; read and reconcile before trying again. A new
limit requires beta access and can return `403 feature_unavailable`.
Campaign create/update accepts `frequencyCap`; null removes a campaign cap.
Recipient reads expose `failureReason` and accept `reason: "frequency_cap"`.
Analytics adds `frequencyCap.skippedRecipientCount`. Raising limits never retries
settled skips. `contracts/campaign-frequency-cap.json` pins the merged API source;
package publication and API availability remain separate release gates.

`campaign-segments-drip.json` pins the merged audience segment and drip additions
at accepted API source `9bb1e2ed92d8b4a07ff727f8e7ae185498f0868f`, including
source hashes, focused schemas, fields and operations. The frequency-cap
supplement uses that same source. All 21 frequency-cap and 48 segment/drip
fragments are exactly unchanged at this revision. Their native campaign manifest
references match the two full source hashes. The full baseline snapshots and
mixed campaign/custody supplement keep their independent pins. This reconciliation
records source provenance; package publication, deployed acceptance and release
holds remain separate.

## Client-token ceilings

`client-token-ceilings.json` pins API source `02aee1d010c5009401c0b60ab98eafd3dfd69f08`
and its exact Platform spec hash for session/Customer mint ceilings and rule
validation. The supplement is held from publication. Reconcile full snapshots,
feature pins and the exact deployed API acceptance before publication; source
merge, passing SDK tests and opaque-token transport do not establish availability.
Session `allow` requires the action-ceilings beta; an empty session list seals
zero actions, while Customer lists remain non-empty. Reserved regional actions
remain gated. The Next.js handler forwards only the grant's API actions and does
not turn a wrapper-only grant into the session's broader API action set.

All five native mint helpers preserve omitted, empty and populated session
ceilings. Go uses the minimum Go 1.24 `omitzero` encoding to distinguish nil from
an explicit empty slice. Python, PHP and Rust expose the reserved regional
action spellings in their request types; Go and C# retain their existing string
lists. Server-only mint guards remain in every language. This extends the
existing mint request, with no added operation or coverage-ledger claim.

## Verified documentation snippets

[`doc-snippets.json`](doc-snippets.json) exports checked programs for all six
server SDKs. Read [the consumer and maintenance contract](doc-snippets.md) before
using it: pin the export commit, match API/spec provenance, preserve exact
placeholders and key scope, and use cURL for absent or mismatched entries.
Current metadata describes source packages and omits registry install commands.

## Machine-credential fixture supplement

`machine-credentials.v1.json` is the byte-identical API #647 fixture as renamed
by polymorfa/polymorfa#887, from contract revision
`61610853b494061513534fdb528d44d4fead2bdb`. Its producer path, blob and hash
are in `machine-credentials.source.json`. `npm run check:machine-credentials`
checks provenance and shared consumption in all six languages. Native credential
tests check framing, growth, unchanged wire transport and diagnostic redaction.
Signed negative-claim vectors are locally accepted as opaque strings; the API
authenticates them. This supplement does not repin the baseline OpenAPI snapshots,
change scopes, or establish package publication or deployed acceptance.

## Simultaneous calls supplement

`calls-simultaneous-calls.json` pins the exact GET/PUT call-settings operations,
request/response schemas and Ban Insurance claim/webhook changes to accepted
API #559 merge `c1a43a1eb409ad57c2b9677c606a3d42d7b5598c`. It records full
source hashes and canonical fragment hashes for each audience.
`native-calls-simultaneous-calls.json` attributes the six native counterparts
and tests. These are scoped supplements; the global `171a9683` baseline is
unchanged. `published: false` retains the release hold. Accepted API source
alone does not prove deployment, registry publication or installed-client
acceptance. PHP and Rust qualification remains pending.

## Audience profile list filters

Run node scripts/extract-audience-profiles-contract.mjs --api-repo <API checkout> to bind only the eight public profile operations and their complete component closure from merged API #567. Add --check for drift validation. Global and other supplement pins remain separate. See [source, compatibility and release gates](releases/2026-10-28-audience-profile-filters.md).

## Regional SIP endpoint supplement

`sip-regional-endpoints.json` pins `GET /platform/sip/endpoint`
(`getSipEndpoint`) and its component closure to API source
`14425b5e17027ded6ab17fb49d65ffb6c6477cea` on `rajeh/regional-sip-backend`
(polymorfa/polymorfa#1226, not merged), with the full hash of
`apps/api/docs/openapi.management.json`. Its `data` is now
`PlatformAccessSipRegionalEndpoints`: required `eu` and `br` keys, each a
`PlatformAccessSipEndpoint` that is `hosted` or `sip_not_hosted` on its own.
The earlier single-endpoint result has no alias.

Regenerate or check the pin with
`node scripts/sync-sip-regional-endpoints.mjs --api-root <API checkout> --commit <SHA> [--check]`.
`native-sip-regional-endpoints.json` attributes the method, regional type,
source and wire test in all six languages, and
`scripts/check-sip-regional-endpoints.mjs` checks them. Go, Rust and .NET refuse
a response without both regions with `invalid_response`; TypeScript, Python and
PHP type the shape without runtime validation.

The global baseline stays at `15db8b1c9d`. Its `getSipEndpoint` row keeps the
single-endpoint fingerprint and the same covered methods, which now follow this
supplement. The checker fails once the baseline carries the regional schema, so
the next baseline repin reconciles both. The release gate holds nightly and
stable publication until then (`published: false`). This pin does not prove API
merge, staging acceptance or package publication. No documentation snippet
recipe covers the operation, so docs keep the cURL fallback.
