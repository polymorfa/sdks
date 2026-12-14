// Writes contracts/doc-examples/typescript.json.
//
//   node scripts/doc-examples/typescript/generate.mjs            write the file
//   node scripts/doc-examples/typescript/generate.mjs --check    fail when it is stale
//   node scripts/doc-examples/typescript/generate.mjs --verify   compile and run every program
//
// The published package is installed from the lockfile in this folder into
// .cache/, never into the repository's node_modules.
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";

const here = import.meta.dirname;
const cache = resolve(here, ".cache");

function install() {
  const lock = readFileSync(resolve(here, "package-lock.json"), "utf8");
  const stamp = resolve(cache, "installed-lock.json");
  if (existsSync(stamp) && readFileSync(stamp, "utf8") === lock) return;
  mkdirSync(cache, { recursive: true });
  for (const name of ["package.json", "package-lock.json"])
    copyFileSync(resolve(here, name), resolve(cache, name));
  execFileSync("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd: cache,
    stdio: ["ignore", "ignore", "inherit"],
  });
  writeFileSync(stamp, lock);
}

install();
const { contractText, finish, readCases } = await import("./cases.mjs");
const { Unsupported, render } = await import("./render.mjs");
const { loadSdk } = await import("./sdk.mjs");
const { verify } = await import("./verify.mjs");

const flags = new Set(process.argv.slice(2));
const sdk = loadSdk(cache);
const programs = [];
const omitted = [];
for (const example of readCases()) {
  try {
    programs.push({ id: example.id, example, ...(await render(sdk, example)) });
  } catch (error) {
    if (!(error instanceof Unsupported))
      throw new Error(example.id, { cause: error });
    omitted.push([example.id, error.message]);
  }
}

// Every mode runs the programs, because the file records what each one sent.
const started = performance.now();
const { compileProblems, results } = await verify(sdk, programs, cache);
for (const problem of compileProblems) console.error(problem);
let failed = 0;
for (const [id, { problems }] of results)
  if (problems.length) {
    failed += 1;
    console.error(`${id}: ${problems.join("; ")}`);
  }
const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(
  `${results.size} programs, ${compileProblems.length} type errors, ${failed} failed runs, ${omitted.length} omitted, ${seconds}s`,
);
if (compileProblems.length || failed) process.exitCode = 1;

const contents = await contractText(
  {
    language: "typescript",
    package: "@polymorfa/sdk",
    version: "0.1.0",
    install: "npm install @polymorfa/sdk@0.1.0",
  },
  programs.map(({ id, code }) => [
    id,
    { code, request: results.get(id).request },
  ]),
  omitted,
);
if (!process.exitCode)
  finish("typescript", contents, flags.has("--check") || flags.has("--verify"));
