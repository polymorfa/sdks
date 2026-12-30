// Exercise the installed CLI and native SDKs outside the monorepo.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { crc32 } from "node:zlib";

const commands = {
  go: ["go", "run", "."],
  python: ["uv", "run", "python", "main.py"],
  php: ["php", "app.php"],
  rust: ["cargo", "run", "--quiet", "--"],
  dotnet: ["dotnet", "run", "--"],
};
const root = mkdtempSync(join(tmpdir(), "polymorfa-native-"));
const selected = process.argv.slice(2);
const fixture = Buffer.alloc(24);
fixture.writeUInt32BE(crc32(fixture.subarray(0, 20)), 20);
const env = {
  ...process.env,
  POLYMORFA_CONNECTION_ID: "demo",
  POLYMORFA_API_KEY: "pmfa_pt_" + fixture.toString("base64url"),
  OPENAI_API_KEY: "example",
  POLYMORFA_REGION: "br",
};
try {
  execFileSync("npm", ["pack", "--pack-destination", root], {
    stdio: "inherit",
  });
  const version = JSON.parse(readFileSync("package.json", "utf8")).version;
  execFileSync(
    "npm",
    ["install", "--no-save", "./create-polymorfa-" + version + ".tgz"],
    { cwd: root, stdio: "inherit" },
  );
  const cli = join(root, "node_modules/.bin/create-polymorfa");
  for (const language of selected.length ? selected : Object.keys(commands)) {
    assert(Object.hasOwn(commands, language));
    const [bin, ...args] = commands[language];
    for (const mode of ["bot", "agent"]) {
      const name = language + "-" + mode;
      execFileSync(
        cli,
        [
          name,
          "--language",
          language,
          "--template",
          mode,
          "--region",
          "br",
          "--skip-git",
          "-y",
        ],
        { cwd: root, stdio: "inherit" },
      );
      const cwd = join(root, name);
      const config = readFileSync(join(cwd, ".env.local"), "utf8");
      assert.match(config, /^POLYMORFA_REGION=br$/m);
      assert.equal(config.includes("OPENAI_API_KEY="), mode === "agent");
      assert.equal(existsSync(join(cwd, "tool.json")), mode === "agent");
      assert.equal(existsSync(join(cwd, "package.json")), false);
      const run = (command) =>
        execFileSync(bin, [...args, command], {
          cwd,
          env,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "inherit"],
        });
      const demo = run("demo");
      assert.match(demo, /2 deliveries, 1 simulated reply/);
      console.log(demo.trim());
      const report = run("doctor");
      assert.match(report, /Configuration ready/);
      assert(!report.includes(env.POLYMORFA_API_KEY));
      const bad = spawnSync(bin, [...args, "doctor"], {
        cwd,
        env: { ...env, POLYMORFA_REGION: "unknown" },
        encoding: "utf8",
        timeout: 60000,
      });
      assert(!bad.error);
      assert.notEqual(bad.status, 0);
      assert(
        ![bad.stdout, bad.stderr].join("").includes(env.POLYMORFA_API_KEY),
      );
    }
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
