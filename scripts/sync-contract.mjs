// Repins the SDK contract to one commit on the API repository's main branch.
//
//   node scripts/sync-contract.mjs --api <polymorfa checkout> [--commit <sha>]
//   node scripts/sync-contract.mjs --fold
//   node scripts/sync-contract.mjs --check
//
// A sync writes the two specifications, contracts/source.json, the coverage
// ledgers, contracts/reconciliation.json and every language's route table.
// Operations whose shape changed are listed and downgraded to `partial` until a
// person updates each language. TypeScript coverage is edited in the ledger.
// Every other language owns packages/<language>/coverage.json, and `--fold`
// copies those files into the ledger. `--check` verifies the committed files agree
// with each other and needs no API checkout.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import {
  SDK_LANGUAGES,
  compareCoverage,
  extractOperations,
} from "./check-coverage.mjs";
import {
  platformRoutes,
  renderRouteFixture,
  renderRouteTables,
  routeOwner,
} from "./route-tables.mjs";

const root = resolve(import.meta.dirname, "..");
const FAMILIES = {
  messaging: "apps/api/docs/openapi.json",
  platform: "apps/api/docs/openapi.management.json",
};
const ROUTE_SOURCE = "packages/route-ownership/client-targets.gen.ts";
const NATIVE = SDK_LANGUAGES.filter((language) => language !== "typescript");

const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const at = (path) => join(root, path);
const readJson = (path) => JSON.parse(readFileSync(at(path), "utf8"));
const writeJson = (path, value) =>
  writeFileSync(at(path), `${JSON.stringify(value, null, 2)}\n`);
const format = () =>
  execFileSync(
    process.execPath,
    [
      at("node_modules/prettier/bin/prettier.cjs"),
      "--write",
      "--log-level=warn",
      "contracts/*.json",
      "packages/*/coverage.json",
    ],
    { cwd: root, stdio: "inherit" },
  );
const key = (entry) => `${entry.family}|${entry.method}|${entry.path}`;

/** The shape a typed client depends on: no prose, examples or error codes. */
export function operationShape(operation, pathItem, document) {
  const visit = (value, ancestors) => {
    if (Array.isArray(value))
      return value.map((item) => visit(item, ancestors));
    if (value === null || typeof value !== "object") return value;
    if (typeof value.$ref === "string") {
      if (ancestors.has(value.$ref)) return { $ref: value.$ref };
      const target = value.$ref
        .slice(2)
        .split("/")
        .reduce(
          (node, part) =>
            node?.[part.replaceAll("~1", "/").replaceAll("~0", "~")],
          document,
        );
      assert.ok(target, `Unresolved reference ${value.$ref}`);
      return visit(target, new Set([...ancestors, value.$ref]));
    }
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .filter(
          (name) =>
            !(
              ["description", "summary", "title"].includes(name) &&
              typeof value[name] === "string"
            ) && !["example", "examples"].includes(name),
        )
        .map((name) => [name, visit(value[name], ancestors)]),
    );
  };
  const responses = Object.fromEntries(
    Object.entries(operation.responses ?? {}).filter(([status]) =>
      /^[23]/.test(status),
    ),
  );
  return JSON.stringify(
    visit(
      {
        parameters: [
          ...(pathItem.parameters ?? []),
          ...(operation.parameters ?? []),
        ],
        requestBody: operation.requestBody ?? null,
        responses,
        deprecated: operation.deprecated ?? false,
      },
      new Set(),
    ),
  );
}

/** Reconcile a schemaVersion 2 ledger with new specifications. */
export function reconcileLedger(ledger, previous, next, commit) {
  const report = { added: [], removed: [], changed: [], refreshed: 0 };
  const before = new Map(ledger.operations.map((entry) => [key(entry), entry]));
  const operations = [];
  for (const family of Object.keys(FAMILIES))
    for (const operation of extractOperations(family, next[family])) {
      const existing = before.get(key(operation));
      before.delete(key(operation));
      const method = operation.method.toLowerCase();
      const item = next[family].paths[operation.path];
      if (!existing) {
        report.added.push(key(operation));
        const coverage = {
          status: "missing",
          reason: `Added by API commit ${commit.slice(0, 10)}.`,
          milestone: "contract-sync",
        };
        operations.push({
          ...operation,
          ...Object.fromEntries(
            SDK_LANGUAGES.map((language) => [language, { ...coverage }]),
          ),
        });
        continue;
      }
      const entry = {
        ...operation,
        ...Object.fromEntries(
          SDK_LANGUAGES.map((language) => [language, existing[language]]),
        ),
      };
      if (existing.fingerprint !== operation.fingerprint) {
        const old = previous[family].paths[operation.path];
        const unchanged =
          old?.[method] &&
          operationShape(old[method], old, previous[family]) ===
            operationShape(item[method], item, next[family]);
        if (unchanged) report.refreshed += 1;
        else {
          report.changed.push(key(operation));
          for (const language of SDK_LANGUAGES)
            if (entry[language].status === "covered")
              entry[language] = {
                status: "partial",
                method: entry[language].method,
                reason: `Shape changed at API commit ${commit.slice(0, 10)}.`,
                milestone: "contract-sync",
              };
        }
      }
      operations.push(entry);
    }
  report.removed = [...before.keys()];
  return {
    ledger: { ...ledger, sourceCommit: commit, operations },
    report,
  };
}

