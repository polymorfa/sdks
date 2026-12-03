// Source attribution only. Native execution, package publication and API
// deployment are separate gates.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(import.meta.dirname, "..");
const readJson = (file) =>
  JSON.parse(readFileSync(resolve(root, file), "utf8"));
const readText = (file) => readFileSync(resolve(root, file), "utf8");
const languages = ["typescript", "go", "python", "php", "rust", "dotnet"];
const commit = "14425b5e17027ded6ab17fb49d65ffb6c6477cea";
const schemaRef = (name) => `#/components/schemas/${name}`;

export function checkSipRegionalEndpoints({
  json = readJson,
  text = readText,
} = {}) {
  const pin = json("contracts/sip-regional-endpoints.json");
  const inventory = json("contracts/native-sip-regional-endpoints.json");
  assert.equal(pin.repository, "polymorfa/polymorfa");
  assert.equal(pin.commit, commit);
  assert.equal(pin.published, false, "The regional SIP pin is held");
  assert.equal(pin.releaseStatus, "source-only");
  assert.deepEqual(Object.keys(pin.sources), ["platform"]);
  const platform = pin.sources.platform;
  assert.equal(platform.sourcePath, "apps/api/docs/openapi.management.json");
  assert.match(platform.sourceSha256, /^[a-f0-9]{64}$/);
  assert.equal(inventory.schemaVersion, 1);
  assert.equal(inventory.sourceCommit, pin.commit);
  assert.equal(inventory.pin, "contracts/sip-regional-endpoints.json");
  assert.equal(inventory.published, false);
  assert.equal(inventory.baselineUnchanged, true);

  const schemas = platform.components.schemas;
  const regional = schemas.PlatformAccessSipRegionalEndpoints;
  assert.deepEqual(regional?.required, ["eu", "br"]);
  for (const region of ["eu", "br"])
    assert.equal(
      regional.properties[region]?.$ref,
      schemaRef("PlatformAccessSipEndpoint"),
      `${region} must be one SIP endpoint`,
    );
  assert.deepEqual(
    schemas.PlatformAccessSipEndpoint.discriminator.mapping,
    {
      hosted: schemaRef("PlatformAccessSipEndpointHosted"),
      sip_not_hosted: schemaRef("PlatformAccessSipEndpointNotHosted"),
    },
    "Each region keeps the hosted or sip_not_hosted union",
  );
  assert.equal(
    schemas.PlatformAccessGetSipEndpointResponse.properties.data.$ref,
    schemaRef("PlatformAccessSipRegionalEndpoints"),
  );

  // The global baseline still has the single-endpoint shape this supplement
  // replaces. Reconcile both when the baseline moves to an accepted source.
  const baseline = json("contracts/openapi.platform.json");
  assert.equal(
    baseline.components.schemas.PlatformAccessSipRegionalEndpoints,
    undefined,
    "The baseline now has regional SIP endpoints; reconcile this supplement",
  );

  assert.equal(inventory.operations.length, 1);
  const [operation] = inventory.operations;
  assert.equal(operation.operationId, "getSipEndpoint");
  assert.equal(operation.method, "GET");
  assert.equal(operation.path, "/platform/sip/endpoint");
  assert.equal(operation.responseSchema, "PlatformAccessSipRegionalEndpoints");
  assert.deepEqual(operation.regions, regional.required);
  const pinned = platform.paths[operation.path]?.get;
  assert.equal(pinned?.operationId, operation.operationId);
  assert.ok(pinned.security?.length, "The pinned operation lost its security");
  for (const requirement of pinned.security)
    for (const name of Object.keys(requirement))
      assert.ok(
        platform.components.securitySchemes?.[name],
        `The pin lacks security scheme ${name}`,
      );
  assert.equal(
    pinned.responses["200"].content["application/json"].schema.$ref,
    schemaRef("PlatformAccessGetSipEndpointResponse"),
  );
  const ledgerRow = json("contracts/coverage.json").operations.find(
    (row) => row.operationId === operation.operationId,
  );
  assert.ok(ledgerRow, "The SIP endpoint ledger row is missing");
  assert.deepEqual(
    Object.keys(operation.languages).sort(),
    [...languages].sort(),
  );
  for (const language of languages) {
    const entry = operation.languages[language];
    assert.equal(
      entry.method,
      ledgerRow[language].method,
      `${language} method differs from the ledger`,
    );
    assert.equal(ledgerRow[language].status, "covered");
    assert.ok(
      text(`packages/${language}/${entry.source}`).includes(entry.type),
      `${language} does not define ${entry.type}`,
    );
    const test = text(`packages/${language}/${entry.test}`);
    for (const needle of ["sip/endpoint", "sip_not_hosted", "sip-br.example"])
      assert.ok(
        test.includes(needle),
        `${language} wire fixture lacks ${needle}`,
      );
    assert.equal(typeof entry.refusesMissingRegion, "boolean");
    if (entry.refusesMissingRegion)
      assert.ok(
        test.includes("invalid_response"),
        `${language} does not test a response without both regions`,
      );
    if (language !== "typescript")
      assert.equal(
        json(`packages/${language}/coverage.json`).supplements
          .sipRegionalEndpoints?.language,
        language,
      );
  }
  assert.equal(
    json("contracts/coverage.json").supplements.sipRegionalEndpoints?.inventory,
    "contracts/native-sip-regional-endpoints.json",
  );
  console.log(
    "Regional SIP supplement: getSipEndpoint returns eu and br endpoints in six SDKs; baseline unchanged.",
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  checkSipRegionalEndpoints();
