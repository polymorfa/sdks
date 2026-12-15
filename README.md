# Polymorfa SDKs

Official libraries for the [Polymorfa](https://polymorfa.com) API. Use them to link
WhatsApp numbers, send and receive messages, handle calls and run campaigns.

- [Documentation](https://docs.polymorfa.com)
- [Quickstart](https://docs.polymorfa.com/get-started/quickstart)
- [Changelog](CHANGELOG.md)

## Start a WhatsApp project

[create-polymorfa](packages/create-polymorfa) scaffolds a WhatsApp bot or AI agent in TypeScript, Go, Python, PHP, Rust or C# (.NET). Choose a region, then try a signed message locally without credentials.

## WhatsApp integrations

- [Vercel Chat SDK adapter](packages/chat-sdk) handles signed WhatsApp events, group conversations, replies and reactions.
- [Better-Notify transport](packages/better-notify) sends WhatsApp notifications from a typed catalog.
- [Next.js AI agent starter](examples/nextjs-whatsapp-ai-agent) connects a signed webhook to an AI SDK tool loop and deduplicates deliveries with Redis.

The integrations are available from source. Their guides cover local packages and deployment.

## Server SDKs

| Language                                    | Install                                        | Needs                                       |
| ------------------------------------------- | ---------------------------------------------- | ------------------------------------------- |
| [TypeScript](packages/typescript/README.md) | `npm install @polymorfa/sdk`                   | Node.js 20, Bun, Deno or Cloudflare Workers |
| [Go](packages/go/README.md)                 | `go get github.com/polymorfa/sdks/packages/go` | Go 1.24.11                                  |
| [Python](packages/python/README.md)         | `pip install polymorfa-sdk`                    | Python 3.10                                 |
| [PHP](packages/php/README.md)               | `composer require polymorfa/sdk`               | PHP 8.2                                     |
| [Rust](packages/rust/README.md)             | `cargo add polymorfa-sdk`                      | Rust 1.85                                   |
| [.NET](packages/dotnet/README.md)           | `dotnet add package Polymorfa.Sdk`             | .NET 8                                      |

Send a message with TypeScript:

```ts
import { MessagingClient } from "@polymorfa/sdk";

const messaging = new MessagingClient({
  credential: { type: "apiKey", value: process.env.POLYMORFA_API_KEY! },
});

await messaging.messages.send("support", {
  conversation: { phoneNumber: "+15551234567" },
  content: { text: "Hello from Polymorfa" },
});
```

Keep API keys and project tokens on your server. Browsers use short-lived client
tokens that your server creates.

## Web packages

| Package                                            | Use it for                                                             |
| -------------------------------------------------- | ---------------------------------------------------------------------- |
| [`@polymorfa/ui-kit`](packages/ui-kit/README.md)   | Inbox, chat, template and call components for React and Web Components |
| [`@polymorfa/nextjs`](packages/nextjs/README.md)   | Server routes for the UI Kit on Next.js, Express and Hono              |
| [`@polymorfa/storage`](packages/storage/README.md) | Storing messages in your own database                                  |

## Regions

Each Connection lives in one region, the EU or Brazil. The SDKs send team,
project, Customer, billing and usage requests to
`https://eu.platform.polymorfa.com`. Everything that touches WhatsApp goes to the
region of the Connection: `https://eu.messaging.polymorfa.com` or
`https://br.messaging.polymorfa.com`. That includes messages, calls, webhooks,
events and campaigns.

The SDK chooses the host for each request. You set the region when you create a
client. The default is `eu`:

```ts
import { MessagingClient } from "@polymorfa/sdk";

const brazil = new MessagingClient({
  credential: { type: "apiKey", value: process.env.POLYMORFA_API_KEY! },
  region: "br",
});
```

A Connection answers only in its own region, so create one client for each
region you use.

## Examples

- [Inbox in five minutes](examples/five-minute-inbox/README.md): a Next.js inbox
- [Full platform](examples/full-platform/README.md): a help desk with chats,
  campaigns, calls and settings
- [Calls](examples/calls-example/README.md): browser calls
- [Go](examples/go), [Python](examples/python/README.md),
  [PHP](examples/php/README.md), [Rust](examples/rust) and
  [.NET](packages/dotnet/examples)

## Development

You need Node.js 22 or newer to work on the TypeScript packages:

```bash
npm ci
npm run build:workspaces
npm test
npm run typecheck
npm run lint
npm run format:check
```

Each language has its own checks. Run them from its folder under `packages/`.

`contracts/` holds the API descriptions that every SDK follows. Check that they
and the coverage records agree:

```bash
node scripts/sync-contract.mjs --check
npm run check:coverage
node scripts/check-native-coverage.mjs
```

Read [docs/releasing.md](docs/releasing.md) before you publish a package.

## Support

Report problems in [GitHub issues](https://github.com/polymorfa/sdks/issues). Do not
include credentials, phone numbers or message content.

## License

[MIT](LICENSE)
