import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { build, isSecret } from "./doc-examples-cases.mjs";

const DIR = resolve(import.meta.dirname, "../contracts/doc-examples");
const text = (name) => readFileSync(resolve(DIR, name), "utf8");
const requests = JSON.parse(text("requests.json"));
const guides = JSON.parse(text("guides.json"));
const variants = JSON.parse(text("console.json"));
const { cases, errors } = build();

const PLACEHOLDER = /^\{\{[A-Za-z0-9_]+\}\}$/;
const ID_PLACEHOLDER = /^\{\{([a-z]\w*)?[iI]d\d*\}\}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Every value in a request with the keys that lead to it. */
function leaves(value, path = []) {
  return value && typeof value === "object"
    ? Object.entries(value).flatMap(([key, item]) =>
        leaves(item, [...path, key]),
      )
    : [{ path, value }];
}
const inputs = ({ pathParams, query, body, idempotencyKey }) => ({
  pathParams,
  query,
  body,
  idempotencyKey,
});
const all = [
  ...Object.entries(requests).map(([id, request]) => [id, request]),
  ...variants.map((variant) => [variant.id, variant]),
  ...guides.map((guide) => [`guide ${guide.operationId}`, guide]),
];

/** Values a draft leaves behind instead of a real one. */
export const bareExamples = (request) =>
  leaves(inputs(request))
    .filter(
      ({ value }) =>
        typeof value === "string" &&
        /^(an? )?(example|string)s?( (text|value|name|message))?\.?$/i.test(
          value.trim(),
        ),
    )
    .map(({ path }) => path.join("."));

/** A body of placeholders tells the reader nothing, unless it only refers to existing things. */
export function isPlaceholderOnly(body) {
  const values = leaves(body)
    .map(({ value }) => value)
    .filter((value) => value !== undefined);
  return (
    values.length > 0 &&
    values.every((value) => PLACEHOLDER.test(value)) &&
    !values.every((value) => ID_PLACEHOLDER.test(value))
  );
}

/** The same ID twice in one list, or one literal UUID standing for two different things. */
export function duplicateIds(request) {
  const found = [];
  const visit = (value, path) => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      const ids = value.filter(
        (item) =>
          typeof item === "string" &&
          (PLACEHOLDER.test(item) || UUID.test(item)),
      );
      if (new Set(ids).size !== ids.length) found.push(path.join("."));
      const named = value.map((item) => item?.id).filter(Boolean);
      if (new Set(named).size !== named.length)
        found.push(`${path.join(".")}.id`);
    }
    for (const [key, item] of Object.entries(value))
      visit(item, [...path, key]);
  };
  visit(inputs(request), []);
  const uses = new Map();
  for (const { path, value } of leaves(inputs(request)))
    if (UUID.test(value)) {
      const name = path.filter((key) => !/^\d+$/.test(key)).at(-1);
      if (uses.has(value) && uses.get(value) !== name)
        found.push(`${uses.get(value)} and ${name}`);
      uses.set(value, name);
    }
  return found;
}

/** Keys written twice in a JSON object: the parser would silently keep the last one. */
export function duplicateKeys(json) {
  const keys = [...json.matchAll(/^ {2}"([^"]+)":/gm)].map((match) => match[1]);
  return keys.filter((key, index) => keys.indexOf(key) !== index);
}

/** Bodies that have no other field to show: the schema asks for exactly this reference or proof. */
const REFERENCE_ONLY = new Set([
  "confirmPasskey",
  "getBusinessOrder",
  "joinGroup",
  "submitPasskeyAssertion",
]);

test("the checks catch the mistakes they are for", () => {
  assert.deepEqual(
    bareExamples({ body: { name: "example", url: "https://example.com" } }),
    ["body.name"],
  );
  assert.deepEqual(
    bareExamples({ body: { text: "For example, order 7" } }),
    [],
  );
  assert.ok(isPlaceholderOnly({ token: "{{orderToken}}" }));
  assert.ok(!isPlaceholderOnly({ webhookId: "{{webhookId}}" }));
  assert.ok(!isPlaceholderOnly({ name: "Orders", key: "{{apiKey}}" }));
  assert.deepEqual(
    duplicateIds({ body: { ids: ["{{projectId}}", "{{projectId}}"] } }),
    ["body.ids"],
  );
  const id = "00000000-0000-4000-8000-000000000001";
  assert.deepEqual(duplicateIds({ body: { projectId: id, teamId: id } }), [
    "projectId and teamId",
  ]);
  assert.deepEqual(duplicateKeys('{\n  "a": 1,\n  "b": 2,\n  "a": 3\n}'), [
    "a",
  ]);
  assert.ok(isSecret("secret") && isSecret("signingSecret"));
  assert.ok(!isSecret("secretMetadata.version"));
});

test("every request fits the contract", () => {
  assert.deepEqual(errors, []);
});

test("no request keeps a draft value", () => {
  for (const [id, request] of all)
    assert.deepEqual(bareExamples(request), [], id);
});

test("no body is only placeholders", () => {
  const found = all
    .filter(
      ([id, request]) =>
        !REFERENCE_ONLY.has(id) && isPlaceholderOnly(request.body),
    )
    .map(([id]) => id);
  assert.deepEqual(found, []);
});

test("no ID is used twice", () => {
  assert.deepEqual(duplicateKeys(text("requests.json")), []);
  const ids = cases.map((item) => item.id);
  assert.deepEqual(
    ids.filter((id, index) => ids.indexOf(id) !== index),
    [],
  );
  for (const [id, request] of all)
    assert.deepEqual(duplicateIds(request), [], id);
});

test("a program reads a few fields and never a secret", () => {
  for (const { id, read } of cases) {
    assert.ok((read.fields ?? []).length <= 6, `${id} reads too many fields`);
    assert.deepEqual((read.fields ?? []).filter(isSecret), [], id);
  }
});

test("every language has a program or a reason for each case", () => {
  const ids = cases.map(({ id }) => id).sort();
  for (const language of [
    "typescript",
    "python",
    "go",
    "php",
    "dotnet",
    "rust",
  ]) {
    const { examples, omitted } = JSON.parse(text(`${language}.json`));
    const listed = [...Object.keys(examples), ...Object.keys(omitted)].sort();
    assert.deepEqual(listed, ids, language);
  }
});
