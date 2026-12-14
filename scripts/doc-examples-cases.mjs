// Builds the request cases that every language generator renders.
//
//   node scripts/doc-examples-cases.mjs            write contracts/doc-examples/cases.json
//   node scripts/doc-examples-cases.mjs --check    fail when it is stale or a request is invalid
//   node scripts/doc-examples-cases.mjs --draft    add a draft for each operation without a request
//
// Inputs, both edited by hand or by a sync:
//   contracts/doc-examples/requests.json   one realistic request per operation
//   contracts/doc-examples/guides.json     the requests the customer guides make
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { format } from "prettier";

const root = resolve(import.meta.dirname, "..");
const read = (path) => JSON.parse(readFileSync(resolve(root, path), "utf8"));
const DIR = "contracts/doc-examples";
const specs = {
  messaging: read("contracts/openapi.messaging.json"),
  platform: read("contracts/openapi.platform.json"),
};
const coverage = read("contracts/coverage.json");
export const covered = coverage.operations.filter(
  (operation) => operation.typescript.status === "covered",
);

const deref = (spec, node) => {
  while (node?.$ref)
    node = node.$ref
      .slice(2)
      .split("/")
      .reduce((value, key) => value[key.replaceAll("~1", "/")], spec);
  return node;
};
/** Merge allOf so a schema's fields can be listed. */
function flatten(spec, schema) {
  const node = deref(spec, schema) ?? {};
  if (!node.allOf) return node;
  return node.allOf
    .map((part) => flatten(spec, part))
    .reduce(
      (merged, part) => ({
        ...merged,
        ...part,
        properties: { ...merged.properties, ...part.properties },
        required: [...(merged.required ?? []), ...(part.required ?? [])],
      }),
      node,
    );
}
const operationOf = (entry) =>
  specs[entry.family].paths[entry.path][entry.method.toLowerCase()];
const parametersOf = (entry) =>
  [
    ...(specs[entry.family].paths[entry.path].parameters ?? []),
    ...(operationOf(entry).parameters ?? []),
  ].map((parameter) => deref(specs[entry.family], parameter));

function draftValue(spec, schema, depth = 0) {
  const node = flatten(spec, schema);
  if (node.example !== undefined) return node.example;
  if (node.const !== undefined) return node.const;
  if (node.default !== undefined && node.default !== null) return node.default;
  if (node.enum) return node.enum[0];
  const branch = node.oneOf?.[0] ?? node.anyOf?.[0];
  if (branch) return draftValue(spec, branch, depth + 1);
  const type = Array.isArray(node.type) ? node.type[0] : node.type;
  if (type === "object" || node.properties)
    return Object.fromEntries(
      (node.required ?? []).map((name) => [
        name,
        draftValue(spec, node.properties?.[name] ?? {}, depth + 1),
      ]),
    );
  if (type === "array")
    return node.minItems ? [draftValue(spec, node.items, depth + 1)] : [];
  if (type === "integer" || type === "number") return node.minimum ?? 1;
  if (type === "boolean") return true;
  if (node.format === "uuid") return "3f2b6c1e-8d47-4a52-9c0b-6f1e2d7a9b35";
  if (node.format === "date-time") return "2027-01-15T09:00:00Z";
  if (node.format === "uri") return "https://example.com";
  return "example";
}

