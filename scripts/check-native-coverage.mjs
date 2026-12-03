import { checkBusinessAccountModes } from "./check-business-account-modes.mjs";
import { checkSipRegionalEndpoints } from "./check-sip-regional-endpoints.mjs";
import "./check-calls-simultaneous-calls.mjs";
import { checkOfficialRound2 } from "./check-official-round2.mjs";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve, relative, isAbsolute } from "node:path";
import { SDK_LANGUAGES } from "./check-coverage.mjs";
import { checkNativeSupplements } from "./native-supplements.mjs";
import { checkAudienceProfileFilterCoverage } from "./audience-profile-filter-coverage.mjs";
import { checkInteractiveSupplement } from "./interactive-supplement.mjs";

const root = resolve(import.meta.dirname, "..");
const ledger = JSON.parse(
  readFileSync(resolve(root, "contracts/coverage.json")),
);
const requested = process.argv[2];
const languages = requested
  ? [requested]
  : SDK_LANGUAGES.filter((language) => language !== "typescript");
for (const language of languages) {
  assert.ok(
    SDK_LANGUAGES.includes(language) && language !== "typescript",
    "Unknown native language",
  );
  const packageRoot = resolve(root, "packages", language);
  const manifestPath = resolve(packageRoot, "coverage.json");
  if (!existsSync(manifestPath)) {
    assert.equal(
      ledger.operations.filter(
        (operation) => operation[language].status === "covered",
      ).length,
      0,
      `${language} claims coverage without native evidence`,
    );
    continue;
  }
  const manifest = JSON.parse(readFileSync(manifestPath));
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(
    manifest.sourceSdkCommit,
    "e24cb176fc1124f5fe852ff6c77902648fd13b4a",
  );
  assert.ok(Array.isArray(manifest.operations));
  const key = (entry) => `${entry.family}|${entry.method}|${entry.path}`;
  const mappings = new Map();
  for (const entry of manifest.operations) {
    assert.ok(
      !mappings.has(key(entry)),
      `${language} duplicate native mapping`,
    );
    mappings.set(key(entry), entry);
  }
  for (const operation of ledger.operations) {
    const mapping = mappings.get(key(operation));
    assert.ok(mapping, `${language} missing native mapping: ${key(operation)}`);
    assert.equal(
      mapping.status,
      operation[language].status,
      `${language} status differs: ${key(operation)}`,
    );
    if (mapping.status !== "covered") continue;
    assert.equal(
      mapping.sdkMethod,
      operation[language].method,
      `${language} public mapping differs`,
    );
    assert.ok(
      typeof mapping.testFile === "string" && mapping.testFile.length > 0,
      `${language} covered operation lacks a wire test`,
    );
    const testFile = resolve(packageRoot, mapping.testFile);
    const local = relative(packageRoot, testFile);
    assert.ok(
      local && !local.startsWith("..") && !isAbsolute(local),
      "Wire evidence must stay inside the package",
    );
    assert.ok(existsSync(testFile), `${language} wire test does not exist`);
  }
  // Native CI must also execute the tests. A manifest proves attribution only.
  console.log(`${language}: native coverage mapping matches the ledger`);
}
// Integrated supplement operations outside the pinned ledger.
if (!requested) {
  const result = checkNativeSupplements(
    root,
    JSON.parse(
      readFileSync(resolve(root, "contracts/native-campaign-supplements.json")),
    ),
  );
  console.log(
    `native campaign supplements: ${result.operations} operations and ${result.fields} fields mapped in every language`,
  );
}

if (!requested) checkOfficialRound2();

if (!requested) {
  const filters = checkAudienceProfileFilterCoverage(root);
  console.log(
    "audience profile list filters: " +
      filters.filters +
      " query fields attributed in " +
      filters.languages +
      " languages",
  );
}
if (!requested) checkBusinessAccountModes();
if (!requested) checkSipRegionalEndpoints();
const interactive = checkInteractiveSupplement(root);
console.log(
  `Interactive supplement: ${interactive.fields} pinned field groups and ${interactive.wireGroups} wire groups attributed in ${interactive.languages} languages; execution and publication remain separate.`,
);
