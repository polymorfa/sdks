// Builds the request cases that every language generator renders.
//
//   node scripts/doc-examples-cases.mjs            write contracts/doc-examples/cases.json
//   node scripts/doc-examples-cases.mjs --check    fail when it is stale or a request is invalid
//   node scripts/doc-examples-cases.mjs --draft    add a draft for each operation without a request
//
// Inputs, both edited by hand or by a sync:
//   contracts/doc-examples/requests.json   one realistic request per operation
//   contracts/doc-examples/guides.json     the requests the customer guides make
//   contracts/doc-examples/console.json    requests the Console shows for one specific action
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

/** Values a program must not print, whatever the response calls them. */
export const SECRET =
  /secret|password|credential|signature|(^|[a-z])tokens?$|^ticket$|(private|media|api|encryption|signing|stream)key|uploadurl|^wsurl$|base64|b64/i;
/** What is safe to read about a secret: which one it is and how long it lasts. */
const ABOUT_SECRET =
  /\.(id|version|prefix|createdAt|expiresAt|previousValidUntil)$/;
export const isSecret = (field) =>
  SECRET.test(field) && !ABOUT_SECRET.test(field);
const PREFERRED = [
  "id",
  "name",
  "subject",
  "status",
  "state",
  "url",
  "phoneNumber",
  "phone",
  "connection",
  "type",
  "kind",
  "category",
  "enabled",
  "revision",
  "version",
  "operationId",
  "total",
  "count",
  "createdAt",
  "expiresAt",
  "updatedAt",
];
const PAGING =
  /^(next|previous|prev)?_?cursor$|^has(More|Next)|^success$|^total$|^limit$/i;
const typesOf = (node) => [node.type].flat();
const isScalar = (node) =>
  !node.oneOf &&
  (node.enum !== undefined ||
    node.const !== undefined ||
    typesOf(node).some((type) =>
      ["string", "integer", "number", "boolean"].includes(type),
    ));
const isArray = (node) => typesOf(node).includes("array");
/** The contract names the value but says nothing about its type or its fields. */
const isUntyped = (node) =>
  node &&
  !typesOf(node).some(Boolean) &&
  !["properties", "items", "oneOf", "anyOf", "enum", "const"].some(
    (key) => key in node,
  );
const propertiesOf = (spec, node) =>
  Object.entries(node?.properties ?? {}).map(([name, value]) => [
    name,
    flatten(spec, value),
  ]);

/** Up to four scalar fields: the preferred names first, then the required ones. */
function scalars(spec, node) {
  const fields = propertiesOf(spec, node)
    .filter(
      ([name, value]) =>
        isScalar(value) && !value.deprecated && !SECRET.test(name),
    )
    .map(([name]) => name)
    .filter((name, _, all) => name !== "success" || all.length <= 2);
  return [
    ...PREFERRED.filter((name) => fields.includes(name)),
    ...fields.filter(
      (name) =>
        !PREFERRED.includes(name) && (node.required ?? []).includes(name),
    ),
    ...fields.filter(
      (name) =>
        !PREFERRED.includes(name) && !(node.required ?? []).includes(name),
    ),
  ].slice(0, 4);
}
/** The schema a dotted path names, starting at the response root. */
function schemaAt(spec, root, path) {
  return path
    .split(".")
    .filter(Boolean)
    .reduce((node, name) => {
      for (const part of [node, ...(node?.oneOf ?? []), ...(node?.anyOf ?? [])])
        if (flatten(spec, part).properties?.[name])
          return flatten(spec, flatten(spec, part).properties[name]);
      return undefined;
    }, root);
}
/** Where the next page's cursor is, from the response root. */
function cursorAt(spec, envelope, at) {
  const places = ["", "page", "pagination", at.split(".")[0]];
  for (const place of [...new Set(places)])
    for (const name of ["nextCursor", "next", "cursors.after"]) {
      const path = [place, name].filter(Boolean).join(".");
      const found = schemaAt(spec, envelope, path);
      if (found && isScalar(found)) return path;
    }
  return undefined;
}
function responseOf(entry) {
  const spec = specs[entry.family];
  const responses = operationOf(entry).responses;
  const status = Object.keys(responses).find((code) => /^2/.test(code));
  const content = deref(spec, responses[status])?.content ?? {};
  return {
    spec,
    status,
    content,
    schema: content["application/json"]?.schema,
  };
}

