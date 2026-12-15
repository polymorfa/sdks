# create-polymorfa

Create a WhatsApp command bot or AI agent in six languages. Each project uses its official Polymorfa SDK for webhook signatures and message sends. The wizard runs in Node.js. Generated Go, Python, PHP, Rust and C# projects run independently of Node.js.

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

## Choose your SDK

| `--language` | Stack                    | Requirements           | Offline demo                 |
| ------------ | ------------------------ | ---------------------- | ---------------------------- |
| `typescript` | Next.js, Express or Hono | Node.js 22.12+         | `npm run demo`               |
| `go`         | net/http                 | Go 1.24.11+            | `go run . demo`              |
| `python`     | FastAPI                  | Python 3.10+ and uv    | `uv run python main.py demo` |
| `php`        | PHP HTTP handler         | PHP 8.2+ and Composer  | `php app.php demo`           |
| `rust`       | Axum                     | Stable Rust and Cargo  | `cargo run --quiet -- demo`  |
| `dotnet`     | ASP.NET Core             | .NET 8 SDK and runtime | `dotnet run -- demo`         |

Use `-l` or `--language` to choose an SDK. Unattended setup defaults to TypeScript. The framework and JavaScript package manager flags apply only to TypeScript.

```sh
npx --yes --package="$archive" create-polymorfa shop --language python --template bot --region eu --yes
cd shop
uv run python main.py demo
```

Replace `demo` with `doctor` to check the local configuration or `dev` to start the server. Each generated README includes native installation steps, local CLI forwarding and HTTPS deployment guidance.

## Options

| Option                    | Choices                                                                              | Default with `--yes`    |
| ------------------------- | ------------------------------------------------------------------------------------ | ----------------------- |
| Directory argument        | A new or empty directory name, or `.` in an empty directory                          | `my-whatsapp-app`       |
| `--stack`                 | `nextjs` for App Router and a setup dashboard, `express` or `hono` for a Node server | `nextjs`                |
| `--template`              | `bot` for commands, `agent` for OpenAI and a time tool                               | `bot`                   |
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

## TypeScript quickstart

1. Run `npm run demo` with the selected manager. An offline test verifies a signature, rejects tampering and processes a duplicate delivery once. The agent demo stubs the model response.
2. Fill in the ignored `.env.local` and run `npm run doctor`. Add `-- --live` with npm for a read-only profile check or `-- --production` for hosted webhook requirements. The wizard never asks for secrets.
3. Run `npm run dev`. Follow the generated README to forward messages with `polymorfa listen`. Send `/ping` from a second account or ask the agent for the time in Beirut.
4. Edit `lib/responder.ts` for bot commands or `lib/agent.ts` for the agent's instructions and tools.

## Storage and privacy

All projects process direct incoming text only. The five non-TypeScript stacks use a private persistent .receipts directory on one host. They reserve a delivery before sending and return 409 for unresolved attempts. Reconcile pending sends before retrying. Use a shared transaction store for multi-instance deployments. Their agent mode uses a bounded OpenAI tool loop with a UTC clock.

TypeScript uses the Vercel AI SDK in agent mode. Development can use memory for deduplication. Production requires Upstash Redis and a hosted signing secret. Redis can retain a pending answer for up to seven days. The agent sends message text to OpenAI. The regional setting applies to Polymorfa requests only.

## Verify changes

Run `npm run test -w create-polymorfa` for CLI validation. On Linux or macOS run `npm run test:packed -w create-polymorfa` to install the actual tarball, generate all six TypeScript variants and run their checks. Use `npm run test:native -w create-polymorfa` with the listed toolchains to test the other ten projects. Append `-- go python` to select languages. The build packages an explicit selection of files from the [Next.js example](../../examples/nextjs-whatsapp-ai-agent). It never copies local credentials or build directories.
