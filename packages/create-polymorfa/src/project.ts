import { readFileSync } from "node:fs";

export const stacks = ["nextjs", "express", "hono"] as const;
export const modes = ["bot", "agent"] as const;
export const regions = ["eu", "br"] as const;
export const managers = ["npm", "pnpm", "yarn", "bun"] as const;
export interface Project {
  name: string;
  stack: (typeof stacks)[number];
  template: (typeof modes)[number];
  region: (typeof regions)[number];
  manager: (typeof managers)[number];
}
type Files = Record<string, string>;
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";

export function render({
  name,
  stack,
  template,
  manager,
  region,
}: Project): Files {
  const assets: Files = JSON.parse(
    readFileSync(new URL("./assets.json", import.meta.url), "utf8"),
  );
  const next = stack === "nextjs";
  const ai = template === "agent";
  const base = JSON.parse(assets["package.json"]!);
  const { dependencies, devDependencies } = base;
  const files: Files = {};
  for (const [file, content] of Object.entries(assets)) {
    if (
      [".gitignore", "LICENSE", "test/webhook.test.ts"].includes(file) ||
      file.startsWith("lib/") ||
      (ai && file === "test/agent.test.ts") ||
      (next &&
        (file.startsWith("app/") ||
          [
            "next.config.ts",
            "tsconfig.json",
            "vercel.json",
            ".vercelignore",
          ].includes(file)))
    )
      files[file] = content;
  }
  let env = assets[".env.example"]!.replace(
    "POLYMORFA_REGION=eu",
    "POLYMORFA_REGION=" + region,
  );
  if (!ai) {
    delete files["lib/agent.ts"];
    files["lib/responder.ts"] = assets.bot!;
    delete dependencies.ai;
    delete dependencies["@ai-sdk/openai"];
    env = env.replace(/^OPENAI_.*\n/gm, "");
  }
  files["test/demo.test.ts"] = assets.demo!;
  if (!ai)
    files["test/demo.test.ts"] =
      'import { reply } from "../lib/responder.js";\n' +
      assets.demo!.replace('async () => "Pong!"', "reply");
  devDependencies.tsx = "^4.23.16";
  files["scripts/doctor.ts"] = assets.doctor!;
  base.scripts.doctor = "tsx --env-file-if-exists=.env.local scripts/doctor.ts";
  delete base.scripts["test:redis"];
  base.scripts.demo = "vitest run test/demo.test.ts";
  if (next) {
    files["app/setup.tsx"] = files["app/setup.tsx"]!.replace(
      "npm run dev",
      manager + " run dev",
    );
  } else {
    for (const dep of [
      "next",
      "react",
      "react-dom",
      "@fontsource-variable/manrope",
      "@fontsource/ibm-plex-mono",
    ])
      delete dependencies[dep];
    delete devDependencies["@types/react"];
    delete devDependencies["@types/react-dom"];
    if (stack === "express") {
      dependencies.express = "^5.3.0";
      devDependencies["@types/express"] = "^5.0.6";
    } else {
      dependencies.hono = "^5.0.2";
      dependencies["@hono/node-server"] = "^2.1.11";
    }
    base.type = "module";
    Object.assign(base.scripts, {
      dev: "tsx watch --env-file-if-exists=.env.local dev.ts",
      build: "tsc",
      start: "node dist/server.js",
      typecheck: "tsc --noEmit",
    });
    files["server.ts"] = assets[stack]!;
    files["dev.ts"] =
      'process.env.NODE_ENV = "development";\nawait import("./server.js");\n';
    files["tsconfig.json"] = json({
      compilerOptions: {
        target: "ES2023",
        module: "NodeNext",
        types: ["node"],
        strict: true,
        skipLibCheck: true,
        rootDir: ".",
        outDir: "dist",
        noEmitOnError: true,
      },
      include: ["*.ts", "lib/**/*.ts", "test/**/*.ts", "scripts/**/*.ts"],
    });
    files["test/webhook.test.ts"] = files["test/webhook.test.ts"]!.replace(
      "../app/api/webhooks/polymorfa/route",
      "../lib/route",
    );
    // Next resolves extensionless imports. Node ESM needs the emitted .js path.
    for (const [file, source] of Object.entries(files)) {
      if (file.endsWith(".ts"))
        files[file] = source.replace(
          /from "(\.{1,2}\/[\w/-]+)"/g,
          'from "$1.js"',
        );
    }
    env = env.replace("on Vercel and with next start", "in production");
  }
  files[".env.example"] = env;
  files[".env.local"] = env;
  files["package.json"] = json({
    ...base,
    name,
    description: "WhatsApp " + template + " with Polymorfa and " + stack,
  });
  const edit = ai ? "lib/agent.ts" : "lib/responder.ts";
  files["README.md"] = `# ${name}

A TypeScript WhatsApp ${template} built with ${stack} and Polymorfa (${region.toUpperCase()}).

## Try it locally

1. Use Node.js 22.12+ and run \`${manager} install\` if dependencies are missing.
2. Run \`${manager} run demo\`. It signs a sample message, checks tampering and simulates delivery twice. ${ai ? "The demo uses a mock model response." : "It runs the /ping command."} No credentials or network calls are needed.
3. Edit \`.env.local\` (copy \`.env.example\` if missing). Set the connection ID and messaging API key${ai ? " and an OpenAI API key" : ""}. Check the selected region against your connection.
4. Run \`${manager} run doctor\` to check setup without printing secrets. Run \`${manager} run doctor ${manager === "npm" ? "-- " : ""}--live\` to request your Polymorfa profile. Replace \`--live\` with \`--production\` to require Redis and a hosted signing secret.
5. Run \`${manager} run dev\`. ${next ? "Open http://localhost:3000 for setup checks." : "The server listens on port 3000 by default."}

In a second terminal in this directory, authenticate the Polymorfa CLI with events:listen, export PROJECT_ID and run the following command.

\`\`\`sh
polymorfa listen --project "$PROJECT_ID" --event message.received --forward-to http://127.0.0.1:3000/api/webhooks/polymorfa --forward-secret-out ./local-forwarding.secret
\`\`\`

Use a test connection with event bodies available. From another number, ${ai ? "ask for the time in Beirut. Direct text goes to OpenAI." : "send /ping. Replace the sample opening hours before launch."} Edit \`${edit}\` to customize replies. Only direct incoming text is handled. Each reply is stateless.

## Deploy

Run \`${manager} run typecheck\`, \`${manager} run test\` and \`${manager} run build\`. Set server environment variables including both Upstash Redis values and POLYMORFA_WEBHOOK_SECRET. Run \`${manager} run start\`. Register your public HTTPS /api/webhooks/polymorfa endpoint for message.received.

Development memory resets on restart. Production uses Redis for seven-day receipts and may retain pending reply text for that period. Review ambiguous sends returning HTTP 409 before retrying. Keep secrets out of Git. See the [webhook guide](https://docs.polymorfa.com/development/webhooks/quickstart).
`;
  files["AGENTS.md"] =
    `Edit ${edit} for responses. Keep signature checks on raw bytes and recipient selection in lib/handler.ts. Never log message bodies or credentials. Preserve the Redis lease and outbound idempotency key. Run ${manager} run typecheck, ${manager} run test and ${manager} run build before shipping.\n`;
  return files;
}
