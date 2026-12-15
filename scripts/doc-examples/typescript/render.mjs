// Renders one complete TypeScript program for a request case.
import { format } from "prettier";
import { nounFor, pickFields, singular, title, words } from "./naming.mjs";

const NAME = /^[A-Za-z_$][\w$]*$/;
const RESERVED = new Set([
  "function",
  "import",
  "export",
  "package",
  "default",
]);
// Names the program already uses.
const TAKEN = new Set([
  "messaging",
  "platform",
  "bridge",
  "system",
  "response",
]);

const CLIENTS = {
  MessagingClient: { variable: "messaging", credential: "apiKey" },
  Client: { variable: "platform", credential: "teamApiKey" },
  BridgeClient: { variable: "bridge", credential: "projectToken" },
  SystemClient: { variable: "system" },
};

// Two operations sit behind one method that encrypts the file with a new random
// key, so the ciphertext hash in the request is different on every run.
const ENCRYPTED =
  "whatsappMedia.upload encrypts the file with a new random key and computes fileEncSha256 itself, so a program cannot send the value in this request.";
export const OMITTED = {
  createMediaUploadGrant: ENCRYPTED,
  uploadEncryptedMedia: ENCRYPTED,
};

/** A request the published method has no way to make. */
export class Unsupported extends Error {}

/** A timestamp in a number is unreadable, so write the date it stands for. */
function timestamp(name, value) {
  if (!/(At|Ts|After|Before|timestamp|^start|^end)$/.test(name))
    return undefined;
  const isSeconds = value > 1e9 && value < 1e10;
  if (!isSeconds && !(value > 1e12 && value < 1e13)) return undefined;
  const date = new Date(isSeconds ? value * 1000 : value);
  if (date.getUTCMilliseconds()) return undefined;
  const text = `Date.parse("${date.toISOString().replace(".000Z", "Z")}")`;
  return isSeconds ? `${text} / 1000` : text;
}

/** Text of several lines is written as lines. */
function quoted(text) {
  const lines = text.split("\n");
  return lines.length > 2
    ? `[${lines.map((line) => JSON.stringify(line)).join(", ")}].join("\\n")`
    : JSON.stringify(text);
}

/** Base64 of readable text is written as that text. */
function encodedText(name, value) {
  if (!/base64$/i.test(name)) return undefined;
  const text = Buffer.from(value, "base64").toString("utf8");
  const readable = text && /^[\x20-\x7e\n\r\t]+$/.test(text);
  if (!readable || Buffer.from(text).toString("base64") !== value)
    return undefined;
  return `Buffer.from(${quoted(text)}).toString("base64")`;
}

export function literal(value, name = "") {
  if (typeof value === "number")
    return timestamp(name, value) ?? JSON.stringify(value);
  if (typeof value === "string")
    return encodedText(name, value) ?? quoted(value);
  if (Array.isArray(value))
    return `[${value.map((item) => literal(item, name)).join(", ")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .map(
        ([key, item]) =>
          `${NAME.test(key) ? key : JSON.stringify(key)}: ${literal(item, key)}`,
      )
      .join(", ")}}`;
  return JSON.stringify(value);
}

const isEmpty = (value) =>
  value === undefined ||
  (value && typeof value === "object" && Object.keys(value).length === 0);

/** Whether the call goes through `platform.project(id)`. */
export function usesProject(sdk, example) {
  const name = example.sdk.typescript;
  if (name.includes("project(projectId)")) return true;
  if (example.path.startsWith("/platform/projects/{projectId}/"))
    return example.sdk.python.startsWith("AsyncProjectClient.");
  // Some team endpoints select a project with a field. The team method either
  // has that field, or the project client sends it.
  if (!name.startsWith("Client.")) return false;
  if (!example.query.projectId && !example.body?.projectId) return false;
  const method = sdk.method(name, false);
  return !method?.parameters.some(
    ({ name, type }) => name === "projectId" || sdk.property(type, "projectId"),
  );
}