/** Response fields worth printing: what the reader needs next, from the success schema. */
function readable(entry) {
  const { spec, status, content, schema } = responseOf(entry);
  if (!schema) return { status, kind: Object.keys(content)[0] ?? "empty" };
  const envelope = flatten(spec, schema);
  const list = (at, node) => {
    const next = cursorAt(spec, envelope, at);
    return {
      status,
      kind: "list",
      at,
      fields: scalars(spec, flatten(spec, node.items)),
      ...(next ? { next } : {}),
    };
  };
  const base = envelope.properties?.data ? "data" : "";
  const data = base ? flatten(spec, envelope.properties.data) : envelope;
  if (isArray(data)) return list(base, data);
  // Some Platform lists only say that `data` holds a value.
  if (isUntyped(data) && /^list[A-Z]/.test(entry.operationId))
    return list(base, {});
  // A list is an object whose only purpose is to carry one array of records: the
  // operation says so, or nothing but paging fields stands beside the array.
  const arrays = propertiesOf(spec, data).filter(
    ([, value]) =>
      isArray(value) && flatten(spec, flatten(spec, value).items).properties,
  );
  const beside = propertiesOf(spec, data).filter(
    ([name, value]) => isScalar(value) && !PAGING.test(name),
  );
  if (
    arrays.length &&
    (/^(list|search)[A-Z]/.test(entry.operationId) || !beside.length)
  )
    return list([base, arrays[0][0]].filter(Boolean).join("."), arrays[0][1]);
  return { status, kind: "object", at: base, fields: scalars(spec, data) };
}
/** The detected fields with the request's own choices on top, checked against the schema. */
function readOf(entry, override, report) {
  const result = { ...readable(entry), ...override };
  if (result.next === null) delete result.next;
  if (!("fields" in result)) return result;
  const { spec, schema } = responseOf(entry);
  const root = flatten(spec, schema);
  const found = schemaAt(spec, root, result.at);
  const node =
    result.kind === "list" ? flatten(spec, found?.items ?? {}) : found;
  if (
    result.kind === "list" &&
    !(found && (isArray(found) || isUntyped(found)))
  )
    report(`read: ${result.at || "the response"} is not a list`);
  for (const field of result.fields) {
    const value = schemaAt(spec, node, field);
    if (!value) report(`read: the response has no field ${field}`);
    else if (!isScalar(value)) report(`read: ${field} is not a single value`);
    if (isSecret(field)) report(`read: ${field} looks like a secret`);
  }
  if (result.next && !schemaAt(spec, root, result.next))
    report(`read: the response has no field ${result.next}`);
  return result;
}
/** `{id}` after `/campaigns/` is a campaign ID, so the placeholder says so. */
function placeholderName(path, name) {
  if (name === "group") return "groupId";
  if (name === "conversation") return "conversationId";
  if (name !== "id") return name;
  const parts = path.split("/");
  const owner = parts[parts.indexOf("{id}") - 1];
  const singular = owner.replace(/s$/, "");
  return `${singular.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())}Id`;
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
/** Values that fit the patterns the contract puts on IDs, names and hashes. */
const SAMPLES = [
  "739182640518203",
  "+12025550123",
  "ql_0c1d8f2a3b4c5d6e7f80",
  "order_ready",
  "ORDER_READY",
  `${"A".repeat(43)}=`,
  "a".repeat(64),
  "WXYZ-2345",
];
const PLACEHOLDER = /^\{\{[A-Za-z0-9_]+\}\}$/;
/** A placeholder stands for a value the reader supplies, so it is checked as a valid value of its schema. */
const concrete = (spec, schema, value) => {
  const node = flatten(spec, schema ?? {});
  if (typeof value === "string" && PLACEHOLDER.test(value))
    // Two placeholders are two IDs, so a list of distinct IDs stays distinct.
    return (
      (node.format === "uuid" &&
        `00000000-0000-4000-8000-${createHash("sha256").update(value).digest("hex").slice(0, 12)}`) ||
      (node.pattern &&
        SAMPLES.find((sample) => new RegExp(node.pattern, "u").test(sample))) ||
      draftValue(spec, node)
    );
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
  for (const [name, value] of Object.entries(request.pathParams ?? {})) {
    const parameter = parameters.find(
      (item) => item.in === "path" && item.name === name,
    );
    if (!parameter) found.push(`unknown path parameter ${name}`);
    // A value with a placeholder inside it is only complete once the reader fills it in.
    else if (!String(value).includes("{{"))
      check(
        parameter.schema,
        /^\d+$/.test(value) &&
          typesOf(flatten(spec, parameter.schema)).includes("integer")
          ? Number(value)
          : value,
        `path ${name}`,
      );
  }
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

export function build() {
  const requests = read(`${DIR}/requests.json`);
  const guides = read(`${DIR}/guides.json`);
  const variants = read(`${DIR}/console.json`);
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
          request.pathParams?.[name] ??
            `{{${placeholderName(entry.path, name)}}}`,
        ]),
      ),
      query: request.query ?? {},
      ...("body" in request ? { body: request.body } : {}),
      ...(content.length ? { contentType: content[0] } : {}),
      acceptsIdempotencyKey: idempotent,
      ...(request.idempotencyKey
        ? { idempotencyKey: request.idempotencyKey }
        : {}),
      read: readOf(
        entry,
        request.read ?? requests[entry.operationId]?.read,
        (problem) => errors.push(`${id}: ${problem}`),
      ),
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
  for (const { id, operationId, ...request } of variants) {
    const entry = covered.find((item) => item.operationId === operationId);
    if (entry) add(id, entry, request);
    else errors.push(`console ${id}: not a covered operation`);
  }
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
