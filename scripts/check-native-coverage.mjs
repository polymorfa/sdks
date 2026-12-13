// Checks that every operation the ledger calls covered has a public method in
// that language's source and a wire test that calls it. Native CI runs the
// tests; this check only proves the mapping.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { SDK_LANGUAGES } from "./check-coverage.mjs";

const SOURCES = {
  go: ["", ".go"],
  python: ["src", ".py"],
  php: ["src", ".php"],
  rust: ["src", ".rs"],
  dotnet: ["src", ".cs"],
};
const SKIP = new Set(["node_modules", "vendor", "target", "bin", "obj"]);

function sourceText(directory, extension) {
  return readdirSync(directory)
    .flatMap((name) => {
      if (SKIP.has(name)) return [];
      const path = join(directory, name);
      if (statSync(path).isDirectory()) return [sourceText(path, extension)];
      return path.endsWith(extension) && !path.endsWith("_test.go")
        ? [readFileSync(path, "utf8")]
        : [];
    })
    .join("\n");
}

/** The final identifier of a mapped method, such as `getFrequencyCap`. */
export function methodToken(sdkMethod) {
  const token = sdkMethod
    .split(/(?:[.:()]|->)+/)
    .filter(Boolean)
    .at(-1);
  assert.ok(token && /^[A-Za-z_][A-Za-z0-9_]*$/.test(token), sdkMethod);
  return token;
}

const key = (entry) => `${entry.family}|${entry.method}|${entry.path}`;

export function nativeCoverageProblems(root, language, ledger) {
  const packageRoot = resolve(root, "packages", language);
  const manifest = JSON.parse(
    readFileSync(resolve(packageRoot, "coverage.json"), "utf8"),
  );
  assert.equal(manifest.schemaVersion, 1);
  const problems = [];
  const mappings = new Map();
  for (const entry of manifest.operations) {
    if (mappings.has(key(entry))) problems.push(`duplicate ${key(entry)}`);
    mappings.set(key(entry), entry);
  }
  const [directory, extension] = SOURCES[language];
  const corpus = sourceText(resolve(packageRoot, directory), extension);
  const tests = new Map();
  for (const operation of ledger.operations) {
    const name = `${operation.operationId} (${operation.method} ${operation.path})`;
    const mapping = mappings.get(key(operation));
    mappings.delete(key(operation));
    if (!mapping) {
      problems.push(`${name}: no mapping`);
      continue;
    }
    if (mapping.status !== operation[language].status) {
      problems.push(
        `${name}: manifest says ${mapping.status}, ledger says ${operation[language].status}`,
      );
      continue;
    }
    if (mapping.status !== "covered") continue;
    if (mapping.sdkMethod !== operation[language].method)
      problems.push(`${name}: public method differs from the ledger`);
    const token = methodToken(mapping.sdkMethod);
    if (!corpus.includes(token))
      problems.push(`${name}: source has no ${token}`);
    const file = resolve(packageRoot, mapping.testFile ?? "");
    const local = relative(packageRoot, file);
    if (!local || local.startsWith("..") || isAbsolute(local)) {
      problems.push(`${name}: wire test must be inside the package`);
      continue;
    }
    if (!tests.has(file))
      tests.set(file, existsSync(file) ? readFileSync(file, "utf8") : "");
    if (!tests.get(file).includes(token))
      problems.push(`${name}: ${mapping.testFile} does not call ${token}`);
  }
  for (const stale of mappings.keys())
    problems.push(`${stale}: not in the contract`);
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const root = resolve(import.meta.dirname, "..");
  const ledger = JSON.parse(
    readFileSync(resolve(root, "contracts/coverage.json"), "utf8"),
  );
  const requested = process.argv[2];
  assert.ok(
    !requested || (requested in SOURCES && SDK_LANGUAGES.includes(requested)),
    "Unknown native language",
  );
  let failed = false;
  for (const language of requested ? [requested] : Object.keys(SOURCES)) {
    const problems = nativeCoverageProblems(root, language, ledger);
    if (problems.length === 0) {
      console.log(`${language}: every covered operation has source and a test`);
      continue;
    }
    failed = true;
    console.error(`${language}: ${problems.length} problems`);
    for (const problem of problems) console.error(`  ${problem}`);
  }
  if (failed) process.exitCode = 1;
}
