// Builds the response the recording server returns, from the API contract rather than the SDK,
// so a program also proves that the SDK reads what the API documents.

/** A value the contract does not describe. The SDK's own type stands in for it. */
const UNTYPED = Symbol("untyped");

export const deref = (spec, node) => {
  while (node?.$ref)
    node = node.$ref
      .slice(2)
      .split("/")
      .reduce((value, key) => value[key.replaceAll("~1", "/")], spec);
  return node;
};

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

const FORMATS = {
  uuid: "3f2b6c1e-8d47-4a52-9c0b-6f1e2d7a9b35",
  "date-time": "2027-01-15T09:00:00Z",
  date: "2027-01-15",
  uri: "https://example.com/file",
  email: "ana@example.com",
  byte: "AAAA",
};

function text(node, name, known) {
  if (name === "projectId") return known.projectId;
  if (node.format && FORMATS[node.format]) return FORMATS[node.format];
  if (node.pattern) {
    const pattern = new RegExp(node.pattern);
    const found = [
      "1",
      "0",
      "+15550001111",
      "15550001111",
      "en_US",
      "a".repeat(64),
      "A".repeat(43),
      `${"A".repeat(43)}=`,
      "AAAA",
      "2027-01-15T09:00:00.000Z",
      "2027-01",
      FORMATS.uuid,
      "15550001111@s.whatsapp.net",
      "sha256:" + "a".repeat(64),
    ].find((value) => pattern.test(value));
    if (found) return found;
  }
  if (/phone/i.test(name)) return "+15550001111";
  if (/At$/.test(name)) return FORMATS["date-time"];
  const value = `${name || "text"}-1`;
  return value.slice(0, node.maxLength ?? value.length);
}

export function sample(spec, schema, known, name = "", depth = 0) {
  const node = flatten(spec, schema);
  if (node.const !== undefined) return node.const;
  if (node.enum) return node.enum.find((value) => value !== null) ?? null;
  const branches = node.oneOf ?? node.anyOf;
  if (branches) {
    const branch =
      branches.find((part) => {
        const { type, enum: values } = flatten(spec, part);
        return type !== "null" && !values?.every((value) => value === null);
      }) ?? branches[0];
    const value = sample(spec, branch, known, name, depth);
    if (!node.properties || typeof value !== "object") return value;
    return {
      ...sample(
        spec,
        { ...node, oneOf: undefined, anyOf: undefined },
        known,
        name,
        depth,
      ),
      ...value,
    };
  }
  if (node.type && [node.type].flat().every((item) => item === "null"))
    return null;
  const type =
    [node.type].flat().find((item) => item && item !== "null") ??
    (node.properties ? "object" : undefined);
  switch (type) {
    case "object": {
      const required = new Set(node.required ?? []);
      if (!node.properties && typeof node.additionalProperties !== "object")
        return UNTYPED;
      const entries = Object.entries(node.properties ?? {})
        .filter(([key]) => required.has(key) || depth < 6)
        .map(([key, value]) => [
          key,
          sample(spec, value, known, key, depth + 1),
        ]);
      const extra = node.additionalProperties;
      if (!entries.length && extra && typeof extra === "object" && depth < 6) {
        const item = sample(spec, extra, known, "example", depth + 1);
        return item === UNTYPED ? UNTYPED : { example: item };
      }
      // A field can be required without being described.
      const undescribed = [...required].filter(
        (key) => !(key in (node.properties ?? {})),
      );
      return Object.fromEntries([
        ...entries,
        ...undescribed.map((key) => [key, UNTYPED]),
      ]);
    }
    case "array":
      return depth > 7 && !node.minItems
        ? []
        : Array.from({ length: Math.max(1, node.minItems ?? 1) }, () =>
            sample(
              spec,
              node.items ?? {},
              known,
              name.replace(/s$/, ""),
              depth + 1,
            ),
          );
    case "integer":
    case "number": {
      const low =
        typeof node.exclusiveMinimum === "number"
          ? node.exclusiveMinimum + 1
          : (node.minimum ?? 1);
      if (/At$|creationTime/.test(name) && low < 1e9) return 1800003600000;
      return Math.min(Math.max(low, 1), node.maximum ?? Infinity);
    }
    case "boolean":
      return true;
    case "string":
      return text(node, name, known);
    default:
      return UNTYPED;
  }
}

// Types that the SDK writes as something other than their fields.
const WIRE = { TemplateDefinitionVersion: 1 };

