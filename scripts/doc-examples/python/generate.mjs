// Writes contracts/doc-examples/python.json.
//
//   node scripts/doc-examples/python/generate.mjs            write the file
//   node scripts/doc-examples/python/generate.mjs --check    fail when it is stale
//   node scripts/doc-examples/python/generate.mjs --verify   check and run every program
//
// The published package is installed into a virtual environment in .cache/.
// Set PYTHON to choose the interpreter. It needs Python 3.10 or newer.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import {
  contractRequest,
  contractText,
  differences,
  finish,
  readCases,
  runValues,
  testCredential,
  withPlaceholders,
} from "../typescript/cases.mjs";
import { install as installTypescript } from "../typescript/install.mjs";
import { nounFor } from "../typescript/naming.mjs";
import { usesProject } from "../typescript/render.mjs";
import { responseFor } from "../typescript/responses.mjs";
import { loadSdk } from "../typescript/sdk.mjs";
import { eventStream } from "../typescript/server.mjs";

const here = import.meta.dirname;
const cache = resolve(here, ".cache");
const environment = resolve(cache, "venv");
const python = resolve(environment, "bin/python");

function install() {
  const requirements = readFileSync(resolve(here, "requirements.txt"), "utf8");
  const stamp = resolve(cache, "installed-requirements.txt");
  if (existsSync(stamp) && readFileSync(stamp, "utf8") === requirements) return;
  mkdirSync(cache, { recursive: true });
  rmSync(environment, { recursive: true, force: true });
  const run = (command, ...values) =>
    execFileSync(command, values, { stdio: ["ignore", "ignore", "inherit"] });
  run(process.env.PYTHON ?? "python3", "-m", "venv", environment);
  run(python, "-m", "pip", "install", "-qr", resolve(here, "requirements.txt"));
  writeFileSync(stamp, requirements);
}

install();
const flags = new Set(process.argv.slice(2));
// The API spec leaves some responses undescribed. The types of the TypeScript
// package fill those in, so both languages read the same responses.
const sdk = loadSdk(installTypescript());
const cases = readCases().map((example) => {
  const response = responseFor(sdk, example, usesProject(sdk, example));
  const values = runValues(`${JSON.stringify(example)}{{POLYMORFA_API_KEY}}`);
  if (example.sdk.python.startsWith("AsyncBridgeClient."))
    values.set("{{POLYMORFA_API_KEY}}", testCredential("pmfa_pt_"));
  return {
    ...example,
    noun: nounFor(example.sdk.typescript),
    values: [...values],
    response:
      response.type === "text/event-stream"
        ? { ...response, body: eventStream() }
        : response,
  };
});

const started = performance.now();
const input = resolve(cache, "cases.json");
const output = resolve(cache, "results.json");
writeFileSync(input, JSON.stringify(cases));
execFileSync(python, [resolve(here, "programs.py"), input, output], {
  stdio: ["ignore", "inherit", "inherit"],
});
const { results, omitted, checkProblems } = JSON.parse(
  readFileSync(output, "utf8"),
);

for (const problem of checkProblems) console.error(problem);
let failed = 0;
const examples = [];
for (const example of cases) {
  const result = results[example.id];
  if (!result) continue;
  const { code, replaced, requests, problems } = result;
  let request;
  if (requests.length !== 1)
    problems.push(`sent ${requests.length} requests instead of 1`);
  else {
    const sent = withPlaceholders(requests[0], example.values);
    problems.push(...differences(example, sent, replaced));
    request = contractRequest(example, sent);
  }
  if (!result.output.trim()) problems.push("printed nothing");
  if (problems.length) {
    failed += 1;
    console.error(`${example.id}: ${problems.join("; ")}`);
  }
  examples.push([example.id, { code, request }]);
}
const seconds = ((performance.now() - started) / 1000).toFixed(1);
console.log(
  `${examples.length} programs, ${checkProblems.length} type and lint errors, ${failed} failed runs, ${Object.keys(omitted).length} omitted, ${seconds}s`,
);
if (checkProblems.length || failed) process.exitCode = 1;

const contents = await contractText(
  {
    language: "python",
    package: "polymorfa-sdk",
    version: "0.1.0",
    install: "pip install polymorfa-sdk==0.1.0",
  },
  examples,
  Object.entries(omitted),
);
if (!process.exitCode)
  finish("python", contents, flags.has("--check") || flags.has("--verify"));
