// Writes the statements that read a response through the SDK's model and print it.
import { identifier, showType } from "./sdk-model.mjs";
import { Mismatch } from "./values.mjs";

const SECRET =
  /secret|password|token|(api|hmac|private|signing|access)key|ticket|wsurl|uploadurl/i;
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
const ACRONYMS = {
  id: "ID",
  url: "URL",
  urls: "URLs",
  ids: "IDs",
  uri: "URI",
  csv: "CSV",
  hms: "HMS",
  sip: "SIP",
  api: "API",
  sha256: "SHA-256",
  bsuid: "BSUID",
  waba: "WABA",
  qr: "QR",
  pbx: "PBX",
  tts: "TTS",
};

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
    .replace(/(?<=[a-z0-9])(?=[A-Z])|(?<=[a-z])(?=\d)/g, " ")
    .replaceAll("_", " ")
    .split(" ")
    .filter(
      (word, at, words) =>
        !(word.toLowerCase() === "ms" && at === words.length - 1 && at > 0),
    )
    .map((word) => ACRONYMS[word.toLowerCase()] ?? word.toLowerCase());
  const text =
    parts.join(" ") +
    (/(At|_at)(Ms|_ms)$/.test(wire)
      ? " (Unix ms)"
      : /(Ms|_ms)$/.test(wire)
        ? " (ms)"
        : "");
  return lower ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

