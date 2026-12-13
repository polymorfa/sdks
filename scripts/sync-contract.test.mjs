import assert from "node:assert/strict";
import { test } from "node:test";
import { SDK_LANGUAGES, extractOperations } from "./check-coverage.mjs";
import { routeOwner } from "./route-tables.mjs";
import {
  assertReconciled,
  foldManifest,
  manifestEntry,
  operationShape,
  reconcileLedger,
} from "./sync-contract.mjs";

const document = (change = {}) => ({
  openapi: "3.1.0",
  paths: {
    "/platform/teams": {
      get: {
        operationId: "listTeams",
        description: change.description ?? "Lists teams.",
        parameters: change.parameters ?? [],
        responses: {
          200: { description: "Teams" },
          ...(change.errors ?? {}),
        },
      },
    },
    ...(change.paths ?? {}),
  },
});
const empty = { openapi: "3.1.0", paths: {} };
const specs = (platform) => ({ messaging: empty, platform });
const covered = { status: "covered", method: "Client.teams.list" };
const ledgerFor = (spec) => ({
  schemaVersion: 2,
  languages: SDK_LANGUAGES,
  operations: extractOperations("platform", spec).map((operation) => ({
    ...operation,
    staleNote: true,
    ...Object.fromEntries(SDK_LANGUAGES.map((name) => [name, { ...covered }])),
  })),
});
const commit = "a".repeat(40);
const reconcile = (next) =>
  reconcileLedger(
    ledgerFor(document()),
    specs(document()),
    specs(next),
    commit,
  );

test("prose and error changes keep coverage but refresh the fingerprint", () => {
  const next = document({
    description: "Returns teams.",
    errors: { 429: { description: "Slow down" } },
  });
  const { ledger, report } = reconcile(next);
  assert.equal(report.refreshed, 1);
  assert.deepEqual(report.changed, []);
  assert.deepEqual(ledger.operations[0].go, covered);
  assert.equal(ledger.sourceCommit, commit);
  assert.equal("staleNote" in ledger.operations[0], false);
  assert.equal(
    ledger.operations[0].fingerprint,
    extractOperations("platform", next)[0].fingerprint,
  );
});

test("a request change downgrades every language", () => {
  const { ledger, report } = reconcile(
    document({
      parameters: [{ name: "q", in: "query", schema: { type: "string" } }],
    }),
  );
  assert.deepEqual(report.changed, ["platform|GET|/platform/teams"]);
  for (const language of SDK_LANGUAGES)
    assert.equal(ledger.operations[0][language].status, "partial");
});

test("added operations are missing and removed operations are listed", () => {
  const next = document({
    paths: {
      "/platform/new": {
        post: { operationId: "createNew", responses: { 201: {} } },
      },
    },
  });
  delete next.paths["/platform/teams"];
  const { ledger, report } = reconcile(next);
  assert.deepEqual(report.added, ["platform|POST|/platform/new"]);
  assert.deepEqual(report.removed, ["platform|GET|/platform/teams"]);
  assert.equal(ledger.operations[0].rust.status, "missing");
});

test("the compared shape follows references and tolerates recursion", () => {
  const spec = {
    components: {
      schemas: {
        Node: {
          type: "object",
          properties: { next: { $ref: "#/components/schemas/Node" } },
        },
      },
    },
  };
  const operation = {
    responses: {
      200: {
        content: {
          "application/json": { schema: { $ref: "#/components/schemas/Node" } },
        },
      },
    },
  };
  const before = operationShape(operation, {}, spec);
  spec.components.schemas.Node.properties.value = { type: "string" };
  assert.notEqual(operationShape(operation, {}, spec), before);
});

test("a language manifest round-trips through the ledger", () => {
  const ledger = ledgerFor(document());
  const manifest = {
    operations: ledger.operations.map((operation) => ({
      ...manifestEntry(operation, "go"),
      sdkMethod: "Client.Teams.List",
      testFile: "teams_test.go",
    })),
  };
  foldManifest(ledger, "go", manifest);
  assert.deepEqual(ledger.operations[0].go, {
    status: "covered",
    method: "Client.Teams.List",
  });
  assert.throws(
    () => foldManifest(ledger, "go", { operations: [] }),
    /no mapping/,
  );
});

test("feature files must match the reconciled list", () => {
  const files = [{ file: "a.json", sha256: "1", sourceCommit: "2" }];
  const record = { sourceCommit: commit, supplements: files };
  assertReconciled({ commit }, record, structuredClone(files));
  assert.throws(() => assertReconciled({ commit: "b" }, record, files));
  assert.throws(() => assertReconciled({ commit }, record, []));
});

test("routes belong to Messaging unless the Platform table lists them", () => {
  const routes = { platform: [["GET", "/platform/projects/{}"]] };
  assert.equal(
    routeOwner(routes, "GET", "/platform/projects/{id}"),
    "platform",
  );
  assert.equal(
    routeOwner(routes, "POST", "/platform/projects/{id}"),
    "messaging",
  );
  assert.equal(
    routeOwner(routes, "GET", "/messaging/connections"),
    "messaging",
  );
});