// Query parameters that the method always sends and gives no option for.
const FIXED_QUERY = { getQRCode: ["format"] };

/** Matches the case's path, query and body to the method's parameters. */
function argumentsFor(sdk, method, example, isProject) {
  const path = new Map(Object.entries(example.pathParams));
  const query = { ...example.query };
  let body =
    example.body &&
    !Array.isArray(example.body) &&
    typeof example.body === "object"
      ? { ...example.body }
      : example.body;
  let projectId;
  if (isProject) {
    projectId = path.get("projectId") ?? query.projectId ?? body?.projectId;
    if (projectId === undefined)
      throw new Unsupported("The request names no project.");
    path.delete("projectId");
    delete query.projectId;
  }

  for (const name of FIXED_QUERY[example.operationId] ?? []) delete query[name];

  const imports = new Set();
  const parameters = method.parameters.filter((parameter) => {
    const { type } = parameter;
    return !(
      sdk.property(type, "timeoutMs") &&
      sdk.property(type, "headers") &&
      parameter === method.parameters.at(-1)
    );
  });
  const takesOptions = parameters.length < method.parameters.length;

  // A path parameter can also be a field of a later object, so match those by name.
  const fields = new Set(
    parameters
      .filter(({ type }) => !sdk.isScalar(type))
      .flatMap(({ type }) => sdk.properties(type).map(([name]) => name)),
  );
  const takePath = (name) => {
    const key = path.has(name)
      ? name
      : [...path.keys()].find((candidate) => !fields.has(candidate));
    if (key === undefined) return undefined;
    const value = path.get(key);
    path.delete(key);
    return value;
  };
  const take = (source, name) => {
    if (!source || typeof source !== "object" || !(name in source))
      return undefined;
    const value = source[name];
    delete source[name];
    return value;
  };

  // A value the type restricts cannot stay a placeholder.
  const replaced = {};
  const typed = (type, value) => {
    const element = sdk.element(type);
    if (element && typeof value === "string")
      return value.split(",").map((item) => typed(element, item));
    const placeholder = /^\{\{\w+\}\}$/.test(value) && value;
    const choices = placeholder ? sdk.choices(type) : [];
    if (choices.length) replaced[placeholder] = choices[0];
    else if (sdk.isNumber(type) && !sdk.isString(type)) {
      if (placeholder) replaced[placeholder] = 2;
      else if (typeof value === "string") return Number(value);
    } else if (value === "true" && sdk.isBoolean(type)) return true;
    return replaced[placeholder] ?? value;
  };

  let isBodyUsed = false;
  let isQueryUsed = false;
  const values = parameters.map((parameter) => {
    const { name, type, optional } = parameter;
    if (sdk.name(type) === "Blob") {
      imports.add('import { openAsBlob } from "node:fs";');
      isBodyUsed = true;
      return {
        source: 'await openAsBlob("group-picture.jpg", { type: "image/jpeg" })',
      };
    }
    if (sdk.isScalar(type)) {
      const value = takePath(name) ?? take(query, name) ?? take(body, name);
      if (value === undefined) {
        if (optional) return { source: "undefined", isDefault: true };
        throw new Unsupported(
          `${example.sdk.typescript} requires ${name}, which this request does not have.`,
        );
      }
      return { source: literal(typed(type, value), name) };
    }
    if (sdk.element(type)) return { source: literal(take(body, name), name) };
    // An object: one field of the body, the query, or the body itself.
    if (
      body &&
      typeof body === "object" &&
      name in body &&
      typeof body[name] === "object" &&
      !sdk.property(type, name)
    )
      return { source: literal(take(body, name), name) };
    const takesQuery =
      /^(params|query)$/.test(name) ||
      isBodyUsed ||
      (!isEmpty(query) &&
        (body === undefined ||
          parameters.some(
            (other) => other !== parameter && /^(body|input)$/.test(other.name),
          )));
    let value;
    if (takesQuery && !isQueryUsed) {
      isQueryUsed = true;
      value = { ...query };
    } else if (!isBodyUsed) {
      isBodyUsed = true;
      if (isProject && !sdk.property(type, "projectId")) delete body?.projectId;
      value = body;
    }
    for (const [key, item] of Object.entries(takesQuery ? (value ?? {}) : {}))
      value[key] = typed(sdk.property(type, key) ?? type, item);
    for (const [key, item] of path)
      if (sdk.property(type, key)) {
        value = { [key]: typed(sdk.property(type, key), item), ...value };
        path.delete(key);
      }
    const missing = sdk
      .required(type)
      .filter((key) => !value || typeof value !== "object" || !(key in value));
    if (missing.length && !(isEmpty(value) && optional))
      throw new Unsupported(
        `${example.sdk.typescript} requires ${missing.join(" and ")}, which this request does not have.`,
      );
    if (isEmpty(value) && optional)
      return {
        source: value === undefined ? "undefined" : "{}",
        isDefault: true,
        isObject: !sdk.isNullable(type) || value !== undefined,
      };
    return { source: literal(value ?? {}) };
  });

  if (path.size)
    throw new Unsupported(
      `The method has no parameter for ${[...path.keys()]}.`,
    );
  // A few options objects carry a query parameter next to the request options.
  const options = [];
  if (!isQueryUsed && takesOptions)
    for (const [name, value] of Object.entries(query))
      if (sdk.property(method.parameters.at(-1).type, name)) {
        options.push(`${name}: ${literal(value, name)}`);
        delete query[name];
      }
  if (!isQueryUsed && !isEmpty(query))
    throw new Unsupported(
      `The method has no parameter for the query ${Object.keys(query).join(", ")}.`,
    );
  if (isProject && typeof body === "object") delete body.projectId;
  if (!isBodyUsed && !isEmpty(body))
    throw new Unsupported(
      `The method has no parameter for the body field ${Object.keys(body).join(", ")}.`,
    );

  const key =
    example.idempotencyKey ??
    (example.acceptsIdempotencyKey ? true : undefined);
  if (key !== undefined && takesOptions) {
    if (!sdk.property(method.parameters.at(-1).type, "idempotencyKey"))
      throw new Unsupported("The method does not accept an idempotency key.");
    options.push(
      `idempotencyKey: ${key === true ? "crypto.randomUUID()" : JSON.stringify(key)}`,
    );
  } else if (key !== undefined)
    throw new Unsupported("The method does not accept request options.");
  if (options.length) values.push({ source: `{ ${options.join(", ")} }` });
  while (values.at(-1)?.isDefault) values.pop();
  return {
    values: values.map(({ source }) => source),
    projectId,
    imports,
    replaced,
  };
}

