import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import {
  validateAcceptance,
  releaseVersion,
  assertCompleteCoverage,
  expectedContract,
  publishedProvenance,
} from "./release-gate.mjs";
import { supplementFiles } from "./sync-contract.mjs";
const expected = {
  sourceSha: "a".repeat(40),
  apiVersion: "2026-09-22",
  environment: "staging",
  contracts: {
    messaging: {
      sourcePath: "apps/api/docs/openapi.json",
      sha256: "b".repeat(64),
    },
    platform: {
      sourcePath: "apps/api/docs/openapi.management.json",
      sha256: "c".repeat(64),
    },
  },
};
const receipt = {
  ...expected,
  schemaVersion: 1,
  repository: "polymorfa/polymorfa",
  result: "passed",
  scenarios: [{ result: "passed" }],
  deployment: { commit: expected.sourceSha, status: "finished" },
  acceptedAt: "2026-10-04T02:00:00Z",
  runUrl: "https://github.com/polymorfa/polymorfa/actions/runs/123",
};
test("nightly requires exact staging acceptance; stable requires production", () => {
  assert.equal(validateAcceptance(receipt, expected), receipt);
  for (const delta of [
    { environment: "production" },
    { sourceSha: "d".repeat(40) },
    { apiVersion: "2026-09-23" },
    { contracts: {} },
  ])
    assert.throws(() => validateAcceptance({ ...receipt, ...delta }, expected));
  assert.throws(() =>
    validateAcceptance(receipt, { ...expected, environment: "production" }),
  );
});
test("source merge and health are insufficient without actual passed scenarios", () => {
  for (const delta of [
    { result: "failed" },
    { scenarios: [] },
    { scenarios: [{ result: "failed" }] },
    { deployment: { commit: "d".repeat(40), status: "finished" } },
    { runUrl: "https://example.com/untrusted" },
  ])
    assert.throws(() => validateAcceptance({ ...receipt, ...delta }, expected));
});
test("nightly timestamp changes package version without changing API contract date", () => {
  assert.equal(
    releaseVersion(
      "nightly",
      undefined,
      "0.1.0",
      new Date("2026-10-04T02:00:00Z"),
    ),
    "0.1.0-dev.20261004020000",
  );
  assert.equal(receipt.apiVersion, "2026-09-22");
  assert.equal(releaseVersion("stable", "0.1.0", "0.1.0"), "0.1.0");
  for (const version of ["0.1.0-dev.1", "2026-09-22", "01.1.0", ""])
    assert.throws(() => releaseVersion("stable", version, "0.1.0"));
  assert.throws(() => releaseVersion("nightly", "0.1.0", "0.1.0"));
});

test("stable refuses incomplete coverage in any language and names the gap", () => {
  const operation = (go) => ({
    operationId: "listStickers",
    typescript: { status: "covered", method: "stickers.list" },
    go,
  });
  const ledger = (go) => ({
    languages: ["typescript", "go"],
    operations: [operation(go)],
  });
  assertCompleteCoverage(
    ledger({ status: "covered", method: "Stickers.List" }),
  );
  assertCompleteCoverage(ledger({ status: "excluded", reason: "Console" }));
  for (const status of ["missing", "partial"])
    assert.throws(
      () => assertCompleteCoverage(ledger({ status })),
      /listStickers \(go\)/,
    );
});

test("preview records an unreconciled source while nightly and stable refuse it", async (t) => {
  const parent = join(
    homedir(),
    ".polymorfa-agent-work",
    "sdk-release-gate-tests",
  );
  mkdirSync(parent, { recursive: true });
  const fixture = mkdtempSync(join(parent, "reconcile-"));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  for (const directory of ["scripts", "contracts", "packages/typescript/src"])
    mkdirSync(join(fixture, directory), { recursive: true });
  for (const file of [
    "scripts/release-gate.mjs",
    "scripts/release-policy.mjs",
    "scripts/check-coverage.mjs",
    "scripts/route-tables.mjs",
    "scripts/sync-contract.mjs",
    "packages/typescript/src/version.ts",
    "contracts/openapi.messaging.json",
    "contracts/openapi.platform.json",
    "contracts/request-logs.json",
  ])
    copyFileSync(new URL(`../${file}`, import.meta.url), join(fixture, file));
  const read = (name) =>
    JSON.parse(readFileSync(new URL(`../contracts/${name}`, import.meta.url)));
  const write = (name, value) =>
    writeFileSync(join(fixture, "contracts", name), JSON.stringify(value));
  const source = { ...read("source.json"), branch: "main" };
  const ledger = read("coverage.json");
  for (const operation of ledger.operations)
    for (const language of ledger.languages)
      if (["missing", "partial"].includes(operation[language].status))
        operation[language] = { status: "covered", method: "fixture" };
  const reconciliation = {
    ...read("reconciliation.json"),
    supplements: supplementFiles(join(fixture, "contracts")),
  };
  const reset = () => {
    write("source.json", source);
    write("coverage.json", ledger);
    write("reconciliation.json", reconciliation);
  };
  reset();
  const gate = await import(
    pathToFileURL(join(fixture, "scripts/release-gate.mjs")).href
  );
  for (const channel of ["preview", "nightly", "stable"])
    assert.equal(gate.expectedContract(channel).sourceSha, source.commit);

  const refuses = (channels, pattern) => {
    assert.equal(gate.expectedContract("preview").sourceSha, source.commit);
    for (const channel of channels)
      assert.throws(() => gate.expectedContract(channel), pattern);
    reset();
  };
  write("source.json", { ...source, branch: "dev" });
  refuses(["nightly", "stable"], /main branch/);
  write("reconciliation.json", {
    ...reconciliation,
    sourceCommit: "e".repeat(40),
  });
  refuses(["nightly", "stable"], /not been reconciled/);
  write("reconciliation.json", { ...reconciliation, supplements: [] });
  refuses(["nightly", "stable"], /changed after it was reconciled/);
  const incomplete = structuredClone(ledger);
  incomplete.operations[0].go = { status: "missing" };
  write("coverage.json", incomplete);
  assert.equal(gate.expectedContract("nightly").sourceSha, source.commit);
  refuses(["stable"], /complete coverage/);
});

test("published npm provenance leaves the release output untouched", async (t) => {
  const scratch = join(homedir(), ".polymorfa-agent-work", "npm-release-tests");
  mkdirSync(scratch, { recursive: true });
  const fixture = mkdtempSync(join(scratch, "published-provenance-"));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));

  const output = join(fixture, "release");
  mkdirSync(output);
  mkdirSync(join(fixture, "package", "dist"), { recursive: true });
  const provenance = {
    packageVersion: "0.1.0-preview.20261116213644",
    repository: "polymorfa/sdks",
  };
  writeFileSync(
    join(fixture, "package", "dist", "release-contract.json"),
    JSON.stringify(provenance),
  );
  const archive = execFileSync("tar", ["-czf", "-", "-C", fixture, "package"]);
  const tarball = "https://registry.npmjs.org/@polymorfa/sdk/-/sdk.tgz";
  const metadata = "https://registry.npmjs.org/@polymorfa%2fsdk/preview";
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url) === tarball) return new Response(archive);
    assert.equal(String(url), metadata);
    return Response.json({
      version: provenance.packageVersion,
      dist: {
        tarball,
        integrity: `sha512-${createHash("sha512").update(archive).digest("base64")}`,
      },
    });
  });

  assert.deepEqual(await publishedProvenance("preview", output), provenance);
  assert.deepEqual(readdirSync(output), []);
});
