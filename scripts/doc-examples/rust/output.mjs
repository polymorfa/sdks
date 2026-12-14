// Writes the statements that read a response through the SDK's model and print it.
import { identifier, showType } from "./sdk-model.mjs";
import { Mismatch } from "./values.mjs";

const SECRET = /secret|password|token|(api|hmac|private|signing|access)key|ticket|wsurl|uploadurl/i;
const PREFERRED = [
  "id",
  "_id",
  "name",
  "status",
  "state",
  "url",
  "operationId",
  "createdAt",
  "total",
  "count",
  "enabled",
];
const ACRONYMS = { id: "ID", url: "URL", urls: "URLs", ids: "IDs", uri: "URI", csv: "CSV", hms: "HMS", sip: "SIP", api: "API", sha256: "SHA-256", bsuid: "BSUID", waba: "WABA", qr: "QR", pbx: "PBX", tts: "TTS" };

const unwrapOption = (type) => {
  let optional = 0;
  while (type.name === "Option") {
    optional++;
    type = type.args[0];
  }
  return { type, optional };
};

/** "operationId" as "Operation ID". */
export function label(wire, lower = false) {
  const parts = wire
    .replace(/^_/, "")
    .replace(/(?<=[a-z0-9])(?=[A-Z])/g, " ")
    .replaceAll("_", " ")
    .split(" ")
    .map((word) => ACRONYMS[word.toLowerCase()] ?? word.toLowerCase());
  const text = parts.join(" ");
  return lower ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

/** How a scalar prints: directly, or with Debug for an enum. */
function printable(type, model) {
  if (type.kind === "primitive") return "{}";
  if (["String", "Value", "Number", "DateTime"].includes(type.name)) return "{}";
  const shape = type.id !== undefined && model.shape(type);
  if (
    shape?.kind === "enum" &&
    !shape.container.tag &&
    !shape.container.untagged &&
    shape.traits.includes("Debug") &&
    shape.variants.every(
      (variant) => variant.style === "unit" || variant.name === "Unrecognized",
    )
  )
    return "{:?}";
  return undefined;
}

/** Find a JSON field in a struct, through flattened parts. */
function field(type, wire, model) {
  const shape = type.kind === "path" ? model.shape(type) : undefined;
  if (shape?.kind !== "struct") return undefined;
  for (const item of shape.fields)
    if (!item.flatten && item.wire === wire)
      return { steps: [item.name], type: item.type };
  for (const item of shape.fields)
    if (item.flatten && item.type.name !== "Option") {
      const inner = field(item.type, wire, model);
      if (inner) return { steps: [item.name, ...inner.steps], type: inner.type };
    }
  return undefined;
}

/** Follow `conversation.id`. A parent that can be absent becomes a guard around the value. */
function follow(type, wire, model) {
  let current = type,
    path = [],
    guard;
  const segments = wire.split(".");
  for (const [index, segment] of segments.entries()) {
    const found = field(current, segment, model);
    if (!found) return undefined;
    path.push(...found.steps);
    if (index === segments.length - 1)
      return { guard, path: path.join("."), type: found.type };
    const { type: inner, optional } = unwrapOption(found.type);
    if (optional) {
      if (guard || optional > 1) return undefined;
      guard = { path: path.join("."), name: variable(path.at(-1)) };
      path = [];
    }
    current = inner;
  }
}

/** "operation.id" as "operation id", and "call.callId" as "callId". */
const shortWire = (wire) => {
  const [parent, last] = wire.split(".").slice(-2);
  if (!last) return wire;
  return last.toLowerCase().startsWith(parent.toLowerCase())
    ? last
    : `${parent}_${last}`;
};

const scalars = (type, wanted, model) =>
  wanted.flatMap((wire) => {
    const found = follow(type, wire, model);
    if (!found) return [];
    const { type: inner, optional } = unwrapOption(found.type);
    const format = printable(inner, model);
    const isFlag = inner.name === "bool";
    if (!format || (SECRET.test(wire.split(".").at(-1)) && !isFlag)) return [];
    return [{ ...found, wire: shortWire(wire), type: inner, optional, format }];
  });

/** Fields to show when the case names none that the model has. */
function fallback(type, model) {
  const shape = type.kind === "path" ? model.shape(type) : undefined;
  if (shape?.kind !== "struct") return [];
  const wires = shape.fields.flatMap((item) =>
    item.flatten
      ? (model.shape(item.type)?.fields ?? []).map((inner) => inner.wire)
      : [item.wire],
  );
  return scalars(
    type,
    [
      ...PREFERRED.filter((wire) => wires.includes(wire)),
      ...wires.filter((wire) => !PREFERRED.includes(wire)),
    ],
    model,
  )
    .toSorted((a, b) => !!a.optional - !!b.optional)
    .slice(0, 3);
}

const isCopy = (type) => type.kind === "primitive";
const variable = (path) => {
  const name = path.split(".").at(-1).replace("r#", "");
  return identifier(name) === name ? name : "kind";
};

/** One line per field. */
function printObject(base, fields) {
  const lines = [];
  for (let at = 0; at < fields.length; at++) {
    const item = fields[at];
    const name = label(item.wire);
    if (item.guard) {
      const same = [];
      while (fields[at]?.guard?.path === item.guard.path)
        same.push({ ...fields[at++], guard: undefined });
      at--;
      lines.push(
        `if let Some(${item.guard.name}) = &${base}.${item.guard.path} {`,
        ...printObject(item.guard.name, same),
        "}",
      );
    } else if (!item.optional)
      lines.push(`println!("${name}: ${item.format}", ${base}.${item.path});`);
    else {
      const value = variable(item.path);
      const access = `${base}.${item.path}${item.optional > 1 ? ".flatten()" : ""}`;
      const inner = item.format === "{}" ? `{${value}}` : `{${value}:?}`;
      lines.push(
        `if let Some(${value}) = ${isCopy(item.type) ? "" : "&"}${access} { println!("${name}: ${inner}"); }`,
      );
    }
  }
  return lines;
}

/** One line for the item, and one more for each value that can be absent and is not text. */
function printItem(base, fields) {
  const inline = fields.filter(
    (item) =>
      !item.guard &&
      (!item.optional || (item.type.name === "String" && item.optional === 1)),
  );
  const rest = fields.filter((item) => !inline.includes(item));
  const text = inline
    .map((item, i) => `${label(item.wire, i > 0)}: ${item.format}`)
    .join(", ");
  const values = inline.map((item) =>
    item.optional
      ? `${base}.${item.path}.as_deref().unwrap_or("none")`
      : `${base}.${item.path}`,
  );
  return [
    ...(inline.length ? [`println!("${text}", ${values.join(", ")});`] : []),
    ...printObject(base, rest),
  ];
}

const singular = (name) =>
  name.replace(/ies$/, "y").replace(/(ch|sh|x|ss)es$/, "$1").replace(/(?<!s|u)s$/, "");
const KEYWORDS = new Set(["type", "match", "ref", "move", "use", "in", "box", "final", "error", "client", "response", "page", "options"]);
/** A variable for a model: `BusinessProductDeleteResult` reads as `product`. */
export function nounFor(typeName, fallbackName) {
  let words = typeName
    .replace(/(WithStats|Response|Result|Receipt|Summary|Record|Detail|Details|Entry|Envelope|Output|View|State|Info|Data|Page)+$/, "")
    .split(/(?<=[a-z0-9])(?=[A-Z])/)
    .map((word) => word.toLowerCase());
  if (words.length > 1 && ["created", "platform", "business", "testing", "test", "ban", "whats"].includes(words[0]))
    words = words.slice(1);
  words = words.slice(-2);
  const name = words.join("_");
  return !name || KEYWORDS.has(name) ? fallbackName : name;
}

/** Walk `data.items` from the method's own response type. */
function locate(type, at, model) {
  const steps = [];
  let current = type,
    optionalAt;
  for (const wire of at) {
    const { type: inner, optional } = unwrapOption(current);
    if (optional) optionalAt ??= steps.length;
    // A response with several shapes is read by its variants from here.
    if (inner.kind === "path" && model.shape(inner)?.kind === "enum")
      return { steps, type: inner, optionalAt };
    const found = field(inner, wire, model);
    if (!found) return undefined;
    steps.push(...found.steps);
    current = found.type;
  }
  const { type: inner, optional } = unwrapOption(current);
  if (optional) optionalAt ??= steps.length;
  return { steps, type: inner, optionalAt };
}

function cursorNear(type, model, depth = 0) {
  for (const wire of ["nextCursor", "next_cursor", "nextPageToken", "nextOffset"]) {
    const found = field(type, wire, model);
    if (found?.type.name === "Option" && unwrapOption(found.type).optional === 1)
      return found.steps.join(".");
  }
  if (depth) return undefined;
  const shape = type.kind === "path" ? model.shape(type) : undefined;
  for (const item of shape?.fields ?? []) {
    if (item.flatten || !/^(page|pagination|paging|data)$/.test(item.wire)) continue;
    const { type: inner, optional } = unwrapOption(item.type);
    if (optional || inner.kind !== "path" || inner.name === "Vec") continue;
    const nested = cursorNear(inner, model, 1);
    if (nested) return `${item.name}.${nested}`;
  }
  return undefined;
}

const PAST = { Set: "Set", Retry: "Retried", Cancel: "Cancelled" };
/** "Archive a campaign" as "Archived a campaign". */
const done = (entry) => {
  const [verb, ...rest] = entry.summary.split(" ");
  if (entry.method === "GET")
    return `println!("HTTP {}", response.metadata.status);`;
  const past =
    PAST[verb] ?? `${verb}${verb.endsWith("e") ? "d" : "ed"}`;
  return `println!("${past} ${rest.join(" ")}");`;
};

/** The lines to print a located value, whatever its kind. */
export function show(value, depth = 0) {
  const { base, type, fields, model, entry, imports } = value;
  const inside = (next) =>
    show({ ...value, borrowed: false, ...next }, depth + 1);
  const by = value.borrowed ? "" : "&";
  if (type.name === "Vec" || type.kind === "slice") {
    const item = type.args[0];
    const name = nounFor(item.name ?? "", "item");
    if (printable(item, model))
      return [`for ${singular(name === "string" ? "item" : name)} in ${by}${base} {`, `println!("${printable(item, model)}", ${singular(name === "string" ? "item" : name)});`, "}"];
    const chosen = pick(item, fields, model);
    if (model.shape(item)?.kind === "enum")
      return [`for ${name} in ${by}${base} {`, ...inside({ base: name, type: item, borrowed: true }), "}"];
    if (!chosen.length) {
      const inner = nested(item, model);
      if (inner && depth < 2)
        return [`for ${name} in ${by}${base} {`, ...inside({ base: `${name}.${inner.path}`, type: inner.type }), "}"];
      throw new Error(`${entry.id}: nothing to print for ${showType(item)}`);
    }
    return [`for ${name} in ${by}${base} {`, ...printItem(name, chosen), "}"];
  }
  if (type.name === "BTreeMap" || type.name === "HashMap") {
    // The crate does not describe this object, so there is no field to name.
    if (type.args[1].name === "Value") return [done(entry)];
    const format = printable(type.args[1], model);
    if (format) return [`for (name, value) in ${by}${base} {`, `println!("{name}: ${format === "{}" ? "{value}" : "{value:?}"}");`, "}"];
    const chosen = pick(type.args[1], fields, model);
    return [`for (name, item) in ${by}${base} {`, `println!("Name: {name}");`, ...printItem("item", chosen), "}"];
  }
  const format = printable(type, model);
  if (format) return [`println!("${format}", ${base});`];
  const shape = model.shape(type);
  if (shape?.kind === "enum") return matchVariants(value, shape, inside);
  const chosen = pick(type, fields, model);
  if (chosen.length) return printObject(base, chosen);
  const inner = nested(type, model);
  if (inner && depth < 3)
    return inner.optional
      ? [`if let Some(${inner.name}) = &${base}.${inner.path} {`, ...inside({ base: inner.name, type: inner.type, borrowed: true }), "}"]
      : inside({ base: `${base}.${inner.path}`, type: inner.type });
  throw new Error(`${entry.id}: nothing to print for ${showType(type)}`);
}
/** A response with several shapes: one arm for each. */
function matchVariants({ base, type, fields, model, imports, borrowed }, shape, inside) {
  const name = imports.type(type.id);
  const arms = shape.variants
    .filter((variant) => !/^Un(recognized|known)$/.test(variant.name))
    .map((variant) => {
      const path = `${name}::${variant.name}`;
      if (variant.style === "unit")
        return `${path} => println!("${label(variant.wire)}"),`;
      if (variant.style === "tuple") {
        const inner = variant.fields[0].type;
        const data = field(inner, "data", model);
        const noun =
          inner.name === "Vec"
            ? `${nounFor(inner.args[0].name, "item")}s`
            : nounFor(inner.name, "result");
        const bound = data ? "result" : noun;
        return `${path}(${bound}) => { ${inside({ base: data ? `${bound}.data` : bound, type: data?.type ?? inner, borrowed: !data }).join("\n")} }`;
      }
      const holder = variant.fields
        .filter((item) => !item.flatten)
        .flatMap((item) => {
          const { type: inner, optional } = unwrapOption(item.type);
          const format = printable(inner, model);
          return format && !optional && !SECRET.test(item.wire)
            ? [{ wire: item.wire, path: item.name, format }]
            : [];
        });
      const chosen = holder.filter((item) => fields.includes(item.wire));
      const printed = (chosen.length ? chosen : holder).slice(0, 3);
      if (!printed.length) {
        const part = variant.fields.find((item) => item.type.kind === "path" && model.shape(item.type));
        if (!part) return `${path} { .. } => println!("${label(variant.wire)}"),`;
        const rest = variant.fields.length > 1 ? ", .." : "";
        return `${path} { ${part.name}${rest} } => { ${inside({ base: part.name, type: part.type, borrowed: true }).join("\n")} }`;
      }
      const rest = printed.length < variant.fields.length ? ", .." : "";
      const text = printed
        .map((item, i) => `${label(item.wire, i > 0)}: ${item.format === "{}" ? `{${item.path}}` : `{${item.path}:?}`}`)
        .join(", ");
      return `${path} { ${printed.map((item) => item.path).join(", ")}${rest} } => println!("${text}"),`;
    });
  const others = shape.nonExhaustive || arms.length < shape.variants.length;
  return [
    `match ${borrowed ? "" : "&"}${base} {`,
    ...arms,
    ...(others ? [`_ => println!("This version of the SDK does not know the value"),`] : []),
    "}",
  ];
}
/** The first nested model or list, for a response that is only a wrapper. */
function nested(type, model) {
  const shape = type.kind === "path" ? model.shape(type) : undefined;
  if (shape?.kind !== "struct") return undefined;
  for (const item of shape.fields) {
    const { type: inner, optional } = unwrapOption(item.type);
    const target = inner.name === "Vec" ? inner.args[0] : inner;
    if (optional > 1 || printable(inner, model)) continue;
    if (model.shape(target)?.kind === "struct" || printable(target, model))
      return { path: item.name, name: item.name, type: inner, optional };
  }
  return undefined;
}
function pick(type, fields, model) {
  const chosen = scalars(type, fields, model);
  return chosen.length ? chosen : fallback(type, model);
}

export function readsOf({ entry, method, model, imports }) {
  const rest = { fields: entry.read.fields ?? [], model, entry, imports };
  const output = method.output.args[0];
  if (output.name === "CursorPage") {
    const item = { kind: "path", name: "Vec", args: output.args };
    return {
      binding: "page",
      lines: [
        ...show({ base: "page.items", type: item, ...rest }),
        `if let Some(cursor) = &page.next_cursor { println!("Next cursor: {cursor}"); }`,
      ],
    };
  }
  const wrapped = output.name === "ApiResponse";
  const root = wrapped ? output.args[0] : output;
  const rootPath = wrapped ? "response.data" : "response";
  const isMarker =
    root.kind === "path" && model.shape(root)?.fields?.length === 0;
  if (root.kind === "unit" || isMarker) return { binding: "_", lines: [done(entry)] };
  const at = (entry.read.at ?? "").split(".").filter(Boolean);
  const found =
    locate(root, at, model) ??
    (at.length ? locate(root, at.slice(1), model) : undefined) ?? { steps: [], type: root };
  if (entry.read.kind === "list" && found.type.name === "BTreeMap")
    throw new Mismatch(
      `${entry.sdk.rust} reads \`data\` as an object, but the API returns a list, so every successful response fails with invalid_response.`,
    );
  const full = [rootPath, ...found.steps].join(".");
  const cursor = cursorNear(root, model);
  const cursorLines = cursor
    ? [`if let Some(cursor) = &${rootPath}.${cursor} { println!("Next cursor: {cursor}"); }`]
    : [];
  if (found.optionalAt !== undefined) {
    if (found.optionalAt !== found.steps.length)
      throw new Error(`${entry.id}: optional parent on ${full}`);
    const name = nounFor(found.type.name, "data");
    return {
      binding: "response",
      lines: [
        `if let Some(${name}) = &${full} {`,
        ...show({ base: name, type: found.type, borrowed: true, ...rest }),
        "}",
        ...cursorLines,
      ],
    };
  }
  const direct = show({ base: full, type: found.type, ...rest });
  // Name the model when several lines read it.
  const uses = direct.join("\n").split(`${full}.`).length - 1;
  const isList = found.type.name === "Vec";
  if (!isList && uses > 1) {
    const name = nounFor(found.type.name ?? "", "data");
    return {
      binding: "response",
      lines: [
        `let ${name} = &${full};`,
        ...show({ base: name, type: found.type, borrowed: true, ...rest }),
        ...cursorLines,
      ],
    };
  }
  return { binding: "response", lines: [...direct, ...cursorLines] };
}
