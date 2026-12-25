// Writes contracts/doc-examples/dotnet.json: a complete C# program for every documentation case.
//
//   node scripts/doc-examples/dotnet/generate.mjs            write the file
//   node scripts/doc-examples/dotnet/generate.mjs --check    fail when the committed file is stale
//   node scripts/doc-examples/dotnet/generate.mjs --verify   compile and run every committed program
//
// Needs the .NET 8 SDK or later and the Node packages of this repository. Restores
// Polymorfa.Sdk 0.3.0 from nuget.org. Every mode compiles each program with nullable
// analysis and warnings as errors, and runs it against a local recording server.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { format } from "prettier";

const here = import.meta.dirname;
const contracts = join(here, "../../../contracts");
const target = join(contracts, "doc-examples/dotnet.json");
// Directory.Build.props sends the build output here, where no formatter or linter looks.
const cache = join(here, "node_modules/.cache");
const mode = process.argv[2] ?? "";

if (!["", "--check", "--verify"].includes(mode)) {
  console.error("Usage: generate.mjs [--check | --verify]");
  process.exit(2);
}

const build = spawnSync(
  "dotnet",
  ["build", here, "-c", "Release", "--nologo", "-v", "q"],
  {
    encoding: "utf8",
  },
);
if (build.status !== 0) {
  console.error(build.stdout, build.stderr, build.error ?? "");
  process.exit(1);
}

function run(...args) {
  try {
    execFileSync(
      "dotnet",
      [join(cache, "bin/Release/net8.0/DocExamples.dll"), ...args],
      {
        stdio: "inherit",
      },
    );
  } catch {
    process.exit(1);
  }
}

if (mode === "--verify") {
  run("verify", contracts, target);
} else {
  const output = join(cache, "dotnet.json");
  run("generate", contracts, output);
  const fresh = await format(readFileSync(output, "utf8"), { parser: "json" });
  if (mode !== "--check") {
    writeFileSync(target, fresh);
  } else if (fresh !== readFileSync(target, "utf8")) {
    console.error(
      "contracts/doc-examples/dotnet.json is stale. Run node scripts/doc-examples/dotnet/generate.mjs.",
    );
    process.exit(1);
  }
}
