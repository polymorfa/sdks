import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { checkSipRegionalEndpoints } from "./check-sip-regional-endpoints.mjs";

const root = resolve(import.meta.dirname, "..");
const read = (file) => readFileSync(resolve(root, file), "utf8");
function run(edit = () => {}, evidence = (_file, source) => source) {
  const cache = new Map();
  const json = (file) => {
    if (!cache.has(file)) cache.set(file, JSON.parse(read(file)));
    return cache.get(file);
  };
  edit(json);
  return () =>
    checkSipRegionalEndpoints({
      json,
      text: (file) => evidence(file, read(file)),
    });
}
const pin = "contracts/sip-regional-endpoints.json";
const inventory = "contracts/native-sip-regional-endpoints.json";
const schemas = (json) => json(pin).sources.platform.components.schemas;

test("accepts the committed pin and six-language attribution", () => {
  assert.doesNotThrow(run());
});

test("fails when the pinned response loses a region or the union", () => {
  assert.throws(
    run((json) => {
      schemas(json).PlatformAccessSipRegionalEndpoints.required = ["eu"];
    }),
  );
  assert.throws(
    run(
      (json) =>
        delete schemas(json).PlatformAccessSipEndpoint.discriminator.mapping
          .sip_not_hosted,
    ),
  );
  assert.throws(
    run((json) => {
      schemas(json).PlatformAccessGetSipEndpointResponse.properties.data.$ref =
        "#/components/schemas/PlatformAccessSipEndpoint";
    }),
  );
});

test("fails when the pin is released or moves to another commit", () => {
  assert.throws(run((json) => (json(pin).published = true)));
  assert.throws(run((json) => (json(pin).commit = "b".repeat(40))));
  assert.throws(run((json) => (json(inventory).baselineUnchanged = false)));
  assert.throws(
    run(
      (json) =>
        delete json(pin).sources.platform.components.securitySchemes.ApiKeyAuth,
    ),
    /lacks security scheme ApiKeyAuth/,
  );
});

test("fails when a language loses its attribution or evidence", () => {
  assert.throws(
    run((json) => delete json(inventory).operations[0].languages.php),
  );
  assert.throws(
    run((json) => {
      json(inventory).operations[0].languages.go.method = "TeamClient.Other";
    }),
  );
  assert.throws(
    run(undefined, (file, source) =>
      file === "packages/rust/tests/sip.rs"
        ? source.replaceAll("invalid_response", "x")
        : source,
    ),
  );
  assert.throws(
    run(undefined, (file, source) =>
      file === "packages/python/tests/test_sip.py"
        ? source.replaceAll("sip-br.example", "x")
        : source,
    ),
  );
  assert.throws(
    run(undefined, (file, source) =>
      file === "packages/dotnet/src/Polymorfa.Sdk/SipTrunks.cs"
        ? source.replaceAll("SipRegionalEndpoints", "X")
        : source,
    ),
  );
});

test("fails when a ledger stops registering the supplement", () => {
  assert.throws(
    run(
      (json) =>
        delete json("contracts/coverage.json").supplements.sipRegionalEndpoints,
    ),
  );
  assert.throws(
    run(
      (json) =>
        delete json("packages/go/coverage.json").supplements
          .sipRegionalEndpoints,
    ),
  );
});

test("fails once the baseline already carries regional endpoints", () => {
  assert.throws(
    run((json) => {
      json(
        "contracts/openapi.platform.json",
      ).components.schemas.PlatformAccessSipRegionalEndpoints = {};
    }),
    /reconcile this supplement/,
  );
});
