import { test } from "node:test";
import assert from "node:assert/strict";
import { extractSipRegionalContract } from "./sync-sip-regional-endpoints.mjs";

const sha = "a".repeat(40);
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
function fixture() {
  return {
    paths: {
      "/platform/sip/endpoint": {
        get: {
          operationId: "getSipEndpoint",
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
});