/** How a scalar prints: directly, or with Debug for an enum. */
function printable(type, model) {
  if (type.kind === "primitive") return "{}";
  if (["String", "Value", "Number", "DateTime"].includes(type.name))
    return "{}";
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

/** The variants of a value that is one of several printable types, such as a unit. */
function unionOf(type, model) {
  const shape = type.kind === "path" ? model.shape(type) : undefined;
  if (shape?.kind !== "enum" || !shape.container.untagged) return undefined;
  const arms = shape.variants.map(({ name, style, fields }) => ({
    name,
    format: style === "tuple" ? printable(fields[0].type, model) : undefined,
  }));
  return arms.every(({ format }) => format) ? arms : undefined;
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
      if (inner)
        return { steps: [item.name, ...inner.steps], type: inner.type };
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
  return last.toLowerCase().startsWith(parent.toLowerCase()) ||
    /^(summary|totals|counts)$/.test(parent)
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
    const union = format ? undefined : unionOf(inner, model);
    if (!(format || union) || (SECRET.test(wire.split(".").at(-1)) && !isFlag))
      return [];
    return [
      { ...found, wire: shortWire(wire), type: inner, optional, format, union },
    ];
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
    } else if (item.union) {
      const value = variable(item.path);
      const name = item.imports.type(item.type.id);
      const arms = (on) =>
        `match ${on} { ${item.union.map((arm) => `${name}::${arm.name}(${value}) => println!("${label(item.wire)}: ${arm.format === "{}" ? `{${value}}` : `{${value}:?}`}"),`).join("\n")} }`;
      lines.push(
        item.optional
          ? `if let Some(${value}) = &${base}.${item.path} { ${arms(value)} }`
          : arms(`&${base}.${item.path}`),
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
      !item.union &&
      (!item.optional || (item.type.name === "String" && item.optional === 1)),
  );
  const rest = fields.filter((item) => !inline.includes(item));
  const lines = [[]];
  for (const item of inline) {
    const width = [...lines.at(-1), item]
      .map(({ wire }) => label(wire).length + 6)
      .reduce((sum, length) => sum + length, 0);
    if (lines.at(-1).length && width > 70) lines.push([]);
    lines.at(-1).push(item);
  }
  const printed = lines
    .filter((items) => items.length)
    .map((items) => {
      const text = items
        .map((item, i) => `${label(item.wire, i > 0)}: ${item.format}`)
        .join(", ");
      const values = items.map((item) =>
        item.optional
          ? `${base}.${item.path}.as_deref().unwrap_or("none")`
          : `${base}.${item.path}`,
      );
      return `println!("${text}", ${values.join(", ")});`;
    });
  return [...printed, ...printObject(base, rest)];
}

const singular = (name) =>
  name
    .replace(/ies$/, "y")
    .replace(/(ch|sh|x|ss)es$/, "$1")
    .replace(/(?<!s|u)s$/, "");
const KEYWORDS = new Set([
  "type",
  "match",
  "ref",
  "move",
  "use",
  "in",
  "box",
  "final",
  "error",
  "client",
  "response",
  "page",
  "options",
  "success",
]);
const PREFIXES = new Set(
  "created platform business history messaging project testing test ban safe whats app accept place check resolve connection_start".split(
    " ",
  ),
);
const SUFFIX =
  /(WithStats|Response|Result|Receipt|Summary|Record|Detail|Details|Entry|Envelope|Output|View|State|Info|Data|Page|Created|Creation|Deleted|Deletion|Mutation|Remove|Accepted|Observed|Set|Paused|Start|Stop|Draft|Reference|Definition)+$/;
/** A variable for a model: `BusinessProductDeleteResult` reads as `product`. */
export function nounFor(typeName, fallbackName) {
  const full = typeName.replace(SUFFIX, "");
  let words = (full || typeName)
    .replace(/OptOut/, "Optout")
    .replace(/QuickLink/, "Quicklink")
    .split(/(?<=[a-z0-9])(?=[A-Z])/)
    .map((word) => word.toLowerCase());
  while (words.length > 1 && PREFIXES.has(words[0])) words = words.slice(1);
  const name = words.slice(-2).join("_").replace("optout", "opt_out");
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
  for (const wire of [
    "nextCursor",
    "next_cursor",
    "nextPageToken",
    "nextOffset",
  ]) {
    const found = field(type, wire, model);
    if (
      found?.type.name === "Option" &&
      unwrapOption(found.type).optional === 1
    )
      return found.steps.join(".");
  }
  if (depth) return undefined;
  const shape = type.kind === "path" ? model.shape(type) : undefined;
  for (const item of shape?.fields ?? []) {
    if (item.flatten || !/^(page|pagination|paging|data)$/.test(item.wire))
      continue;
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
  const [verb, ...rest] = entry.summary
    .replace(/ \(.*/, "")
    .split(" ")
    .map((word) => (word === "url" ? "URL" : word));
  if (entry.method === "GET")
    return `println!("HTTP {}", response.metadata.status);`;
  const past = PAST[verb] ?? `${verb}${verb.endsWith("e") ? "d" : "ed"}`;
  const bare =
    !/^(a|an|the|all|your)$/i.test(rest[0]) && !/[^s]s$/.test(rest.join(" "));
  return `println!("${past} ${bare ? "the " : ""}${rest.join(" ")}");`;
};

/** The lines to print a located value, whatever its kind. */
export function show(value, depth = 0) {
  const { base, type, fields, model, entry, imports } = value;
  const inside = (next) =>
    show({ ...value, borrowed: false, ...next }, depth + 1);
  const by = value.borrowed ? "" : "&";
  if (type.name === "Vec" || type.kind === "slice") {
    const item = type.args[0];
    // The crate does not describe the items, so each one prints its own fields on one line.
    if (item.name === "BTreeMap" && item.args[1].name === "Value") {
      const each = singular(nounFor(entry.id.replace(/^list/, ""), "item"));
      return [
        `for ${each} in ${by}${base} {`,
        `let fields: Vec<String> = ${each}.iter().map(|(name, value)| format!("{name}: {value}")).collect();`,
        `println!("{}", fields.join(", "));`,
        "}",
      ];
    }
    const name = nounFor(item.name ?? "", "item");
    if (printable(item, model))
      return [
        `for ${singular(name === "string" ? "item" : name)} in ${by}${base} {`,
        `println!("${printable(item, model)}", ${singular(name === "string" ? "item" : name)});`,
        "}",
      ];
    const chosen = pick(item, fields, model).map((one) => ({
      ...one,
      imports,
    }));
    if (model.shape(item)?.kind === "enum")
      return [
        `for ${name} in ${by}${base} {`,
        ...inside({ base: name, type: item, borrowed: true }),
        "}",
      ];
    if (!chosen.length) {
      const inner = nested(item, model);
      if (inner && depth < 2)
        return [
          `for ${name} in ${by}${base} {`,
          ...inside({ base: `${name}.${inner.path}`, type: inner.type }),
          "}",
        ];
      throw new Error(`${entry.id}: nothing to print for ${showType(item)}`);
    }
    // An item that holds a part of the same name would read as `customer.customer`.
    const each = chosen.some((one) => one.path.startsWith(`${name}.`))
      ? "item"
      : name;
    return [`for ${each} in ${by}${base} {`, ...printItem(each, chosen), "}"];
  }
  if (type.name === "BTreeMap" || type.name === "HashMap") {
    // The crate does not describe this object, so there is no field to name.
    if (type.args[1].name === "Value") return [done(entry)];
    const format = printable(type.args[1], model);
    if (format)
      return [
        `for (name, value) in ${by}${base} {`,
        `println!("{name}: ${format === "{}" ? "{value}" : "{value:?}"}");`,
        "}",
      ];
    const chosen = pick(type.args[1], fields, model);
    return [
      `for (name, item) in ${by}${base} {`,
      `println!("Name: {name}");`,
      ...printItem("item", chosen),
      "}",
    ];
  }
  const format = printable(type, model);
  if (format) return [`println!("${format}", ${base});`];
  const shape = model.shape(type);
  if (shape?.kind === "enum") return matchVariants(value, shape, inside);
  const chosen = pick(type, fields, model).map((one) => ({ ...one, imports }));
  if (chosen.length) return printObject(base, chosen);
  const inner = nested(type, model);
  if (inner && depth < 3)
    return inner.optional
      ? [
          `if let Some(${inner.name}) = &${base}.${inner.path} {`,
          ...inside({ base: inner.name, type: inner.type, borrowed: true }),
          "}",
        ]
      : inside({ base: `${base}.${inner.path}`, type: inner.type });
  throw new Error(`${entry.id}: nothing to print for ${showType(type)}`);
}
/** A response with several shapes: one arm for each. */
function matchVariants(
  { base, type, fields, model, imports, borrowed },
  shape,
  inside,
) {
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
      const holder = variant.fields.flatMap((item) => {
        if (item.flatten || SECRET.test(item.wire)) return [];
        const { type: inner, optional } = unwrapOption(item.type);
        const format = printable(inner, model);
        return format && optional < 2
          ? [
              {
                wire: item.wire,
                path: item.name,
                type: inner,
                optional,
                format,
              },
            ]
          : [];
      });
      const chosen = holder.filter((item) => fields.includes(item.wire));
      const printed = chosen.length
        ? chosen
        : holder.filter((item) => !item.optional).slice(0, 3);
      if (!printed.length) {
        const part = variant.fields.find(
          (item) => item.type.kind === "path" && model.shape(item.type),
        );
        if (!part)
          return `${path} { .. } => println!("${label(variant.wire)}"),`;
        const rest = variant.fields.length > 1 ? ", .." : "";
        return `${path} { ${part.name}${rest} } => { ${inside({ base: part.name, type: part.type, borrowed: true }).join("\n")} }`;
      }
      const rest = printed.length < variant.fields.length ? ", .." : "";
      const shown = (item) =>
        item.format === "{}" ? `{${item.path}}` : `{${item.path}:?}`;
      const { tag } = shape.container;
      const parts = [
        ...(fields.includes(tag) ? [`${label(tag)}: ${variant.wire}`] : []),
        ...printed
          .filter((item) => !item.optional)
          .map((item) => `${label(item.wire)}: ${shown(item)}`),
      ].map((part, i) =>
        i ? part.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()) : part,
      );
      const lines = [
        ...(parts.length ? [`println!("${parts.join(", ")}");`] : []),
        ...printed
          .filter((item) => item.optional)
          .map(
            (item) =>
              `if let Some(${item.path}) = ${item.path} { println!("${label(item.wire)}: ${shown(item)}"); }`,
          ),
      ];
      const pattern = `${path} { ${printed.map((item) => item.path).join(", ")}${rest} }`;
      return lines.length === 1
        ? `${pattern} => ${lines[0].replace(/;$/, "")},`
        : `${pattern} => { ${lines.join("\n")} }`;
    });
  const others = shape.nonExhaustive || arms.length < shape.variants.length;
  return [
    `match ${borrowed ? "" : "&"}${base} {`,
    ...arms,
    ...(others ? [`_ => println!("Not supported by this SDK version"),`] : []),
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

/** A response the crate types as `serde_json::Value`: the program indexes the case's fields. */
function untypedRead(entry, root, rootPath, at, model) {
  const fields = (entry.read.fields ?? []).filter(
    (wire) => !SECRET.test(wire) && !/url$/i.test(wire),
  );
  if (!fields.length) return undefined;
  for (let length = at.length; length > 0; length--) {
    const found = locate(root, at.slice(0, length), model);
    if (found?.type.name !== "Value" || found.optionalAt !== undefined)
      continue;
    const base = [rootPath, ...found.steps].join(".");
    const index = at
      .slice(length)
      .map((wire) => `[${JSON.stringify(wire)}]`)
      .join("");
    const noun = nounFor(
      entry.id.replace(/^[a-z]+/, "").replace(/^Team/, ""),
      "item",
    );
    const line = (name) =>
      `println!("${fields
        .map((wire, i) => `${label(wire, i > 0)}: {}`)
        .join(
          ", ",
        )}", ${fields.map((wire) => `${name}[${JSON.stringify(wire)}]`).join(", ")});`;
    if (entry.read.kind === "list") {
      const each = singular(noun);
      return {
        binding: "response",
        lines: [
          `if let Some(items) = ${base}${index}.as_array() {`,
          `for ${each} in items {`,
          line(each),
          "}",
          "}",
        ],
      };
    }
    return {
      binding: "response",
      lines: [`let ${noun} = &${base}${index};`, line(noun)],
    };
  }
  return undefined;
}

export function readsOf({ entry, method, model, imports, lets }) {
  const named = (type) => {
    const name = nounFor(type.name ?? "", "result");
    if (!lets.some((line) => line.startsWith(`let ${name} =`))) return name;
    return name === "message" ? "sent" : "created";
  };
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
  if (root.kind === "unit" || isMarker)
    return { binding: "_", lines: [done(entry)] };
  // Some lists come back as a page type of their own with `items`.
  const items = field(root, "items", model);
  if (
    !wrapped &&
    entry.read.kind === "list" &&
    items?.type.name === "Vec" &&
    !field(root, "data", model)
  )
    return {
      binding: "page",
      lines: [
        ...show({ base: "page.items", type: items.type, ...rest }),
        ...(field(root, "nextCursor", model)
          ? [
              `if let Some(cursor) = &page.next_cursor { println!("Next cursor: {cursor}"); }`,
            ]
          : []),
      ],
    };
  const at = (entry.read.at ?? "").split(".").filter(Boolean);
  const untyped = untypedRead(entry, root, rootPath, at, model);
  if (untyped) return untyped;
  const found = locate(root, at, model) ??
    (at.length ? locate(root, at.slice(1), model) : undefined) ?? {
      steps: [],
      type: root,
    };
  if (entry.read.kind === "list" && found.type.name === "BTreeMap")
    throw new Mismatch(
      `${entry.sdk.rust} reads \`data\` as an object, but the API returns a list, so every successful response fails with invalid_response.`,
    );
  const full = [rootPath, ...found.steps].join(".");
  const cursor = cursorNear(root, model);
  const cursorLines = cursor
    ? [
        `if let Some(cursor) = &${rootPath}.${cursor} { println!("Next cursor: {cursor}"); }`,
      ]
    : [];
  if (found.optionalAt !== undefined) {
    if (found.optionalAt !== found.steps.length)
      throw new Error(`${entry.id}: optional parent on ${full}`);
    const name = named(found.type);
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
    const name = named(found.type);
    if (full === "response" && !cursorLines.length)
      return {
        binding: name,
        lines: show({ base: name, type: found.type, borrowed: true, ...rest }),
      };
    const lines = show({
      base: name,
      type: found.type,
      borrowed: true,
      ...rest,
    });
    // Every field can sit in one part of the response. Read from that part.
    const text = lines.join("\n");
    const parts = [
      ...text.matchAll(new RegExp(`\\b${name}\\.(\\w+)(\\.)?`, "g")),
    ];
    const [, part] = parts[0];
    const inOnePart = parts.every(([, step, dot]) => dot && step === part);
    const isGeneric =
      /^(summary|state|settings|base|receipt|health|number)$/.test(part);
    const from = inOnePart ? `${name}.${part}.` : undefined;
    const reader = inOnePart && !isGeneric ? part : name;
    return {
      binding: "response",
      lines: [
        `let ${reader} = &${full}${inOnePart ? `.${part}` : ""};`,
        ...(from ? text.replaceAll(from, `${reader}.`).split("\n") : lines),
        ...cursorLines,
      ],
    };
  }
  return { binding: "response", lines: [...direct, ...cursorLines] };
}
