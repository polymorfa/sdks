// Exercise the same executable npm installs, outside the SDK workspace.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const root = mkdtempSync(join(tmpdir(), "polymorfa-consumer-"));
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
delete env.npm_config_workspace;
delete env.npm_config_workspaces;
function run(cwd, cmd, ...args) {
  execFileSync(cmd, args, { cwd, env, stdio: "inherit" });
}

try {
  run(process.cwd(), "npm", "pack", "--pack-destination", root);
  const version = JSON.parse(readFileSync("package.json", "utf8")).version;
  run(
    root,
    "npm",
    "install",
    "--no-save",
    "./create-polymorfa-" + version + ".tgz",
  );
  const cli = join(root, "node_modules/.bin/create-polymorfa");
  run(root, cli, "preview", "-y", "--dry-run");
  assert(!existsSync(join(root, "preview")));
  for (const stack of ["hono", "express", "nextjs"])
    for (const template of ["bot", "agent"]) {
      const name = stack + "-" + template;
      const app = join(root, name);
      run(
        root,
        cli,
        name,
        "--stack",
        stack,
        "--template",
        template,
        "--region",
        "br",
        "--package-manager",
        "npm",
        "--skip-git",
        "--yes",
      );
      const read = (file) => readFileSync(join(app, file), "utf8");
      assert.equal(read(".env.local"), read(".env.example"));
      assert.match(read(".env.local"), /^POLYMORFA_REGION=br$/m);
      assert.equal(
        read(".env.local").includes("OPENAI_API_KEY"),
        template === "agent",
      );
      assert.equal(existsSync(join(app, "app")), stack === "nextjs");
      assert.equal(existsSync(join(app, "lib/agent.ts")), template === "agent");
      assert.equal(JSON.parse(read("package.json")).name, name);
      const report = execFileSync("npm", ["run", "doctor"], {
        cwd: app,
        encoding: "utf8",
        env: {
          ...env,
          POLYMORFA_REGION: "br",
          POLYMORFA_CONNECTION_ID: "demo",
          POLYMORFA_API_KEY: "private-test-value",
          OPENAI_API_KEY: "private-test-value",
          UPSTASH_REDIS_REST_URL: "",
          UPSTASH_REDIS_REST_TOKEN: "",
        },
      });
      assert.match(report, /Configuration ready/);
      assert(!report.includes("private-test-value"));
      for (const script of ["typecheck", "demo", "test", "build"])
        run(app, "npm", "run", script);
    }
} finally {
  rmSync(root, { recursive: true, force: true });
}
