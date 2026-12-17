// Only these reviewed files may enter the tarball. Never crawl a developer's app.
import { readdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
const app = "../../examples/nextjs-whatsapp-ai-agent/";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const files = [
  ".env.example",
  ".gitignore",
  "LICENSE",
  "package.json",
  "lib/config.ts",
  "lib/webhook.ts",
  "lib/route.ts",
  "lib/polymorfa.ts",
  "lib/handler.ts",
  "lib/receipts.ts",
  "lib/agent.ts",
  "lib/responder.ts",
  "test/agent.test.ts",
  "test/webhook.test.ts",
  ".vercelignore",
  "app/api/webhooks/polymorfa/route.ts",
  "app/layout.tsx",
  "app/page.tsx",
  "app/setup.tsx",
  "app/style.css",
  "next.config.ts",
  "vercel.json",
  "tsconfig.json",
];
const assets = Object.fromEntries(
  files.map((file) => [file, read(app + file)]),
);
for (const line of assets[".env.example"].split(/\r?\n/)) {
  if (
    !line ||
    line.startsWith("#") ||
    line === "POLYMORFA_REGION=eu" ||
    line === "OPENAI_MODEL=gpt-4.1-mini" ||
    /^[A-Z_]+=$/.test(line)
  )
    continue;
  throw new Error("Unexpected nonempty environment default in the starter");
}
for (const name of ["express", "hono", "bot", "demo", "doctor"])
  assets[name] = read("templates/" + name + ".ts.txt");
writeFileSync("dist/assets.json", JSON.stringify(assets));
chmodSync("dist/cli.js", 0o755);

const native = {};
for (const language of ["go", "python", "php", "rust", "dotnet"]) {
  const dir = "templates/" + language + "/";
  for (const file of readdirSync(dir, { recursive: true })) {
    if (!file.endsWith(".txt")) continue;
    const path = file.replaceAll("\\", "/").slice(0, -4);
    native[language + "/" + path] = read(dir + file);
  }
}
writeFileSync("dist/native.json", JSON.stringify(native));