/** A language manifest row for one ledger operation. */
export function manifestEntry(operation, language, existing) {
  const { status, method, reason, milestone } = operation[language];
  const { family, method: verb, path } = operation;
  return {
    family,
    method: verb,
    path,
    status,
    ...(method ? { sdkMethod: method } : {}),
    ...(existing?.testFile ? { testFile: existing.testFile } : {}),
    ...(reason ? { reason } : {}),
    ...(milestone ? { milestone } : {}),
  };
}

/** Copy one language's manifest into the ledger. */
export function foldManifest(ledger, language, manifest) {
  const rows = new Map(manifest.operations.map((op) => [key(op), op]));
  assert.equal(rows.size, manifest.operations.length, "Duplicate operation");
  for (const operation of ledger.operations) {
    const row = rows.get(key(operation));
    assert.ok(row, `${language}: no mapping for ${key(operation)}`);
    rows.delete(key(operation));
    operation[language] = {
      status: row.status,
      ...(row.sdkMethod ? { method: row.sdkMethod } : {}),
      ...(row.status === "covered"
        ? {}
        : {
            reason: row.reason,
            ...(row.milestone ? { milestone: row.milestone } : {}),
          }),
    };
  }
  assert.equal(
    rows.size,
    0,
    `${language}: not in the contract: ${[...rows.keys()]}`,
  );
  return ledger;
}

function fold() {
  const ledger = readJson("contracts/coverage.json");
  for (const language of NATIVE)
    foldManifest(
      ledger,
      language,
      readJson(`packages/${language}/coverage.json`),
    );
  writeJson("contracts/coverage.json", ledger);
  format();
}

export function supplementFiles(directory = at("contracts")) {
  return readdirSync(directory)
    .filter(
      (name) =>
        name.endsWith(".json") &&
        ![
          "source.json",
          "coverage.json",
          "reconciliation.json",
          "routes.json",
        ].includes(name) &&
        !name.startsWith("openapi.") &&
        !name.startsWith("doc-snippets"),
    )
    .sort()
    .flatMap((name) => {
      const bytes = readFileSync(join(directory, name));
      const value = JSON.parse(bytes);
      const commit =
        value.commit ?? value.sourceCommit ?? value.candidateSource?.commit;
      return (value.repository ?? value.candidateSource?.repository) && commit
        ? [{ file: name, sha256: sha256(bytes), sourceCommit: commit }]
        : [];
    });
}

/**
 * Every feature supplement must come from history the pinned commit contains.
 * The release gate reads the committed result.
 */
export function assertReconciled(source, reconciliation, files) {
  assert.equal(
    reconciliation.sourceCommit,
    source.commit,
    "Feature supplements have not been reconciled with the pinned API commit",
  );
  assert.ok(
    isDeepStrictEqual(reconciliation.supplements, files),
    "A feature supplement changed after it was reconciled. Run scripts/sync-contract.mjs.",
  );
}

function check() {
  const source = readJson("contracts/source.json");
  const specs = {};
  for (const [family, entry] of Object.entries(source.contracts)) {
    const bytes = readFileSync(at(entry.snapshotPath));
    assert.equal(
      sha256(bytes),
      entry.sha256,
      `${family} snapshot hash differs`,
    );
    specs[family] = JSON.parse(bytes);
  }
  const ledger = readJson("contracts/coverage.json");
  assert.equal(ledger.sourceCommit, source.commit);
  compareCoverage(
    Object.keys(FAMILIES).flatMap((family) =>
      extractOperations(family, specs[family]),
    ),
    ledger,
    true,
  );
  assertReconciled(
    source,
    readJson("contracts/reconciliation.json"),
    supplementFiles(),
  );
  const folded = structuredClone(ledger);
  for (const language of NATIVE)
    foldManifest(
      folded,
      language,
      readJson(`packages/${language}/coverage.json`),
    );
  assert.ok(
    isDeepStrictEqual(ledger, folded),
    "The ledger differs from a language manifest. Run scripts/sync-contract.mjs --fold.",
  );
  const routes = readJson("contracts/routes.json");
  assert.equal(routes.sourceCommit, source.commit);
  for (const [path, text] of [
    ...Object.entries(renderRouteTables(routes)),
    [
      "contracts/fixtures/regional-routing.v1.json",
      renderRouteFixture(routes, ledger.operations),
    ],
  ])
    assert.equal(
      readFileSync(at(path), "utf8"),
      text,
      `${path} is stale. Run scripts/sync-contract.mjs.`,
    );
  console.log(
    `contract ${source.commit.slice(0, 10)}: specifications, ledger, supplements and route tables agree`,
  );
}