const join = (base, name) =>
  NAME.test(name) ? `${base}.${name}` : `${base}[${JSON.stringify(name)}]`;

/** Follows a dotted path, with `?.` after every value that can be missing. */
function follow(sdk, start, path) {
  let node = start;
  for (const name of path.split(".").filter(Boolean)) {
    const type = sdk.property(node.type, name);
    if (!type) return undefined;
    const isOptional = node.isOptional || sdk.isNullable(node.type);
    node = {
      source: sdk.isNullable(node.type)
        ? join(node.source, name).replace(/(\.|\[)(?=[^.[]*$)/, (mark) =>
            mark === "." ? "?." : "?.[",
          )
        : join(node.source, name),
      type,
      name,
      isOptional,
    };
  }
  return node;
}

/** The value the case wants read. Some methods return the inner `data`. */
const locate = (sdk, root, path) =>
  follow(sdk, root, path) ??
  follow(sdk, root, path.replace(/^(data|page)\.?/, ""));

/** A list that the API returns on its own or, with more options, in an object. */
function arrayOrObject(sdk, root, path) {
  const data = sdk.property(root.type, "data");
  const name = path.replace(/^data\./, "");
  const members = data?.isUnion() ? data.types : [];
  const type = members.find((member) => sdk.element(member));
  return (
    type &&
    members.some(
      (member) => sdk.property(member, name) && !sdk.element(member),
    ) && {
      parent: root.source,
      name,
      type,
    }
  );
}

const GENERIC = new Set(["data", "items", "records", "results", "entries"]);

const isPrintable = (sdk, type) =>
  sdk.isScalar(type) ||
  Boolean(sdk.element(type) && sdk.isScalar(sdk.element(type)));

/** The fields to print: those the case names, or a few when it names none. */
function readable(sdk, node, wanted) {
  const find = (paths) =>
    paths
      .map((path) => ({ path, ...follow(sdk, node, path) }))
      .filter(({ type }) => type && isPrintable(sdk, type));
  const fields = find(wanted);
  if (fields.length) return fields;
  return find(
    pickFields(
      sdk
        .properties(node.type)
        .filter(([, type]) => sdk.isScalar(type))
        .map(([name]) => name),
    ),
  );
}

/** A label for a field: `lastMessage.type` becomes `last message type`. */
const label = (path) =>
  words(path.split(".").slice(-2).join("_"))
    .split(" ")
    .filter((word, index, all) => word !== all[index - 1])
    .join(" ");

function printItem(sdk, item, type, wanted) {
  if (sdk.isScalar(type)) return `console.log(${item});`;
  const fields = readable(sdk, { source: item, type }, wanted);
  if (!fields.length) return undefined;
  // A yes or no value does not identify an item.
  const isNamed = !(
    sdk.isBoolean(fields[0].type) && !sdk.isString(fields[0].type)
  );
  const rest = isNamed ? fields.slice(1) : fields;
  const heading =
    title(words(item)) + (isNamed ? ` \${${fields[0].source}}` : "");
  if (!rest.length) return `console.log(\`${heading}\`);`;
  const details = rest.map(
    ({ path, source, isOptional }) =>
      `${label(path)} \${${source}${isOptional ? ' ?? "none"' : ""}}`,
  );
  const line = `console.log(\`${heading}: ${details.join(", ")}\`);`;
  if (line.length <= 90) return line;
  const parts = [
    `${heading}:`,
    ...details.map((text, index) =>
      index === details.length - 1 ? text : `${text},`,
    ),
  ];
  return `console.log(${parts.map((text) => `\`${text}\``).join(", ")});`;
}

const variable = (name) =>
  RESERVED.has(name) ? `${name}Definition` : TAKEN.has(name) ? "result" : name;

function loop(sdk, node, noun, wanted) {
  const element = sdk.element(node.type);
  let item =
    node.name && !GENERIC.has(node.name) ? singular(node.name) : singular(noun);
  if (item === node.name || node.source.split(".")[0] === item) item = "item";
  item = variable(item);
  const print = printItem(sdk, item, element, wanted);
  const source = sdk.isNullable(node.type)
    ? `${node.source} ?? []`
    : node.source;
  return print && `for (const ${item} of ${source}) {\n${print}\n}`;
}

/** Statements that print the response the case asks for. */
function printResponse(sdk, method, example, noun) {
  const { read } = example;
  const wanted = read.fields ?? [];
  const body = sdk.property(method.result, "data");
  const isResponse = Boolean(body && sdk.property(method.result, "metadata"));
  const root = isResponse
    ? { source: "response.data", type: body }
    : { source: "response", type: method.result };
  const status = isResponse
    ? ['console.log("HTTP status:", response.metadata.status);']
    : [];
  if (sdk.isVoid(root.type)) return status;

  const cursor = read.next && locate(sdk, root, read.next);
  const showCursor = cursor
    ? [
        `if (${cursor.source}) {\nconsole.log("Next cursor:", ${cursor.source});\n}`,
      ]
    : [];

  const isEither = arrayOrObject(sdk, root, read.at ?? "");
  if (isEither) {
    const { parent, name, type } = isEither;
    return [
      `const { data } = ${parent};`,
      `const ${name} = "${name}" in data ? data.${name} : data;`,
      loop(sdk, { source: name, type, name }, noun, wanted),
      ...showCursor,
    ];
  }

  const items = read.kind === "list" && follow(sdk, root, "items");
  let node = items || (locate(sdk, root, read.at ?? "") ?? root);
  if (sdk.element(node.type)) {
    const statement = loop(sdk, node, noun, wanted);
    return statement ? [statement, ...showCursor] : status;
  }
  if (sdk.isScalar(node.type)) return [`console.log(${node.source});`];
  if (sdk.isRecord(node.type) && read.kind === "list") {
    // The package does not describe this list.
    const item = variable(singular(noun));
    return [
      `const { data } = ${root.source};`,
      `if (Array.isArray(data)) {\nfor (const ${item} of data) {\nconsole.log(${item});\n}\n}`,
    ];
  }

  let fields = readable(sdk, node, wanted);
  // `webhook.id` and `webhook.url` are read from `webhook`.
  const prefixes = new Set(fields.map(({ path }) => path.split(".")[0]));
  const [prefix] = prefixes;
  if (fields.length > 1 && prefixes.size === 1) {
    node = follow(sdk, node, prefix);
    noun = prefix;
    fields = readable(
      sdk,
      node,
      fields.map(({ path }) => path.slice(prefix.length + 1)),
    );
  }
  if (!fields.length) {
    const list = sdk
      .properties(node.type)
      .find(
        ([, value]) => sdk.element(value) && !sdk.isScalar(sdk.element(value)),
      );
    const statement = list && loop(sdk, follow(sdk, node, list[0]), noun, []);
    if (statement) return [statement, ...showCursor];
    const child = sdk
      .properties(node.type)
      .map(([name]) => follow(sdk, node, name))
      .find((value) => readable(sdk, value, []).length);
    if (!child) return status;
    node = child;
    noun = child.name;
    fields = readable(sdk, node, []);
  }

  // A bulk change returns counts, not the thing it changed.
  const isSummary =
    /\.(add|import|remove|delete)\w*$/.test(example.sdk.typescript) &&
    !fields.some(({ path }) => path === "id");
  const name = isSummary ? "result" : variable(noun);
  const isNullable = sdk.isNullable(node.type);
  const lines = [];
  const isMessage = fields.every(({ path }) =>
    /^(success|message)$/.test(path),
  );
  if (
    (fields.length > 1 && !isMessage && node.source !== "response") ||
    isNullable
  ) {
    lines.push(`const ${name} = ${node.source};`);
    // The checks below replace `?.` on the value itself.
    const type = sdk.bare(node.type);
    fields = fields.map(({ path }) => ({
      path,
      ...follow(sdk, { source: name, type }, path),
    }));
    node = { source: name, type };
  }
  const hasOwnId = fields.some(({ path }) => path === `${noun}Id`);
  const prints = fields.map(({ path, source }) => {
    const text = title(label(path === "id" && !hasOwnId ? `${noun}Id` : path));
    return `console.log(${JSON.stringify(`${text}:`)}, ${source});`;
  });
  const secret = [node, root]
    .map((holder) =>
      ["secret", "token", "password", "key", "signingSecret", "clientToken"]
        .map((name) => follow(sdk, holder, name))
        .find((field) => field && sdk.isString(field.type)),
    )
    .find(Boolean);
  if (secret && !fields.some(({ source }) => source === secret.source))
    prints.push(
      /token/i.test(secret.name)
        ? `// Pass ${secret.source} to the app that needs it. Do not log it.`
        : `// Save ${secret.source} in your secret store. Do not log it.`,
    );
  if (isNullable)
    lines.push(
      `if (${name}) {\n${prints.join("\n")}\n} else {\nconsole.log("No ${words(noun)} found.");\n}`,
    );
  else lines.push(...prints);
  return [...lines, ...showCursor];
}