/** Response fields worth printing: what the reader needs next, from the success schema. */
function readable(entry) {
  const spec = specs[entry.family];
  const responses = operationOf(entry).responses;
  const status = Object.keys(responses).find((code) => /^2/.test(code));
  const content = deref(spec, responses[status])?.content ?? {};
  const schema = content["application/json"]?.schema;
  if (!schema) return { status, kind: Object.keys(content)[0] ?? "empty" };
  const envelope = flatten(spec, schema);
  const PREFERRED = [
    "id",
    "name",
    "status",
    "state",
    "url",
    "token",
    "operationId",
    "createdAt",
    "total",
    "count",
    "enabled",
  ];
  const scalars = (node) => {
    const fields = Object.entries(node.properties ?? {})
      .filter(([, value]) => {
        const resolved = flatten(spec, value);
        const types = [resolved.type].flat();
        return (
          !resolved.oneOf &&
          types.some((t) =>
            ["string", "integer", "number", "boolean"].includes(t),
          )
        );
      })
      .map(([name]) => name);
    return [
      ...PREFERRED.filter((name) => fields.includes(name)),
      ...fields.filter(
        (name) =>
          !PREFERRED.includes(name) && (node.required ?? []).includes(name),
      ),
    ].slice(0, 3);
  };
  const base = envelope.properties?.data ? "data" : "";
  const data = base ? flatten(spec, envelope.properties.data) : envelope;
  if ([data.type].flat().includes("array"))
    return {
      status,
      kind: "list",
      at: base,
      fields: scalars(flatten(spec, data.items)),
    };
  const listed = Object.entries(data.properties ?? {}).find(
    ([, value]) =>
      [flatten(spec, value).type].flat().includes("array") &&
      flatten(spec, flatten(spec, value).items).properties,
  );
  if (
    listed &&
    (data.required ?? []).includes(listed[0]) &&
    scalars(data).length < 2
  )
    return {
      status,
      kind: "list",
      at: [base, listed[0]].filter(Boolean).join("."),
      fields: scalars(flatten(spec, flatten(spec, listed[1]).items)),
    };
  return { status, kind: "object", at: base, fields: scalars(data) };
}

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
const convert = (value) => {
  if (Array.isArray(value)) return value.map(convert);
  if (!value || typeof value !== "object") return value;
  const result = Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !["example", "xml", "discriminator"].includes(key))
      .map(([key, item]) => [key, convert(item)]),
  );
  if (result.nullable && result.type)
    result.type = [result.type, "null"].flat();
  delete result.nullable;
  for (const side of ["Minimum", "Maximum"]) {
    const key = `exclusive${side}`,
      bound = side.toLowerCase();
    if (typeof result[key] === "boolean") {
      if (result[key]) {
        result[key] = result[bound];
        delete result[bound];
      } else delete result[key];
    }
  }
  if (
    ["int32", "int64", "float", "double", "binary", "byte"].includes(
      result.format,
    )
  )
    delete result.format;
  return result;
};
const components = Object.fromEntries(
  Object.entries(specs).map(([family, spec]) => [
    family,
    convert(spec.components),
  ]),
);
const PLACEHOLDER = /^\{\{[A-Za-z0-9_]+\}\}$/;
/** A placeholder stands for a value the reader supplies, so it is checked as a valid value of its schema. */
const concrete = (spec, schema, value) => {
  if (typeof value === "string" && PLACEHOLDER.test(value))
    return draftValue(spec, schema ?? {});
  const node = flatten(spec, schema ?? {});
  if (Array.isArray(value))
    return value.map((item) => concrete(spec, node.items, item));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        concrete(
          spec,
          node.properties?.[key] ??
            (node.oneOf ?? node.anyOf ?? [])
              .map((part) => flatten(spec, part))
              .find((part) => part.properties?.[key])?.properties[key],
          item,
        ),
      ]),
    );
  return value;
};
const placeholderPaths = (value, at = "") =>
  typeof value === "string" && PLACEHOLDER.test(value)
    ? [at]
    : value && typeof value === "object"
      ? Object.entries(value).flatMap(([key, item]) =>
          placeholderPaths(item, `${at}/${key}`),
        )
      : [];
/** Guide cURL queries are text; give each value the type its schema names. */
export function typedQuery(entry, query = {}) {
  const spec = specs[entry.family];
  return Object.fromEntries(
    Object.entries(query).map(([name, value]) => {
      const schema = flatten(
        spec,
        parametersOf(entry).find(
          (item) => item.in === "query" && item.name === name,
        )?.schema ?? {},
      );
      const types = [schema.type].flat();
      if (typeof value !== "string" || PLACEHOLDER.test(value))
        return [name, value];
      if (
        types.some((type) => ["integer", "number"].includes(type)) &&
        /^-?\d+(\.\d+)?$/.test(value)
      )
        return [name, Number(value)];
      if (types.includes("boolean") && /^(true|false)$/.test(value))
        return [name, value === "true"];
      return [name, value];
    }),
  );
}
export function problems(entry, request) {
  const spec = specs[entry.family],
    found = [];
  const check = (schema, value, label) => {
    const validate = ajv.compile({
      ...convert(schema),
      components: components[entry.family],
    });
    if (validate(concrete(spec, schema, value))) return;
    // A placeholder has no value yet, so only errors elsewhere count.
    const held = placeholderPaths(value);
    const errors = validate.errors.filter(
      (error) => !held.includes(error.instancePath),
    );
    if (
      errors.length &&
      !(
        held.length &&
        errors.every((error) =>
          ["oneOf", "anyOf", "if"].includes(error.keyword),
        )
      )
    )
      found.push(`${label}: ${ajv.errorsText(errors).slice(0, 400)}`);
  };
  const parameters = parametersOf(entry);
  for (const parameter of parameters.filter((item) => item.in === "query")) {
    if (parameter.required && !(parameter.name in (request.query ?? {})))
      found.push(`missing query ${parameter.name}`);
    if (parameter.name in (request.query ?? {}))
      check(
        parameter.schema,
        request.query[parameter.name],
        `query ${parameter.name}`,
      );
  }
  for (const name of Object.keys(request.query ?? {}))
    if (!parameters.some((item) => item.in === "query" && item.name === name))
      found.push(`unknown query ${name}`);
  const body = deref(spec, operationOf(entry).requestBody);
  const schema = body?.content?.["application/json"]?.schema;
  if (schema && "body" in request) check(schema, request.body, "body");
  else if (schema && body.required) found.push("missing body");
  else if (!schema && "body" in request) found.push("unexpected body");
  return found;
}

