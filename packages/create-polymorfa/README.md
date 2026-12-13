# create-polymorfa

Start a TypeScript WhatsApp project with a signed webhook, a working reply handler and a local test. Choose Next.js, Express or Hono. Every stack supports a command bot and an AI agent.

## Run from source

Use Node.js 22.12 or newer. From the SDK repository root, build the package and run the wizard in a clean directory.

```sh
npm ci
npm pack -w create-polymorfa
archive="$PWD/create-polymorfa-0.1.0.tgz"
cd "$(mktemp -d)"
npx --yes --package="$archive" create-polymorfa my-bot
```

After npm publication the short command will be `npx create-polymorfa@latest my-bot`. The wizard asks for missing choices, offers to install dependencies, and initializes Git unless the destination is already in a repository. Cancel before generation with Ctrl+C. A failed install leaves the project intact for retry.

## Choose your stack

| Option                    | Choices                                                                              | Default with `--yes`    |
| ------------------------- | ------------------------------------------------------------------------------------ | ----------------------- |
| Directory argument        | A new or empty directory name, or `.` in an empty directory                          | `my-whatsapp-app`       |
| `--stack`                 | `nextjs` for App Router and a setup dashboard, `express` or `hono` for a Node server | `nextjs`                |
| `--template`              | `bot` for commands, `agent` for Vercel AI SDK with OpenAI and a time tool            | `bot`                   |
| `--region`                | `eu` or `br`, matching the WhatsApp connection                                       | `eu`                    |
| `--package-manager`, `-p` | `npm`, `pnpm`, `yarn`, `bun`                                                         | Invoking manager or npm |

Use `--yes` for unattended generation. Use `--skip-install` or `--skip-git` to omit those steps. Use `--dry-run` to preview files without changing the directory.

```sh
npx --yes --package="$archive" create-polymorfa support \
  --stack hono --template agent --region br -p pnpm --yes
cd support
pnpm run demo
```

The first `--yes` belongs to npx. The last one belongs to the wizard.

## Go from demo to WhatsApp

1. Run `npm run demo` with the selected manager. An offline test verifies a signature, rejects tampering and processes a duplicate delivery once. The agent demo stubs the model response.
2. Fill in the ignored `.env.local` and run `npm run doctor`. Add `-- --live` with npm for a read-only profile check or `-- --production` for hosted webhook requirements. The wizard never asks for secrets.
3. Run `npm run dev`. Follow the generated README to forward messages with `polymorfa listen`. Send `/ping` from a second account or ask the agent for the time in Beirut.
4. Edit `lib/responder.ts` for bot commands or `lib/agent.ts` for the agent's instructions and tools.

All projects process direct incoming text only. Development can use memory for deduplication. Production requires Upstash Redis and a hosted signing secret. Redis can retain a pending answer for up to seven days. The agent sends message text to OpenAI. The regional setting applies to Polymorfa requests only.

## Verify changes

Run `npm run test -w create-polymorfa` for CLI validation. On Linux or macOS run `npm run test:packed -w create-polymorfa` to install the actual tarball, generate all six variants and run their checks. The build packages an explicit selection of files from the [Next.js example](../../examples/nextjs-whatsapp-ai-agent). It never copies local credentials or build directories.