const FILES = {
  "text/csv": "recipients.csv",
  "text/plain": "metrics.txt",
};

export async function render(sdk, example) {
  if (OMITTED[example.operationId])
    throw new Unsupported(OMITTED[example.operationId]);
  const isProject = usesProject(sdk, example);
  const method = sdk.method(example.sdk.typescript, isProject);
  if (!method)
    throw new Unsupported(`${example.sdk.typescript} is not in the package.`);
  const { values, projectId, imports, replaced } = argumentsFor(
    sdk,
    method,
    example,
    isProject,
  );

  const [clientName, ...names] = example.sdk.typescript
    .replace("project(projectId).", "")
    .split(".");
  const client = CLIENTS[clientName];
  const receiver = projectId === undefined ? client.variable : "project";
  const call = `${receiver}.${names.join(".")}(${values.join(", ")})`;
  const noun = nounFor(example.sdk.typescript);

  const statements = [];
  const kind = sdk.name(method.result);
  if (kind === "EventStream") {
    // A stream in manual mode stops after a number of events with no answer.
    const acknowledge =
      example.query.ack === "manual"
        ? `// Call ${receiver}.events.acknowledgeStream() after you process each event.\n`
        : "";
    statements.push(
      `const events = ${call};`,
      "let received = 0;",
      acknowledge +
        "for await (const { event, cursor } of events) {\nconsole.log(`Event ${event.id}: type ${event.type}, cursor ${cursor}`);\nreceived += 1;\nif (received === 10) break;\n}",
    );
  } else if (/(CursorPage|IndexedEventPage)$/.test(kind ?? "")) {
    const item = variable(singular(noun));
    const list = `${item}s`.replace(/ys$/, "ies");
    const print = printItem(
      sdk,
      item,
      sdk.argument(method.result),
      example.read.fields ?? [],
    );
    statements.push(
      `const ${list} = await ${call};`,
      `for await (const ${item} of ${list}) {\n${print}\n}`,
    );
  } else {
    const data = sdk.property(method.result, "data");
    const prints = [];
    if (data && sdk.name(data) === "ArrayBuffer") {
      imports.add('import { writeFile } from "node:fs/promises";');
      prints.push(
        'await writeFile("media.bin", new Uint8Array(response.data));',
        'console.log("Saved media.bin,", response.data.byteLength, "bytes");',
      );
    } else if (FILES[example.read.kind]) {
      const file = /Call/.test(example.operationId)
        ? "calls.csv"
        : FILES[example.read.kind];
      imports.add('import { writeFile } from "node:fs/promises";');
      const field = ["csv", "body"].find((name) => sdk.property(data, name));
      const csv = field ? `response.data.${field}` : "response.data";
      prints.push(
        `await writeFile("${file}", ${csv});`,
        `console.log("Saved ${file}");`,
      );
      const cursor = follow(
        sdk,
        { source: "response.data", type: data },
        "nextCursor",
      );
      if (cursor)
        prints.push(
          `if (${cursor.source}) {\nconsole.log("Next cursor:", ${cursor.source});\n}`,
        );
    } else prints.push(...printResponse(sdk, method, example, noun));
    const isUsed = prints.some((line) => line.includes("response"));
    statements.push(
      `${isUsed ? "const response = " : ""}await ${call};`,
      ...prints,
    );
    if (!isUsed)
      statements.push(
        names.at(-1).startsWith("delete")
          ? `console.log("${title(words(noun))} deleted");`
          : 'console.log("Done");',
      );
  }

  const credential = client.credential
    ? `credential: { type: "${client.credential}", value: "{{POLYMORFA_API_KEY}}" },`
    : "";
  const code = `${[...imports].join("\n")}
import { ${[clientName, "PolymorfaError"].sort().join(", ")} } from "@polymorfa/sdk";

const ${client.variable} = new ${clientName}({${client.credential ? `\n${credential}` : ""} region: "eu" });
${projectId === undefined ? "" : `const project = platform.project(${JSON.stringify(projectId)});\n`}
try {
${statements.join("\n")}
} catch (error) {
if (!(error instanceof PolymorfaError)) throw error;
const { status, code, message, requestId } = error;
console.error("Request failed:", { status, code, message, requestId });
process.exitCode = 1;
}
`;
  return {
    code: await format(code.trimStart(), { parser: "typescript" }),
    replaced,
  };
}
