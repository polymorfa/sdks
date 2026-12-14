// Renders one case as a complete Rust program.
import { CRATE, showType } from "./sdk-model.mjs";
import { Encoder, Imports, Mismatch, quote } from "./values.mjs";
import { EXCEPTIONS } from "./exceptions.mjs";
import { readsOf } from "./output.mjs";

const camel = (name) => name.replace(/_(\w)/g, (_, char) => char.toUpperCase());
const snake = (name) =>
  name
    .replace(/(?<=[a-z0-9])(?=[A-Z])/g, "_")
    .replace(/(?<=[A-Z])(?=[A-Z][a-z])/g, "_")
    .toLowerCase();

const isText = (type) =>
  (type.kind === "ref" && type.to.name === "str") ||
  (type.kind === "impl" && type.name === "Into");
const isOptional = (type) => type.kind === "path" && type.name === "Option";
const isStruct = (type) =>
  type.kind === "ref" && type.to.kind === "path" && type.to.name !== "String";

/** Tracks which parts of the case the arguments have used, so nothing is dropped. */
class Request {
  constructor(entry) {
    this.path = Object.entries(entry.pathParams);
    this.query = { ...entry.query };
    this.body = entry.body;
    this.bodyFields = new Set();
  }
  takePath(name) {
    const at = this.path.findIndex(([key]) => key === name);
    return at < 0 ? undefined : this.path.splice(at, 1)[0][1];
  }
  nextPath() {
    return this.path.shift()?.[1];
  }
  /** A single value the SDK takes as its own argument. */
  takeField(name) {
    if (name in this.query) {
      const value = this.query[name];
      delete this.query[name];
      return value;
    }
    if (this.body && Object.hasOwn(this.body, name)) {
      this.bodyFields.add(name);
      return this.body[name];
    }
    return undefined;
  }
  /** The body without the fields that other arguments carry. */
  remainingBody() {
    if (!this.bodyFields.size) return this.body;
    return Object.fromEntries(
      Object.entries(this.body).filter(([name]) => !this.bodyFields.has(name)),
    );
  }
  takeBody() {
    this.body = undefined;
  }
  takeQuery() {
    const query = this.query;
    this.query = {};
    return query;
  }
  unused() {
    return [
      ...this.path.map(([name]) => `path ${name}`),
      ...Object.keys(this.query).map((name) => `query ${name}`),
      ...Object.keys(this.body ?? {})
        .filter((name) => !this.bodyFields.has(name))
        .map((name) => `body ${name}`),
    ];
  }
}

const omitKeys = (value, names = []) =>
  Object.fromEntries(
    Object.entries(value).filter(([name]) => !names.includes(name)),
  );

/** The variable that holds a request, named for what it is. */
function variableFor(typeName, isBody, operationId) {
  if (typeName === "SendMessageRequest") return "message";
  if (!isBody) return "params";
  if (/^(update|edit)/i.test(operationId)) return "changes";
  const created = /^Create([A-Z]\w*?)(Request|Body|Params|Parameters)?$/.exec(
    typeName,
  )?.[1];
  if (created)
    return snake(
      created.replace(/^(Platform|Project|Cloud|Business)(?=[A-Z])/, ""),
    );
  return "request";
}

function client(method, request, imports) {
  const name = imports.add(`${CRATE}::${method.client}`);
  imports.add(`${CRATE}::ClientOptions`);
  imports.add(`${CRATE}::MessagingRegion`);
  const options =
    "ClientOptions { region: MessagingRegion::Eu, ..Default::default() }";
  const credentialKind = { BridgeClient: "project_token" }[method.client];
  const credential = () => {
    imports.add(`${CRATE}::Credential`);
    return `Credential::${credentialKind ?? "team_api_key"}("{{POLYMORFA_API_KEY}}")?`;
  };
  if (method.client === "SystemClient") return `${name}::new(${options})?`;
  if (method.client === "ProjectClient") {
    const project =
      request.takePath("projectId") ?? request.takeField("projectId");
    if (project === undefined)
      throw new Mismatch("the case has no projectId for the project client");
    return `${name}::new(${credential()}, ${quote(project)}, ${options})?`;
  }
  return `${name}::new(${credential()}, ${options})?`;
}

/** The idempotency key a reader would replace with one from their own records. */
const keyFor = (entry) =>
  entry.idempotencyKey ??
  `${snake(entry.operationId).replaceAll("_", "-")}-1042`;

