# Changelog

This file covers every SDK in this repository. A version applies to all
packages unless an entry names one.

## Unreleased

### Deprecated

- `callRetention.update` is deprecated in all six SDKs. The API refuses it for
  every API key with `dashboard_session_required`, which is now a known error
  code in each SDK. Change call data retention in the Console; reading it still
  works. Accepting feature terms and raising or removing a spending limit
  return the same error.

## 0.4.0

### Breaking changes

Projects no longer have stages. Every project behaves as a production project
as soon as it is created, and its plan limits follow the team's upgrade to
Pay-As-You-Go.

- `stage` is removed from the project returned by `projects.create` and from
  each project returned by `projects.list`, in every SDK.
- The production enrollment methods are removed: TypeScript
  `client.projects.requestProductionEnrollment`, `approveProductionEnrollment`
  and `cancelProductionEnrollment`; Python `client.projects`
  `request_production_enrollment`, `approve_production_enrollment` and
  `cancel_production_enrollment`; Go `TeamClient.Projects()`
  `RequestProductionEnrollment`, `ApproveProductionEnrollment` and
  `CancelProductionEnrollment`; PHP `$client->projects`
  `requestProductionEnrollment`, `approveProductionEnrollment` and
  `cancelProductionEnrollment`; Rust `TeamClient::projects()`
  `request_production_enrollment`, `approve_production_enrollment` and
  `cancel_production_enrollment`; .NET `TeamClient.Projects`
  `RequestProductionEnrollmentAsync`, `ApproveProductionEnrollmentAsync` and
  `CancelProductionEnrollmentAsync`. Their request and result types are removed
  with them.
- The `production_enrollment` operation kind is removed. Operations and their
  `kind` filter no longer accept or return it.

### Other changes

- Every SDK recognizes the `testing_connection_limit` error code.

## 0.3.0

### Breaking changes

- Team data exports and privacy requests are now available only in the Console.
  The `data` resource is removed from every SDK: TypeScript and Python
  `client.data`, Go `TeamClient.Data()`, PHP `$client->data`, Rust
  `TeamClient::data()` and .NET `TeamClient.Data`. Use the Data tab in the
  Console to export team data or make a privacy request.
- `projects.delete` is unchanged.

## 0.2.0

- Every SDK: Platform Connections include `homeRegion`.
- Go and Rust: list responses and URL-encoded values decode correctly.
- Go: `ListTransitions` accepts its query parameters, empty response bodies no
  longer fail, and channel actions return `ChannelActionResponse`.
- PHP: requests with an empty object body send `{}`, and Flows and Privacy
  requests validate their input and return the documented shapes.
- `@polymorfa/ui-kit`: `GroupDetails` no longer fails with
  "ContactDirectoryController is disposed." when it gets a `contacts` source
  under React `StrictMode` in development.

## 0.1.0

The first stable release of the Polymorfa SDKs for TypeScript, Go, Python, PHP,
Rust and .NET, and of the UI Kit, the Next.js helpers and the storage package.

Until 1.0, a minor version can contain breaking changes. Each one is listed
here.

### Upgrade from a `dev` or `preview` version

These changes apply to `@polymorfa/sdk`, `@polymorfa/ui-kit` and
`@polymorfa/nextjs`.

**Install tags**

- `@polymorfa/sdk` installs the latest stable version. Use the `nightly` tag for
  nightly builds. The `dev` and `preview` tags no longer receive releases.

**Hosts**

- Clients use regional hosts. Set `region: "br"` for Connections in Brazil. The
  default is `"eu"`. `baseUrl` still sends every request to one host.
- A `Client` for a project in Brazil also needs `region: "br"`, because webhooks,
  events and campaigns live in the project's region.

**Requests**

- The SDK sends an `Idempotency-Key` for every operation that requires one. Pass
  your own with `idempotencyKey`.
- `Client.campaigns` `pause`, `resume`, `stop`, `archive`, `duplicate` and
  `requeue` require `projectId`.
- `Client.optOuts` requests are typed.
- `Client.apiKeys` and `Client.projectTokens` are removed. Manage keys in the
  Console.
- `Client.customers.transferNumber` is now `transferConnection`.
- `MessagingClient.stickers.bootstrapRecents` is now `requestRecents`.
- `webhookDeliveries.retry` takes its options as the second argument.
- Image, video, file, voice and sticker messages have their own content types.
  `MediaMessageKind` and `MessageMediaContent` are removed. Media descriptors
  accept only the fields of their media type, and a sticker's `isAnimated` is now
  `stickerType`.

**Responses**

- `OperationAccepted` no longer has `operationId`. It has `immediate` when the
  API reports it.
- `Campaign` and `CampaignAnalytics` always include `drip` and `frequencyCap`.
  `Campaign` also always includes `enrollmentOpen` and `pauseReason`.
- `Client.campaigns.stop` can return a `null` `operationId`. The other actions
  return `PlatformCampaignOperation`, which replaces
  `PlatformCampaignLaunchResult`.
- `ContactUserInfo.devices` and `contacts.devices` return objects with the
  device number, not strings.
- A BanSafe incident's `connection` field is now `method`.
- `ProjectTemplateOperationResponse` is split into
  `ProjectTemplatePreviewResponse` and `SubmitProjectTemplateResponse`.
- `VoipParticipant` no longer has `guest` and `name`. Read them from
  `Participant` in `@polymorfa/sdk/calls`.
- `MessageResponse.content` is always present.
- A new enum value or message kind from the API no longer fails a campaign
  response.

**Webhooks**

- New events: `sticker.update`, `campaign.recipient_delivered`,
  `campaign.recipient_read`, `campaign.recipient_replied` and
  `campaign.recipient_link_opened`.
- Only Official API messages carry `order`.
- `peerDataRequestSessionId` is now `peerDataRequestConnectionId`.

**UI Kit**

- `@polymorfa/ui-kit` replaces four packages. Change imports from
  `@polymorfa/react` to `@polymorfa/ui-kit/react`, `@polymorfa/elements` to
  `@polymorfa/ui-kit/web-components`, `@polymorfa/browser` to `@polymorfa/ui-kit`
  and `@polymorfa/ui` to `@polymorfa/ui-kit/appearance`.
- `definePolymorfa()` is now `defineUiKit()`.
- `ConnectWhatsAppButton` is now `QuickLinkButton`. Give it the `url` of a
  QuickLink your server created.
- `CallNumberPicker` is now `CallConnectionPicker`, and the `CallButton` prop
  `session` is now `connection`.
- `SessionStatus` and `TemplateManager` are removed. Build them from the
  controllers.
- `BrowserAsyncAcceptedData` is removed.
- `BrowserMessageResult.content` is always present.
- Browsers can send stickers, sticker packs, video and file thumbnails, and
  high-definition images.

Notes for the development versions are in the Git history of this file.