/** A value of an SDK type, for the parts of a response that the contract leaves open. */
function sampleOf(type, model, name = "", depth = 0) {
  const next = (inner, key = name) => sampleOf(inner, model, key, depth + 1);
  if (type.kind === "primitive")
    return type.name === "bool" ? true : type.name === "str" ? "text" : 1;
  switch (type.name) {
    case "String":
      return text({}, name, {});
    case "Option":
      return depth > 6 ? null : next(type.args[0]);
    case "Vec":
      return [next(type.args[0], name.replace(/s$/, ""))];
    case "BTreeMap":
    case "HashMap":
      return { example: next(type.args[1], "example") };
    case "Value":
      return "example";
    case "Number":
      return 1;
  }
  if (type.name in WIRE) return WIRE[type.name];
  const shape = model.shape(type);
  if (shape?.kind === "struct")
    return Object.assign(
      {},
      ...shape.fields.map((field) =>
        field.flatten
          ? field.type.name === "BTreeMap"
            ? {}
            : next(field.type)
          : { [field.wire]: next(field.type, field.wire) },
      ),
    );
  if (shape?.kind === "enum") {
    const { tag, untagged } = shape.container;
    const [variant] = shape.variants;
    const fields = Object.fromEntries(
      variant.style === "struct"
        ? variant.fields.map((field) => [
            field.wire,
            next(field.type, field.wire),
          ])
        : [],
    );
    if (variant.style === "tuple")
      return tag
        ? { [tag]: variant.wire, ...next(variant.fields[0].type) }
        : untagged
          ? next(variant.fields[0].type)
          : { [variant.wire]: next(variant.fields[0].type) };
    if (tag) return { [tag]: variant.wire, ...fields };
    return variant.style === "unit" ? variant.wire : fields;
  }
  return null;
}

/** Replace what the contract leaves open with the SDK's type at the same place. */
function complete(value, type, model) {
  while (type?.name === "Option") type = type.args[0];
  if (value === UNTYPED)
    return type ? sampleOf(type, model) : { example: "example" };
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value))
    return value.map((item) =>
      complete(item, type?.name === "Vec" ? type.args[0] : undefined, model),
    );
  const shape = type?.kind === "path" ? model.shape(type) : undefined;
  const fields = new Map();
  const collect = (from) => {
    for (const field of from?.fields ?? [])
      if (field.flatten) collect(model.shape(field.type));
      else fields.set(field.wire, field.type);
  };
  if (shape?.kind === "struct") collect(shape);
  const map = ["BTreeMap", "HashMap"].includes(type?.name);
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      complete(item, map ? type.args[1] : fields.get(key), model),
    ]),
  );
}

/** The SDK returns the whole body or, for some methods, only its `data`. */
function completeBody(body, output, model) {
  let type = output.args[0];
  if (type.name === "ApiResponse") type = type.args[0];
  if (
    body === UNTYPED ||
    !body ||
    typeof body !== "object" ||
    !("data" in body)
  )
    return complete(body, type, model);
  if (type.name === "CursorPage")
    return {
      ...body,
      data: body.data.map((item) => complete(item, type.args[0], model)),
    };
  const whole = model
    .shape(type)
    ?.fields?.some?.((field) => field.wire === "data");
  return whole
    ? complete(body, type, model)
    : {
        ...complete({ ...body, data: null }, undefined, model),
        data: complete(body.data, type, model),
      };
}

export function responseFor(spec, entry, known, output, model) {
  const operation = spec.paths[entry.path][entry.method.toLowerCase()];
  const status = Object.keys(operation.responses).find((code) =>
    /^2/.test(code),
  );
  const content = deref(spec, operation.responses[status])?.content ?? {};
  const headers = { "x-request-id": "req_doc_example" };
  const type = Object.keys(content)[0];
  if (content["application/json"])
    return {
      status: Number(status),
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify(
        completeBody(
          sample(spec, content["application/json"].schema ?? {}, known),
          output,
          model,
        ),
      ),
    };
  if (!type && Number(status) === 204)
    return { status: 204, headers, body: "" };
  if (type === "text/csv")
    return {
      status: 200,
      headers: {
        ...headers,
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="export.csv"',
        "polymorfa-next-cursor": "cursor-2",
      },
      body: "phone,status\n+15550001111,delivered\n",
    };
  if (type?.startsWith("text/plain"))
    return {
      status: 200,
      headers: {
        ...headers,
        "content-type":
          entry.query.format === "openmetrics"
            ? "application/openmetrics-text"
            : "text/plain",
      },
      body: "# TYPE polymorfa_analytics_enabled gauge\npolymorfa_analytics_enabled 1\n# EOF\n",
    };
  return {
    status: 200,
    headers: { ...headers, "content-type": "image/jpeg" },
    body: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  };
}
