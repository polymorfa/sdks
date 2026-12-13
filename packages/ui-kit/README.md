# Polymorfa UI Kit

WhatsApp inbox, chat, template and calling components for your web app. Use them
as React components or as Web Components in Vue, Svelte and plain HTML.

## Install

```bash
npm install @polymorfa/ui-kit @polymorfa/nextjs @polymorfa/sdk
```

React components need `react` and `react-dom` 18.2 or 19. Web Components do not
need React. `@polymorfa/nextjs` provides the server routes. Your server can also
use another [Polymorfa SDK](https://github.com/polymorfa/sdks).

## Add an inbox

1. Add the server routes. Follow the
   [`@polymorfa/nextjs` guide](https://github.com/polymorfa/sdks/tree/main/packages/nextjs#add-every-route-at-once).
   They sign your user in, choose what the user can do and read your message
   history.
2. Render the inbox:

```tsx
"use client";
import { Inbox, PolymorfaProvider } from "@polymorfa/ui-kit/react";

export function SupportInbox() {
  return (
    <PolymorfaProvider tokenEndpoint="/api/polymorfa/token">
      <Inbox />
    </PolymorfaProvider>
  );
}
```

Without React, register the elements and use the tag:

```ts
import { defineUiKit } from "@polymorfa/ui-kit/web-components";

defineUiKit({ tokenEndpoint: "/api/polymorfa/token" });
```

```html
<pmfa-inbox style="height: 640px"></pmfa-inbox>
```

For a Connection in Brazil, add `region="br"` to the provider or `region: "br"`
to `defineUiKit`.

## Permissions

The UI Kit accepts only client tokens, which start with `pmfa_ct_`. Never send an
API key or project token to a browser.

Your server decides what each token can do. A control stays hidden when the token
lacks its permission. In development, the console shows the missing permission:

| Component                  | Permission                                           |
| -------------------------- | ---------------------------------------------------- |
| Inbox and chat             | `read_messages`, and `send_message` for the composer |
| Contact panel and New chat | `read_contact`                                       |
| Group details              | `groups_read`, and `groups_manage` for changes       |
| Calls                      | `voip_place`, `voip_answer` and `voip_signal`        |
| Call log                   | `read_calls`                                         |
| Template builder           | `manage_templates`                                   |

## Calls

`CallButton` places a call. `CallSurface` shows the call with its controls,
participants and video:

```tsx
import { CallButton, PolymorfaProvider } from "@polymorfa/ui-kit/react";

export function CallCustomer() {
  return (
    <PolymorfaProvider tokenEndpoint="/api/polymorfa/token">
      <CallButton to="+15551234567" />
    </PolymorfaProvider>
  );
}
```

`createBrowserCalls` from `@polymorfa/ui-kit` gives you the same calls for your
own interface. Guests who join from a call link appear with a Guest label and
the name they typed. When the current Connection is a call admin, the component
also shows the waiting room, where you admit or decline people.

## Imports

| Import                                  | Contents                                                     | Guide                                                                                                |
| --------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `@polymorfa/ui-kit/react`               | React components and hooks                                   | [React](https://github.com/polymorfa/sdks/blob/main/packages/ui-kit/docs/react.md)                   |
| `@polymorfa/ui-kit/web-components`      | Every custom element and `defineUiKit()`                     | [Web Components](https://github.com/polymorfa/sdks/blob/main/packages/ui-kit/docs/web-components.md) |
| `@polymorfa/ui-kit/web-components/chat` | Only chat. Also `/templates` and `/calls`.                   | [Web Components](https://github.com/polymorfa/sdks/blob/main/packages/ui-kit/docs/web-components.md) |
| `@polymorfa/ui-kit`                     | Client, token refresh and controllers for your own interface | [Browser](https://github.com/polymorfa/sdks/blob/main/packages/ui-kit/docs/browser.md)               |
| `@polymorfa/ui-kit/appearance`          | Themes, languages and styles                                 | [Appearance](https://github.com/polymorfa/sdks/blob/main/packages/ui-kit/docs/appearance.md)         |
| `@polymorfa/ui-kit/store`               | Optional message store in the browser (IndexedDB)            | [Store](https://github.com/polymorfa/sdks/blob/main/packages/ui-kit/docs/store.md)                   |
| `@polymorfa/ui-kit/store/react`         | React hooks for the store                                    | [Store](https://github.com/polymorfa/sdks/blob/main/packages/ui-kit/docs/store.md)                   |
| `@polymorfa/ui-kit/devtools`            | Development panel for theme, viewport and network            | [Developer assistant](https://github.com/polymorfa/sdks/blob/main/packages/ui-kit/docs/devtools.md)  |
| `@polymorfa/ui-kit/devtools/production` | The same API with no effect, for production builds           | [Developer assistant](https://github.com/polymorfa/sdks/blob/main/packages/ui-kit/docs/devtools.md)  |

`@polymorfa/ui-kit/internal` is for Polymorfa packages. Do not import it.

Importing a module changes nothing on the page. Elements register only when you
call `defineUiKit()` or a `define` function.

For Go, Python, PHP, Rust and .NET servers, see
[Integrations](https://github.com/polymorfa/sdks/blob/main/packages/ui-kit/docs/integrations.md).

## License

MIT
