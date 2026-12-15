// Builds one success response for each operation from the API specs, so a
// program has something to read when it runs against the recording server.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../../..");
const spec = (family) =>
  JSON.parse(
    readFileSync(resolve(root, `contracts/openapi.${family}.json`), "utf8"),
  );
const specs = { messaging: spec("messaging"), platform: spec("platform") };

const FORMATS = {
  uuid: "3f2b6c1e-8d47-4a52-9c0b-6f1e2d7a9b35",
  "date-time": "2027-01-15T09:00:00Z",
  date: "2027-01-15",
  uri: "https://example.com/resource",
  url: "https://example.com/resource",
  email: "ada@example.com",
  byte: "ZXhhbXBsZQ==",
};
const PATTERNS = [
  "+15551234567",
  "15551234567",
  "a".repeat(64),
  "A".repeat(43) + "=",
  "A".repeat(43),
  "3f2b6c1e-8d47-4a52-9c0b-6f1e2d7a9b35",
  "12",
  "12.50",
  "US",
  "en_US",
  "en",
  "USD",
  "2027-01-15",
  "2027-01-15T09:00:00Z",
  "2027-01-15T09:00:00.000Z",
  "2026-09-22",
  "example",
  "EXAMPLE",
  "example.com",
  "https://example.com/resource",
  "/v/example",
  "sha256:" + "a".repeat(64),
];

function deref(document, node) {
  while (node?.$ref)
    node = node.$ref
      .slice(2)
      .split("/")
      .reduce((value, key) => value[key.replaceAll("~1", "/")], document);
  return node;
}

function merged(document, schema) {
  const node = deref(document, schema) ?? {};
  if (!node.allOf) return node;
  return node.allOf
    .map((part) => merged(document, part))
    .reduce(
      (all, part) => ({
        ...all,
        ...part,
        properties: { ...all.properties, ...part.properties },
      }),
      { ...node, allOf: undefined },
    );
}

/** Stands for a value that the spec leaves undescribed. */
const UNTYPED = Symbol("untyped");

const isNull = (document, schema) => merged(document, schema).type === "null";

function sample(document, schema, name = "", depth = 0) {
  const node = merged(document, schema);
  if (/cursor$/i.test(name) && [node.type].flat().includes("null")) return null;
  if (node.const !== undefined) return node.const;
  if (node.example !== undefined) return node.example;
  if (node.enum) return node.enum.find((value) => value !== null) ?? null;
  const branches = node.oneOf ?? node.anyOf;
  if (branches) {
    const branch = branches.find((part) => !isNull(document, part));
    const value = sample(document, branch, name, depth);
    if (!node.properties) return value;
    return { ...objectSample(document, node, depth), ...value };
  }
  const type = [node.type].flat().find((value) => value !== "null");
  if (type === "array")
    return depth > 9
      ? []
      : Array.from({ length: Math.max(node.minItems ?? 1, 1) }, () =>
          sample(document, node.items ?? {}, name, depth + 1),
        );
  if (type === "object" && !node.properties) return UNTYPED;
  if (type === "object" || node.properties)
    return objectSample(document, node, depth);
  if (type === "integer" || type === "number")
    return Math.max(node.minimum ?? 1, 1);
  if (type === "boolean") return true;
  if (type === "string") {
    if (FORMATS[node.format]) return FORMATS[node.format];
    if (node.pattern) {
      const pattern = new RegExp(node.pattern);
      const match = PATTERNS.find((value) => pattern.test(value));
      if (match) return match;
    }
    return `${name || "value"}_1`.padEnd(node.minLength ?? 0, "0");
  }
  return UNTYPED;
}

function objectSample(document, node, depth) {
  const properties = Object.entries(node.properties ?? {}).filter(
    ([name]) => depth < 8 || node.required?.includes(name),
  );
  return Object.fromEntries(
    properties.map(([name, value]) => [
      name,
      sample(document, value, name, depth + 1),
    ]),
  );
}

/** Takes the values that the spec leaves undescribed from the package's types. */
function described(sdk, value, type) {
  if (value === UNTYPED) return type ? sdk.sample(type) : {};
  if (Array.isArray(value))
    return value.map((item) => described(sdk, item, type && sdk.element(type)));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [
        name,
        described(sdk, item, type && sdk.property(type, name)),
      ]),
    );
  return value;
}

/** Marks every list as complete, so no program asks for a second page. */
function lastPage(value) {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(lastPage);
  const result = Object.fromEntries(
    Object.entries(value).map(([name, item]) => [name, lastPage(item)]),
  );
  if ("hasMore" in result) {
    result.hasMore = false;
    for (const name of ["nextCursor", "nextOffset"])
      if (name in result) result[name] = null;
    if ("highWatermark" in result) result.highWatermark = "41";
  }
  return result;
}

/** The success status, content type and body for one case. */
export function responseFor(sdk, example, isProject) {
  const { family, path, method, query, read, sdk: names } = example;
  const document = specs[family];
  const { responses } = document.paths[path][method.toLowerCase()];
  const status = Object.keys(responses).find((code) => code.startsWith("2"));
  const content = deref(document, responses[status])?.content ?? {};
  const type = Object.keys(content)[0];
  if (!type) return { status: Number(status), type: null, body: "" };
  if (type.includes("json")) {
    const methodInfo = sdk.method(names.typescript, isProject);
    const rawSample = sample(document, content[type].schema);
    const value = methodInfo
      ? described(sdk, rawSample, sdk.property(methodInfo.result, "data"))
      : rawSample;
    // The spec leaves the items of some lists undescribed.
    if (
      read.kind === "list" &&
      read.at === "data" &&
      !Object.keys(value.data ?? {}).length
    )
      value.data = [{ id: FORMATS.uuid, name: "example" }];
    // A step has different fields for each `kind`, which the spec gives in prose.
    if (value.data?.definition?.nodes)
      value.data.definition.nodes = [{ id: "start", edges: [] }];
    return {
      status: Number(status),
      type,
      body: JSON.stringify(lastPage(value)),
    };
  }
  if (path.endsWith("/analytics/metrics")) {
    const isOpen = query.format === "openmetrics";
    return {
      status: Number(status),
      type: isOpen ? "application/openmetrics-text" : "text/plain",
      body: `# TYPE polymorfa_analytics_enabled gauge\npolymorfa_analytics_enabled 1\n${isOpen ? "# EOF\n" : ""}`,
    };
  }
  if (type === "text/event-stream")
    return { status: Number(status), type, body: "" };
  return {
    status: Number(status),
    type: type === "*/*" ? "image/jpeg" : type,
    body: "example\n",
  };
}
