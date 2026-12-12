# `@polymorfa/ui-kit/react`

Use the React components and hooks for React and Next.js applications. They
share the controllers in `@polymorfa/ui-kit`; you do not need a separate
browser package.

For Next.js, pair these client components with the server-only
[`@polymorfa/nextjs` helpers](https://github.com/polymorfa/sdks/tree/main/packages/nextjs).
The handler authenticates users and issues short-lived tokens.

## Drop-in components

One provider, one server route, one component:

```tsx
"use client";
import { Inbox, PolymorfaProvider } from "@polymorfa/ui-kit/react";

<PolymorfaProvider tokenEndpoint="/api/polymorfa/token">
  <Inbox />
</PolymorfaProvider>;
```

With `tokenEndpoint`, the provider POSTs to your `createPolymorfaHandler`
route, refreshes the token 60 s before it expires (80 % of the lifetime for
short tokens), and retries failures with exponential backoff and jitter
(1 s up to 30 s). A `401` or `403` stops retries until `refresh()`.
`usePolymorfaClient()` returns the shared client; `usePermissions()` reports
the grant for rendering only. `appearance` and `locale` work as before.

| Component                                | Needs           | Notes                                                                                                                   |
| ---------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `<Inbox/>`                               | `read_messages` | List, chat and contact panel. Composer needs `send_message`, contact panel `read_contact`, the call button `voip_place` |
| `<ConversationList/>`, `<ContactPanel/>` |                 | Inbox parts, usable alone                                                                                               |
| `<NewChat onOpen/>`                      | `read_contact`  | Contacts directory, number lookup and, with `groups_manage`, New group                                                  |
| `<GroupDetails groupId/>`                | `groups_read`   | Group info and roster; changes need `groups_manage`                                                                     |
| `<QuickLinkButton url/>`                 |                 | Link to a QuickLink your server already created; no token or handler call                                               |
| `<CallButton to/>`                       | `voip_place`    | Places a call with the browser Calls client and shows `CallSurface`                                                     |

`<QuickLinkButton url={link.url} target="popup"/>` renders a styled `<a>` using
the `connectButton` slot. It accepts only `https`
URLs, or `http` on `localhost`/`127.0.0.1` for local development, and renders
nothing otherwise. Pass `url=""` while your server creates the link; nothing
renders and no warning is logged. The URL is the recipient's only credential: create it on
your server and render it only for the person who should connect.

When a permission is missing, the control is hidden and development builds
log one warning, for example
`<Inbox/>: composer hidden; the token lacks "send_message". Add it to allow in mint().`
Production builds log nothing.

`<Inbox source={...}/>` accepts any `InboxDataSource`. The default reads your
handler's `history` and `events` routes and sends with the client token. For
a local cache, pass `createStoreInboxSource(store, { backend })` from
`@polymorfa/ui-kit/store`. Every part takes `className` and `classNames` for its
slots and follows `appearance`, including `unstyled`.

`<CampaignComposer/>` is not included: campaign creation needs a server
credential, so it belongs behind a handler route that does not exist yet.

```tsx
import { MessageList, PolymorfaProvider } from "@polymorfa/ui-kit/react";

<PolymorfaProvider appearance={{ theme: "dark" }}>
  <MessageList controller={conversationController} />
</PolymorfaProvider>;
```

`MessageList`, `ComposeBox`, `ChatDrawer`, `TemplateBuilder`, and
`CallSurface` subscribe with `useSyncExternalStore`. Controllers may be passed
directly or created through a component factory; only factory-created
controllers are disposed by the binding. `useController` and
`useResolvedController` support custom rendering without forking state logic.

The chat and template components add the shared `@polymorfa/ui-kit/appearance` stylesheet
to the document on mount and use `pmfa-*` class names, so a host stylesheet
can adjust them. Visible text comes from the provider's locale.

## New chat, contacts and groups

`<Inbox/>` shows a New chat button above the list when contacts can be read.
It opens `<NewChat/>` in the list column: the WhatsApp account's contacts,
searchable by name (ignoring case and accents) or by number. A number that is
not saved can be checked on WhatsApp and then messaged. The chosen chat opens
as a draft and joins the list with its first message. Nothing is sent until
the user sends a message.

```tsx
import { GroupDetails, NewChat } from "@polymorfa/ui-kit/react";

<NewChat onOpen={(conversation) => inbox.open(conversation)} onClose={close} />
<GroupDetails groupId="120363012345678901" selfId={accountUserId} />
```

`<NewChat groups={false}/>` hides New group. Pass `contacts` or `groups` to
read from your own backend instead of the API. Group conversations
(`kind: "group"`) name the author of each run of messages and show Group info
instead of the contact panel: name, description, members (named from your
contacts), admin actions, invite link, settings and Exit group. WhatsApp
decides whether this account may make each change; a refusal shows as an
error. The API does not report a group's current settings, so the settings
apply a choice without showing one as current. `selfId` is optional; the
API does not report the account's own user ID.

Group actions require `groups_read` or `groups_manage` in the token's
ceiling and the number's live client rules. Customer-scoped tokens may carry
these actions. Picture uploads use `client.messaging().groups.setPicture`
with base64 image bytes; client tokens cannot supply a URL. GroupDetails
does not include a picture picker.

## Call log

`<CallLog/>` lists the Connection's calls from `GET /messaging/{connection}/calls`
with the client token (`read_calls`): newest first, consecutive calls with
the same person merged with a count, missed incoming calls in red, an
All/Missed filter, call back and open chat. `<Inbox/>` shows it behind a
Chats/Calls switch when the grant allows `read_calls`.

```tsx
<CallLog onOpen={(conversation) => inbox.open(conversation)} />
```

Pass `source` for your own backend, or `onCall` to place calls yourself.
The regional call-history API is a separate deployment dependency. Until it
is configured, the default source reports an error; pass `source` for local
sample data or your own authorized records.

## Chat

`ChatDrawer` shows a conversation with its composer. Pass
`composerController` (or `createComposerController`) to render the built-in
`ComposeBox`; each message then offers Reply, which sets the composer's
reply target. Use `createConversationComposerActions()` from
`@polymorfa/ui-kit` so the composer sends through the same conversation the
drawer shows.

```tsx
import {
  ConversationController,
  MessageComposerController,
  createConversationComposerActions,
} from "@polymorfa/ui-kit";
import { ChatDrawer } from "@polymorfa/ui-kit/react";

const conversation = new ConversationController(source);
const composer = new MessageComposerController(
  createConversationComposerActions(conversation, uploadFile),
);

<ChatDrawer
  open={open}
  onClose={() => setOpen(false)}
  conversation={conversation}
  composerController={composer}
  title="Casey Rivera"
/>;
```

`uploadFile(attachment, onProgress, signal)` reads `attachment.file` and
resolves with a `MessageAttachment`; set its `url` (and `previewUrl` for
images) so the message list can show it.

- **Messages.** `MessageList` groups consecutive messages by side, adds
  "Today", "Yesterday", or a localized date between days, and shows a
  pending, sent, or failed icon on outbound messages. Images render as lazy
  thumbnails; other files render as a card with name, size, and a link when
  `url` is set. Only `https:`, `http:`, and `blob:` URLs become links or
  images; any other scheme renders the card without one. A reply shows the quoted message, and selecting the quote
  scrolls to and focuses it. Failed outbound messages offer Retry, which
  calls `controller.retry(clientId)`. Pass `onReply` to offer Reply on every
  message.
- **Composer.** `ComposeBox` attaches files from the attachment button, a
  paste, or a drop onto the composer. Pending files show upload progress,
  a failed state, and a remove button. A rejected file, such as one over the
  size limit, shows as the composer error. When a reply target is set, a
  banner shows the quoted text (pass `conversation` or `messages` to resolve
  it) with a cancel button. `accept` and `multiple` (default `true`) apply to
  the file picker. Enter sends; Shift+Enter adds a line.
- **Composer toolbar.** The toolbar reads, in order: `startActions`, the
  emoji button, the attach button, the message field, `endActions`, and
  either the microphone or the send button. The send button replaces the
  microphone once there is text or an uploaded attachment. `placeholder`
  replaces the localized placeholder, and the field grows to `maxRows`
  (default 8) before it scrolls. Every button is at least 40px.
- **Emoji.** The smiley button (`emoji`, default `true`) opens a picker with
  search, a Recent tab, and nine categories. Arrow keys move through the
  grid, Escape closes it and returns focus to the button, and a picked emoji
  is inserted at the caret. Recent emoji are kept in `localStorage` when it
  is available. The picker flips above or below the button to stay on
  screen, and shows as a bottom sheet at 600px wide or less. The emoji set
  is built in and needs no network.
- **Voice notes.** Where the browser has `MediaRecorder` and
  `getUserMedia`, an empty composer shows a microphone (`voiceNotes`,
  default `true`). While recording, a bar shows the elapsed time, a live
  input level, a delete button, and a send button. Sending adds the
  recording as an `audio/webm` (`audio/ogg` or `audio/mp4`) attachment through
  `upload`, then sends it; pass `voiceNoteAutoSend={false}` to leave it in
  the composer instead. A denied microphone shows a localized error.
  Recording start and stop are announced politely, and the microphone is
  released when the recording ends or the composer unmounts.
- **Quick replies.** Pass `quickReplies` (`{ id, shortcut, text,
description? }[]`). Typing `/` at the start of a word opens a list
  filtered by shortcut and text. The field follows the ARIA combobox
  pattern: Up and Down move, Enter or Tab inserts, and Escape closes the
  list. Choosing an option replaces the `/word` with its `text`, then calls
  `onQuickReply(option)`.

```tsx
<ComposeBox
  controller={composer}
  placeholder="Reply to Casey"
  quickReplies={[
    { id: "thanks", shortcut: "thanks", text: "Thanks for reaching out!" },
  ]}
  endActions={<TemplateButton />}
/>
```

- **Drawer.** The drawer is a non-modal dialog labelled by its title. When
  `open` changes to `true`, it focuses the message field (or the close
  button); closing it returns focus to the element that had it. A drawer
  that mounts open leaves focus alone unless you pass `autoFocus`. Escape
  pressed inside the drawer calls `onClose`, except while an input method is
  composing text. A `composer`
  node replaces the built-in composer, and `conversation` is an alias of
  `controller`.
- **Custom rendering.** `renderMessage(message)` replaces a bubble's
  content, and `renderAttachment(attachment, message)` replaces one
  attachment.

## Styling

Every chat and template component takes `className` for its root and
`classNames` for its inner slots. Each slotted node also carries
`data-slot`, and `appearance.elements[slot]` applies a class and inline
styles from the provider:

```tsx
<PolymorfaProvider
  appearance={{
    theme: "system",
    variables: { colorPrimary: "#0f766e" },
    darkVariables: { colorPrimary: "#14b8a6" },
    elements: { bubble: { styles: { borderRadius: "6px" } } },
  }}
>
  <MessageList
    controller={conversation}
    classNames={{ messageList: "my-log", dateSeparator: "my-date" }}
  />
</PolymorfaProvider>
```

The bundled rules sit in `@layer polymorfa`, so unlayered app CSS overrides
them. `appearance.unstyled` stops the chat, template, and call components
from adding their stylesheets. The bundled stylesheet is document-wide and stays
installed once any styled component has mounted, so its `.pmfa-*` rules still
match unstyled components rendered alongside styled ones, or after a provider
switches to `unstyled: true`. Keep unstyled components on a page without styled
Polymorfa components, or override the bundled rules from unlayered CSS. See the
[`@polymorfa/ui-kit/appearance` styling reference](appearance.md#styling) for the variable
list, dark colors, and every slot name.

`TemplateBuilder` edits canonical headers, bodies, footers, button labels,
carousel card bodies, and variable examples. It keeps “Save draft” and “Submit
to Meta” as separate actions and renders structured previews. Use
`renderPreview` to replace the preview region without replacing controller
state.

## Calls

`CallSurface` is the whole call experience: the incoming card while a call
rings, the stage, control dock and participant list during the call, and a ↗
button that pops the call into its own resizable window. `IncomingCallCard`,
`CallStage`, `ParticipantVideoGrid`, `ParticipantList`, `CallControls`, and
`DialPad` compose individually. All of them render from a `CallsController`
and follow the provider's appearance and locale.

```tsx
import {
  createBrowserCalls,
  createClientTokenProvider,
} from "@polymorfa/ui-kit";
import {
  CallSurface,
  DialPad,
  PolymorfaProvider,
} from "@polymorfa/ui-kit/react";

// Create once in the browser; call dispose() when the app releases it.
const calls = createBrowserCalls({
  connection: "support",
  getClientToken: createClientTokenProvider(),
});
await calls.connect();

<PolymorfaProvider>
  <CallSurface
    controller={calls.controller}
    resolveName={lookupContactName}
    exclusive={false}
  />
  <DialPad controller={calls.controller} />
</PolymorfaProvider>;
```

The client token comes from your server (`POST /platform/client-tokens`) and
needs `voip_place`, `voip_answer` and `voip_signal`. The components use it
directly; there is no calling ticket. `calls.controller.call` is the shared
`Call` model. See the [browser package](browser.md#calls) for token
replacement, lifecycle ownership and limits.

### Answering and claims

`exclusive` on `CallSurface` and `IncomingCallCard` decides what Answer does:

- `false` (default): the call is answered without a claim. Other participants
  keep ringing and can join it.
- `true`: Answer claims the call. Other participants stop ringing and cannot
  join.

The card never declines a call on its own. A call another participant
answered without a claim shows Join and Dismiss. A call another participant
claimed shows "Answered by another participant" and only Dismiss, because
declining would end the call for the participant who answered. Other waiting
calls are listed under the card with a Show button.

In a call, `CallControls` shows Leave on calls nobody claimed (`showLeave`
overrides this). Leave closes only this browser's connection; the red button
ends the call for everyone and is labelled "End call for everyone" when Leave
is shown. A call this browser placed shows only Hang up until it connects,
because leaving it would keep the callee ringing.

### Participant video

`CallStage` renders `ParticipantVideoGrid` when anyone sends video: one tile
per remote participant, keyed by participant or connection so a tile survives
camera and source changes. Tiles are muted video elements with an accessible
name ("Video from …") and a visible label; call audio plays through one
hidden element and follows the selected speaker. Tiles for other app
connections show their participant reference (`client:<id>` or
`server:<name>`) unless `labelVideo` names them. `renderMedia` receives `{ local, remote, videos }` to
replace the media region. `ParticipantList` shows the WhatsApp participants
and their state.

The incoming card mirrors the official desktop call window: name, "WhatsApp
audio/video call" subtitle, avatar or a mirrored self-preview with camera and
mute toggles and a ⋯ device menu, then Reject and Answer. Answering a video
offer with the camera off still acquires video muted, so the in-call camera
toggle can enable it. The dock carries split pills — `[camera|⌄]` and
`[mic|⌄]` whose dropdowns pick devices live — the Leave button when shown,
and a red end-call pill. Video is
per direction; on an audio call the camera button upgrades to video
(`controller.enableVideo()`, a re-offer on the same connection) and
`disableVideo` hides it. A dropped connection shows "Reconnecting…" while the
controller reconnects media, and gives up as `connection_failed` after the
resumption window. Avatars come from
`resolveAvatar` (a URL or a promise of one; `BrowserMessagingClient.contacts
.picture` works when the token carries `read_contact`); without one a stable
hash of the caller id picks one of eight palette tones.

If a reject or hangup request fails, the call stays active and its controls remain
available for retry. The UI shows a localized failure message and keeps existing
media connected until the call ends. `snapshot.error` clears when ending succeeds.

While an answer is in flight, the incoming card disables Answer, Join, Reject
and its camera and microphone choices. A failed answer shows a notice on the
incoming card: on the call itself when it is still ringing, or on the next
waiting call when the answered call's media failed.

### Choosing an outgoing Connection

`CallConnectionPicker` selects an application-authorized Connection. Each option has a
unique `id`, a display `label`, and the `controller` of a separate
`createBrowserCalls` instance. Supply `value` and `onChange`; use the selected
instance for `DialPad` and keep each active `CallSurface` under its fixed Connection
label. The picker locks while any supplied client places, answers, or carries a
call and rechecks state in its change handler.

The component does not discover Connections or mint credentials. Give each client
its own token provider, authorized for that Connection's connection. Selection must
never replace the token or connection on an existing client. The connection option
does not override the connection bound to the client token.

The picker includes its own styles and follows the provider's appearance and
locale. Use `className` for its root or `classNames` and appearance element
styles for `callConnectionPicker`, `callConnectionLabel` and `callConnectionSelect`.
An unstyled provider skips the bundled stylesheet.

## Controlled inbox rows

`ConversationListView` renders host-supplied `InboxConversation` rows with
search, unread/draft/archive filters, observed receipts, pinned ordering and
keyboard navigation. Supply both `actions` and `onAction` to show authorized
WhatsApp mutations; errors keep the observed state. There is no default mutation
transport. [Read the list adapter contract](../../../docs/chat-components.md#controlled-conversation-list).

## Inline chat workspace

See [chat components](../../../docs/chat-components.md) for the inline `ChatWindow` /
`pmfa-chat-window`, observed receipts, media, presentation filters and failure-preserving
composer actions. History and sends remain owned by your authorized data source.

The composer offers a named Photos, Videos, Audio and Documents picker, plus
voice notes and ready-media previews. React uses `attachmentKinds`; Web Components
use `attachment-kinds`. Supply authorized upload/send adapters and disable media
when uploading is unavailable. See [the chat guide](../../../docs/chat-components.md#compose-media).

### Chat additions

`ChatWindow` can own loaded-message search and media/direction filters:

```tsx
<ChatWindow
  controller={session.conversation}
  composerController={session.composer}
  search
  filters
  classNames={{ messageToolbar: "thread-tools", orderCart: "received-order" }}
/>
```

Search matches text, attachment names and order product identifiers in messages
already loaded by the conversation. It does not fetch or search all history.
Supply a `MessageFilterController` as `filterController` to control these filters
outside the component. The existing `messageFilter` predicate combines with them.
When no loaded message matches, the list says so instead of showing the empty-thread state.

A composer wires Reply automatically. Set `replies={false}` on `ChatWindow` or
`ChatDrawer` when your send path cannot quote a message: the thread then shows no
Reply action, and an `onReply` handler is not called. Messages that already carry
`replyTo` still render their quoted snippet.

`ConversationMessage.order` renders received cart lines with reported quantities
and unit prices. Large carts initially show 20 lines. The SDK infers no totals,
payment state or product descriptions. `contentState` distinguishes `not_retained`,
`unavailable` and `deleted` from an intentionally empty body. These states also
apply to reply snippets and exclude stale body/media content. `OrderCartView`
and `ContentUnavailable` are available separately.

`ChatDetails` accepts customer fields such as `name`, `phoneNumber`, `observedName`,
`labels`, `sendingConnection`, `lastActivity` and `retentionDays`. Use `onContact` and
`onClose` for host navigation. Its `children` slot can hold developer details
without exposing raw identifiers in the default view.

`ConversationListView` offers only row actions appropriate for observed chat
state when `onAction` is present. A host's `actions` callback can restrict that
set further. The API must still authorize and confirm every mutation.

`createLocale("pt-BR")` from `@polymorfa/ui-kit/appearance` includes the chat, composer and inbox
bundle. Template and other surfaces retain English fallback; caller overrides
still win. Appearance slots include `messageToolbar`, `messageSearch`,
`messageFilters`, `contentUnavailable`, `orderCart`, `orderHeader`, `orderItems`,
`orderItem`, `orderToggle`, `chatDetails` and `chatDetailsField`.

These additions do not provide private Console transports or imply that regional
retained-contact CRUD, browser streaming, or replies and uploads from retained
regional chats are publicly available.

### Host menus and contact avatars

Use `ConversationListView.renderRowMenu(row, menu)` to render a native menu.
Use `menu.label` for its accessible name and disable mutations while
`menu.pending` is true. Each entry in `menu.items` has an action, a localized
label and a `run()` callback. Only eligible actions allowed by the host appear.
Read-only actions such as opening the contact can appear even when the list
has no mutation handler. Omit the renderer to keep the built-in menu.
`ChatDetails.avatar` accepts an optional avatar next to the contact name.

Use `ChatWindow.wrapBubble(message, bubble)` to wrap the standard React bubble in a context menu. Keep the supplied bubble intact so content visibility, receipts and attachment rendering stay consistent. Apply the same content-state checks to any copy or preview actions.