export function render(entry, model) {
  const exception = EXCEPTIONS[entry.operationId] ?? {};
  if (exception.omit) throw new Mismatch(exception.omit);
  const forProject = entry.query?.projectId ?? entry.body?.projectId;
  const method = model.resolve(
    (forProject && exception.projectMethod) ||
      (exception.method ?? entry.sdk.rust),
  );
  const imports = new Imports(model);
  const encoder = new Encoder(model, imports);
  const request = new Request({
    ...entry,
    query: omitKeys(entry.query, exception.implied),
  });
  // `otherErrors` is set by an exception whose program can also fail outside the SDK.
  const context = {
    entry,
    method,
    model,
    imports,
    encoder,
    request,
    otherErrors: false,
  };

  const construct = client(method, request, imports);
  const lets = [];
  context.lets = lets;
  const bind = (parameter) => {
    const { name, type } = parameter;
    const wire = exception.names?.[name] ?? camel(name);
    const custom = exception.arguments?.[name];
    if (custom) {
      const result = custom(context);
      if (result !== undefined) return result;
    }
    if (type.name === "RequestOptions") {
      imports.add(`${CRATE}::RequestOptions`);
      if (!entry.acceptsIdempotencyKey && !entry.idempotencyKey)
        return "RequestOptions::default()";
      lets.push(
        `let options = RequestOptions { idempotency_key: Some(${quote(keyFor(entry))}.into()), ..Default::default() };`,
      );
      return "options";
    }
    if (isText(type)) {
      const value =
        request.takePath(wire) ??
        (exception.names?.[name] || name === "project_id"
          ? undefined
          : request.nextPath()) ??
        request.takeField(wire) ??
        request.takeField(`${wire}Id`) ??
        exception.given?.[name];
      if (value === undefined)
        throw new Mismatch(
          `the SDK needs ${wire}, which the case does not have`,
        );
      return encoder.encode(type, value, wire);
    }
    if (isStruct(type) || (isOptional(type) && isStruct(type.args[0]))) {
      const target = (isOptional(type) ? type.args[0] : type).to;
      const typed = (value, at) => {
        const isBody = at === "body";
        const code = encoder.encode(target, value, at);
        // rustfmt keeps a struct on one line up to 18 characters of fields.
        const fields = /\{ (.*) \}/s.exec(code)?.[1] ?? "";
        if (code.length <= 60 && fields.length <= 18) return `&${code}`;
        const variable = variableFor(target.name, isBody, entry.operationId);
        lets.push(`let ${variable} = ${code};`);
        return `&${variable}`;
      };
      const wrap = (code) => (isOptional(type) ? `Some(${code})` : code);
      if (request.body !== undefined) {
        const whole = request.remainingBody();
        // `{ "rules": … }` is the argument `rules`.
        const body = Object.keys(whole).join() === wire ? whole[wire] : whole;
        const before = imports.snapshot();
        try {
          const code = typed(body, "body");
          request.takeBody();
          return wrap(code);
        } catch (error) {
          if (!(error instanceof Mismatch)) throw error;
          if (
            !Object.keys(request.query).length &&
            !/Param|Scope/.test(target.name)
          )
            throw error;
          imports.restore(before);
        }
      }
      if (isOptional(type) && !Object.keys(request.query).length) return "None";
      return wrap(typed(request.takeQuery(), "query"));
    }
    if (type.kind === "ref" && ["slice"].includes(type.to.kind)) {
      const value = request.takeField(wire);
      if (value === undefined)
        throw new Mismatch(
          `the SDK needs ${wire}, which the case does not have`,
        );
      return encoder.encode(type, value, wire);
    }
    const value = request.takePath(wire) ?? request.takeField(wire);
    if (value === undefined) {
      if (isOptional(type)) return "None";
      throw new Mismatch(`the SDK needs ${wire}, which the case does not have`);
    }
    return encoder.encode(type, value, wire);
  };

  const accessors = method.accessors.map(
    (accessor) =>
      `.${accessor.name}(${accessor.parameters.map(bind).join(", ")})${accessor.fallible ? "?" : ""}`,
  );
  const call = `client${accessors.join("")}.${method.name}(${method.parameters.map(bind).join(", ")})`;
  const unused = request.unused();
  if (unused.length)
    throw new Mismatch(
      `${showType(method.output)} ${method.name} cannot send ${unused.join(", ")}`,
    );

  const helper = exception.helper?.(context, call);
  const output = helper ?? exception.output?.(context) ?? readsOf(context);
  const binding = new RegExp(`\\b${output.binding?.split(" ").at(-1)}\\b`).test(
    output.lines?.join("\n"),
  )
    ? output.binding
    : "_";
  const failed = [
    "let Some(status) = error.status else {",
    `return Err(error${context.otherErrors ? ".into()" : ""});`,
    "};",
    'let code = error.code.as_deref().unwrap_or("unknown");',
    'let request_id = error.request_id.as_deref().unwrap_or("none");',
    'eprintln!("HTTP {status} {code}: {error}");',
    'eprintln!("Request ID: {request_id}");',
    "std::process::exit(1);",
  ];
  const opening = [
    `let client = ${construct};`,
    "",
    ...(lets.length ? [...lets, ""] : []),
  ];
  const main = helper
    ? [
        ...opening,
        `if let Err(error) = ${helper.name}(&client).await {`,
        ...failed,
        "}",
        "Ok(())",
      ]
    : [
        ...opening,
        `match ${call}${method.isAsync ? ".await" : ""} {`,
        `Ok(${binding}) => {`,
        ...output.lines,
        "}",
        "Err(error) => {",
        ...failed,
        "}",
        "}",
        "Ok(())",
      ];
  if (!context.otherErrors || helper) imports.add(`${CRATE}::Result`);
  const result = context.otherErrors
    ? "Result<(), Box<dyn std::error::Error>>"
    : "Result<()>";
  const { code, json } = liftJson(main.join("\n"));
  return {
    source: `${imports.render()}\n\n#[tokio::main]\nasync fn main() -> ${result} {\n${code}\n}\n${helper ? `\n${helper.code}\n` : ""}`,
    json,
    untyped: encoder.untyped,
  };
}

