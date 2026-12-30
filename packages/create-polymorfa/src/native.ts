import { readFileSync } from "node:fs";
import type { Project } from "./project.js";

export const languages = [
  "typescript",
  "go",
  "python",
  "php",
  "rust",
  "dotnet",
] as const;
export const native = {
  go: {
    label: "Go",
    stack: "net/http",
    requires: "Go 1.24.11+",
    install: ["go", "mod", "tidy"],
    command: "go run .",
    edit: "reply.go",
  },
  python: {
    label: "Python",
    stack: "FastAPI",
    requires: "Python 3.10+ and uv",
    install: ["uv", "sync"],
    command: "uv run python main.py",
    edit: "reply.py",
  },
  php: {
    label: "PHP",
    stack: "PHP HTTP handler",
    requires: "PHP 8.2+ and Composer",
    install: ["composer", "install", "--no-interaction"],
    command: "php app.php",
    edit: "reply.php",
  },
  rust: {
    label: "Rust",
    stack: "Axum",
    requires: "Current stable Rust and Cargo",
    install: ["cargo", "fetch"],
    command: "cargo run --quiet --",
    edit: "src/reply.rs",
  },
  dotnet: {
    label: "C# (.NET)",
    stack: "ASP.NET Core",
    requires: ".NET 8 SDK or newer with .NET 8 runtime",
    install: ["dotnet", "restore"],
    command: "dotnet run --",
    edit: "Reply.cs",
  },
} as const;
export type Native = keyof typeof native;

export function renderNative(
  language: Native,
  { name, template, region }: Pick<Project, "name" | "template" | "region">,
) {
  const spec = native[language];
  const ai = template === "agent";
  const files: Record<string, string> = {};
  const assets: Record<string, string> = JSON.parse(
    readFileSync(new URL("./native.json", import.meta.url), "utf8"),
  );
  for (const [path, source] of Object.entries(assets)) {
    const [lang, kind, ...rest] = path.split("/");
    if (lang === language && (kind === "common" || kind === template))
      files[rest.join("/")] = source.replaceAll("__PROJECT__", name);
  }
  const env = `POLYMORFA_REGION=${region}
POLYMORFA_CONNECTION_ID=
POLYMORFA_API_KEY=
POLYMORFA_WEBHOOK_SECRET=
${ai ? "OPENAI_API_KEY=\nOPENAI_MODEL=gpt-4.1-mini\n" : ""}`;
  files[".env.example"] = files[".env.local"] = env;
  files[".gitignore"] =
    ".env*\n!.env.example\n*.secret\n.receipts/\n.venv/\n__pycache__/\nvendor/\ntarget/\nbin/\nobj/\n";
  files.LICENSE = readFileSync(new URL("../LICENSE", import.meta.url), "utf8");
  files["demo.json"] =
    JSON.stringify(
      {
        event: "message.received",
        id: "demo-1",
        connection: "demo",
        timestamp: "2026-09-22T12:00:00Z",
        payload: {
          type: "text",
          id: "42",
          conversation: { id: "123" },
          text: "/ping",
          fromMe: false,
          isGroup: false,
        },
      },
      null,
      2,
    ) + "\n";
  if (ai)
    files["tool.json"] =
      JSON.stringify(
        {
          type: "function",
          function: {
            name: "utc_time",
            description: "Read the current UTC time and date",
            parameters: {
              type: "object",
              properties: {},
              additionalProperties: false,
            },
            strict: true,
          },
        },
        null,
        2,
      ) + "\n";
  files["README.md"] = `# ${name}

WhatsApp ${template} using ${spec.label}, ${spec.stack} and Polymorfa SDK 0.3.0. Use ${spec.requires}. Run commands in the project directory.

\`\`\`sh
${spec.install.join(" ")}
${spec.command} demo
\`\`\`

The offline demo signs a fixture, checks tampering and exercises duplicate handling. It never sends a message. Edit \`${spec.edit}\` to change replies. ${ai ? "The agent sends direct text to OpenAI and can call a UTC clock. The demo skips the model and records a simulated delivery." : "Try /ping or /help."}

## Connect a test number

Set the connection ID, matching region (${region}) and server API key or project token in .env.local${ai ? ", plus OPENAI_API_KEY" : ""}. Set POLYMORFA_WEBHOOK_SECRET for hosted delivery. For CLI forwarding, authenticate the Polymorfa CLI with events:listen and export PROJECT_ID.

\`\`\`sh
${spec.command} doctor
${spec.command} dev
\`\`\`

In a second terminal run

\`\`\`sh
polymorfa listen --project "$PROJECT_ID" --event message.received --forward-to http://127.0.0.1:3000/api/webhooks/polymorfa --forward-secret-out ./local-forwarding.secret
\`\`\`

The development server accepts locally signed requests for five minutes. Restart after environment changes.

## Hosted operation

${language === "php" ? "Use the PHP development server only locally. Route requests to public/index.php with PHP-FPM and restrict the document root to public/." : "Run `" + spec.command + " start`."} Use an HTTPS proxy with a 2 MiB request limit. Supply secrets as server environment variables. Subscribe /api/webhooks/polymorfa to message.received. Only direct incoming text is handled.

Run one instance with a private persistent working directory. Each delivery reserves a file in .receipts before sending. A sent marker suppresses replays. A pending marker returns 409 and requires reconciliation before manual retry. Check the original send in Polymorfa before removing a pending receipt. The SDK uses a stable key for each connection and event. Retain markers through your replay window and replace the filesystem store with shared atomic storage before scaling out.
`;
  files["AGENTS.md"] =
    `Edit ${spec.edit} for replies. Preserve raw signature verification, the signed recipient and idempotency keys. Never log credentials or conversation bodies. Run ${spec.command} demo before shipping.\n`;
  return files;
}
