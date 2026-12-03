import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extractSipRegionalContract,
  readSipRegionalSource,
} from "./sync-sip-regional-endpoints.mjs";

const sha = "a".repeat(40);
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
function fixture() {
  return {
    paths: {
      "/platform/sip/endpoint": {
        get: {
          operationId: "getSipEndpoint",
          security: [{ ApiKeyAuth: [] }],
          responses: {
            200: {
              content: { "application/json": { schema: ref("Response") } },
            },
          },
        },
      },
      "/platform/sip-trunks": { get: { operationId: "listSipTrunks" } },
    },
    components: {
      schemas: {
        Response: { properties: { data: ref("Regional") } },
        Regional: {
          required: ["eu", "br"],
          properties: { eu: ref("Endpoint"), br: ref("Endpoint") },
        },
        Endpoint: { oneOf: [ref("Regional")] },
        Unrelated: { type: "string" },
      },
      securitySchemes: {
        ApiKeyAuth: { type: "apiKey", in: "header", name: "x-api-key" },
        ConsoleSession: { type: "http", scheme: "bearer" },
      },
    },
  };
}

test("projects only the SIP endpoint operation and its references", () => {
  const contract = extractSipRegionalContract(JSON.stringify(fixture()), sha);
  const platform = contract.sources.platform;
  assert.deepEqual(Object.keys(platform.paths), ["/platform/sip/endpoint"]);
  assert.deepEqual(Object.keys(platform.components.schemas), [
    "Response",
    "Regional",
    "Endpoint",
  ]);
  assert.deepEqual(Object.keys(platform.components.securitySchemes), [
    "ApiKeyAuth",
  ]);
  assert.equal(contract.commit, sha);
  assert.equal(contract.published, false);
  assert.equal(contract.releaseStatus, "source-only");
  assert.equal(platform.sourcePath, "apps/api/docs/openapi.management.json");
  assert.match(platform.sourceSha256, /^[a-f0-9]{64}$/);
});

test("fails closed on a missing operation, reference or commit", () => {
  const missing = fixture();
  delete missing.paths["/platform/sip/endpoint"];
  assert.throws(() => extractSipRegionalContract(JSON.stringify(missing), sha));
  const dangling = fixture();
  delete dangling.components.schemas.Endpoint;
  assert.throws(() =>
    extractSipRegionalContract(JSON.stringify(dangling), sha),
  );
  assert.throws(() =>
    extractSipRegionalContract(JSON.stringify(fixture()), "main"),
  );
  const unsecured = fixture();
  delete unsecured.components.securitySchemes.ApiKeyAuth;
  assert.throws(
    () => extractSipRegionalContract(JSON.stringify(unsecured), sha),
    /Missing security scheme ApiKeyAuth/,
  );
});

test("refuses the single-endpoint baseline shape", () => {
  const baseline = fixture();
  baseline.components.schemas.Response.properties.data = {
    oneOf: [ref("Endpoint")],
  };
  assert.throws(
    () => extractSipRegionalContract(JSON.stringify(baseline), sha),
    /required eu endpoint/,
  );
  const euOnly = fixture();
  euOnly.components.schemas.Regional.required = ["eu"];
  assert.throws(
    () => extractSipRegionalContract(JSON.stringify(euOnly), sha),
    /required br endpoint/,
  );
});

test("reads the spec only from a commit object", () => {
  const calls = [];
  const git = (type) => (args) => {
    calls.push(args);
    return args.includes("cat-file") ? `${type}\n` : "{}";
  };
  assert.throws(
    () => readSipRegionalSource("api", sha, git("tree")),
    /must name a commit object/,
  );
  assert.equal(calls.length, 1, "a tree SHA never reaches git show");
  assert.equal(readSipRegionalSource("api", sha, git("commit")), "{}");
  assert.deepEqual(calls.at(-1), [
    "-C",
    "api",
    "show",
    `${sha}:apps/api/docs/openapi.management.json`,
  ]);
  assert.throws(() => readSipRegionalSource("api", "main", git("commit")));
});