/** rustfmt leaves macro input alone, so JSON is held out and laid out afterwards. */
function liftJson(source) {
  const json = [];
  let code = "",
    from = 0;
  for (;;) {
    const at = source.indexOf("json!(", from);
    if (at < 0) return { code: code + source.slice(from), json };
    const start = at + "json!(".length;
    let depth = 1,
      end = start,
      quoted = false;
    for (; depth; end++) {
      const char = source[end];
      if (quoted) {
        if (char === "\\") end++;
        else if (char === '"') quoted = false;
      } else if (char === '"') quoted = true;
      else if (char === "(") depth++;
      else if (char === ")") depth--;
    }
    const text = source.slice(start, end - 1);
    json.push(JSON.parse(text));
    // As wide as the JSON, so rustfmt breaks the line where the JSON would not fit.
    const name = `__json_${json.length - 1}__`;
    const width = Math.min(spaced(json.at(-1)).length, 40);
    code += `${source.slice(from, at)}json!(${name.padEnd(width, "_")})`;
    from = end;
  }
}

const spaced = (value) =>
  Array.isArray(value)
    ? `[${value.map(spaced).join(", ")}]`
    : value && typeof value === "object"
      ? Object.keys(value).length
        ? `{ ${Object.entries(value)
            .map(([key, item]) => `${JSON.stringify(key)}: ${spaced(item)}`)
            .join(", ")} }`
        : "{}"
      : JSON.stringify(value);
const laidOut = (value, indent, room) => {
  const line = spaced(value);
  if (line.length <= room || !value || typeof value !== "object") return line;
  const inner = `${indent}    `;
  const items = Array.isArray(value)
    ? value.map((item) => `${inner}${laidOut(item, inner, 95 - inner.length)}`)
    : Object.entries(value).map(
        ([key, item]) =>
          `${inner}${JSON.stringify(key)}: ${laidOut(item, inner, 95 - inner.length - key.length - 4)}`,
      );
  const [open, close] = Array.isArray(value) ? "[]" : "{}";
  return `${open}\n${items.join(",\n")}\n${indent}${close}`;
};
/** Put the JSON back into formatted source. */
export function placeJson(source, json) {
  return source
    .split("\n")
    .map((line) =>
      line.replace(/__json_(\d+)__+/g, (text, index) => {
        const indent = /^ */.exec(line)[0];
        return laidOut(json[index], indent, 100 - (line.length - text.length));
      }),
    )
    .join("\n");
}