function build() {
  const requests = read(`${DIR}/requests.json`);
  const guides = read(`${DIR}/guides.json`);
  const errors = [],
    cases = [];
  const add = (id, entry, source, extra = {}) => {
    const request = { ...source, query: typedQuery(entry, source.query) };
    for (const problem of problems(entry, request))
      errors.push(`${id}: ${problem}`);
    const names = [...entry.path.matchAll(/\{([^{}]+)\}/g)].map(
      (match) => match[1],
    );
    const idempotent = parametersOf(entry).some(
      (item) =>
        item.in === "header" && item.name.toLowerCase() === "idempotency-key",
    );
    const content = Object.keys(
      deref(specs[entry.family], operationOf(entry).requestBody)?.content ?? {},
    );
    cases.push({
      id,
      operationId: entry.operationId,
      family: entry.family,
      method: entry.method,
      path: entry.path,
      summary: operationOf(entry).summary ?? entry.operationId,
      sdk: Object.fromEntries(
        coverage.languages.map((language) => [
          language,
          entry[language].method,
        ]),
      ),
      pathParams: Object.fromEntries(
        names.map((name) => [
          name,
          request.pathParams?.[name] ?? `{{${name}}}`,
        ]),
      ),
      query: request.query ?? {},
      ...("body" in request ? { body: request.body } : {}),
      ...(content.length ? { contentType: content[0] } : {}),
      acceptsIdempotencyKey: idempotent,
      ...(request.idempotencyKey
        ? { idempotencyKey: request.idempotencyKey }
        : {}),
      read: request.read ?? readable(entry),
      ...extra,
    });
  };
  for (const entry of covered) {
    const request = requests[entry.operationId];
    if (!request) {
      errors.push(`${entry.operationId}: no request in requests.json`);
      continue;
    }
    add(entry.operationId, entry, request);
  }
  for (const id of Object.keys(requests))
    if (!covered.some((entry) => entry.operationId === id))
      errors.push(`${id}: not a covered operation`);
  for (const guide of guides) {
    const entry = covered.find(
      (item) => item.operationId === guide.operationId,
    );
    if (!entry) {
      errors.push(`guide ${guide.operationId}: not a covered operation`);
      continue;
    }
    const { operationId, pages, ...request } = guide;
    const hash = createHash("sha256")
      .update(JSON.stringify([operationId, request]))
      .digest("hex")
      .slice(0, 10);
    add(`${operationId}--${hash}`, entry, request, { pages });
  }
  return { cases, errors };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  if (process.argv.includes("--draft")) {
    const requests = read(`${DIR}/requests.json`);
    for (const entry of covered) {
      if (requests[entry.operationId]) continue;
      const spec = specs[entry.family];
      const query = Object.fromEntries(
        parametersOf(entry)
          .filter((item) => item.in === "query" && item.required)
          .map((item) => [
            item.name,
            item.example ?? draftValue(spec, item.schema),
          ]),
      );
      const body = deref(spec, operationOf(entry).requestBody);
      const schema = body?.content?.["application/json"]?.schema;
      requests[entry.operationId] = {
        ...(Object.keys(query).length ? { query } : {}),
        ...(schema ? { body: draftValue(spec, schema) } : {}),
      };
    }
    const sorted = Object.fromEntries(
      Object.entries(requests).sort(([a], [b]) => a.localeCompare(b)),
    );
    writeFileSync(
      resolve(root, `${DIR}/requests.json`),
      await format(JSON.stringify(sorted), { parser: "json" }),
    );
  }
  const { cases, errors } = build();
  const output = await format(JSON.stringify(cases), { parser: "json" });
  if (errors.length) console.error(errors.join("\n"));
  if (process.argv.includes("--check")) {
    if (readFileSync(resolve(root, `${DIR}/cases.json`), "utf8") !== output) {
      console.error("cases.json is stale");
      process.exitCode = 1;
    }
  } else writeFileSync(resolve(root, `${DIR}/cases.json`), output);
  if (errors.length) process.exitCode = 1;
  console.log(`${cases.length} cases, ${errors.length} problems`);
}
