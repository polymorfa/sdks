// Generates contracts/doc-examples/go.json from contracts/doc-examples/cases.json.
//
//   node scripts/doc-examples/go/generate.mjs            render, compile, run and write the file
//   node scripts/doc-examples/go/generate.mjs --check    do the same and fail when the file is stale
//   node scripts/doc-examples/go/generate.mjs --verify   compile and run every committed program
//
// Needs Go 1.24 and, on the first run, network access to the Go module proxy.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { format } from "prettier";

const here = import.meta.dirname;
const target = resolve(here, "../../../contracts/doc-examples/go.json");
const mode = process.argv[2];
if (mode && !["--check", "--verify"].includes(mode))
  throw new Error(`Unknown option ${mode}`);

const started = performance.now();
const fresh = resolve(here, "build/result");
mkdirSync(resolve(here, "build"), { recursive: true });
try {
  execFileSync(
    "go",
    [
      "run",
      ".",
      "-out",
      fresh,
      ...(mode === "--verify" ? ["-programs", target] : []),
    ],
    { cwd: here, stdio: "inherit" },
  );
} catch {
  // The generator has already printed the reason.
  process.exit(1);
}
// Go escapes <, > and & in JSON. Writing it again here keeps them readable.
const text = await format(
  JSON.stringify(JSON.parse(readFileSync(fresh, "utf8"))),
  { parser: "json" },
);
const seconds = ((performance.now() - started) / 1000).toFixed(1);
if (!mode) {
  writeFileSync(target, text);
  console.log(`Wrote contracts/doc-examples/go.json in ${seconds} s`);
} else if (text !== readFileSync(target, "utf8")) {
  console.error(
    "contracts/doc-examples/go.json is stale. Run node scripts/doc-examples/go/generate.mjs",
  );
  process.exit(1);
} else {
  console.log(`contracts/doc-examples/go.json is correct (${seconds} s)`);
}