function sync({ api, commit }) {
  const git = (...args) =>
    execFileSync("git", ["-C", api, ...args], {
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
    });
  const sha = git("rev-parse", `${commit ?? "origin/main"}^{commit}`).trim();
  const contains = (ancestor, descendant) => {
    try {
      execFileSync(
        "git",
        ["-C", api, "merge-base", "--is-ancestor", ancestor, descendant],
        { stdio: "pipe" },
      );
      return true;
    } catch {
      return false;
    }
  };
  assert.ok(
    contains(sha, "origin/main"),
    "The contract must come from a commit on the API repository's main branch",
  );

  const previous = Object.fromEntries(
    Object.keys(FAMILIES).map((family) => [
      family,
      readJson(`contracts/openapi.${family}.json`),
    ]),
  );
  const next = {};
  const contracts = {};
  for (const [family, sourcePath] of Object.entries(FAMILIES)) {
    const text = git("show", `${sha}:${sourcePath}`);
    next[family] = JSON.parse(text);
    const snapshotPath = `contracts/openapi.${family}.json`;
    writeFileSync(at(snapshotPath), text);
    contracts[family] = { sourcePath, snapshotPath, sha256: sha256(text) };
  }
  writeJson("contracts/source.json", {
    repository: "polymorfa/polymorfa",
    commit: sha,
    branch: "main",
    note: "Merged API source. Nightly and stable publication also require a matching staging or production acceptance receipt for this commit.",
    contracts,
  });

  const { ledger, report } = reconcileLedger(
    readJson("contracts/coverage.json"),
    previous,
    next,
    sha,
  );
  writeJson("contracts/coverage.json", ledger);
  for (const language of NATIVE) {
    const path = `packages/${language}/coverage.json`;
    if (!existsSync(at(path))) continue;
    const manifest = readJson(path);
    const mapped = new Map(manifest.operations.map((op) => [key(op), op]));
    manifest.operations = ledger.operations.map((operation) =>
      manifestEntry(operation, language, mapped.get(key(operation))),
    );
    writeJson(path, manifest);
  }

  const supplements = supplementFiles();
  for (const { file, sourceCommit } of supplements)
    assert.ok(
      contains(sourceCommit, sha),
      `${file} pins ${sourceCommit}, which ${sha} does not contain`,
    );
  writeJson("contracts/reconciliation.json", {
    sourceCommit: sha,
    note: "Every listed supplement's source commit is an ancestor of sourceCommit.",
    supplements,
  });

  const routeSource = git("show", `${sha}:${ROUTE_SOURCE}`);
  const routes = {
    sourceCommit: sha,
    sourcePath: ROUTE_SOURCE,
    sourceSha256: sha256(routeSource),
    platform: platformRoutes(routeSource),
  };
  for (const operation of ledger.operations)
    assert.ok(routeOwner(routes, operation.method, operation.path));
  writeJson("contracts/routes.json", routes);
  for (const [path, text] of Object.entries(renderRouteTables(routes)))
    writeFileSync(at(path), text);
  writeFileSync(
    at("contracts/fixtures/regional-routing.v1.json"),
    renderRouteFixture(routes, ledger.operations),
  );

  format();
  console.log(`Pinned ${sha}`);
  console.log(`${report.refreshed} operations changed only in prose or errors`);
  for (const name of ["added", "removed", "changed"])
    console.log(
      `${report[name].length} ${name}${report[name].map((row) => `\n  ${row}`).join("")}`,
    );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const value = (flag) => {
    const index = process.argv.indexOf(flag);
    return index === -1 ? undefined : process.argv[index + 1];
  };
  if (process.argv.includes("--check")) check();
  else if (process.argv.includes("--fold")) fold();
  else {
    const api = value("--api");
    assert.ok(api, "Usage: sync-contract --api <checkout> [--commit <sha>]");
    sync({ api: resolve(api), commit: value("--commit") });
  }
}
