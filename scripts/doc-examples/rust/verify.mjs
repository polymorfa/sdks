// Compiles every program in one crate, runs each one against a recording server and compares the
// request it sent with the case.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { responseFor } from "./responses.mjs";

/** A credential the SDK accepts as well formed: random-looking bytes and their CRC-32. */
function credential(prefix) {
  const body = createHash("sha256").update(`doc-examples ${prefix}`).digest();
  let crc = 0xffffffff;
  for (const byte of body) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return `${prefix}${Buffer.concat([body, sum]).toString("base64url")}`;
}

const PLACEHOLDER = /\{\{([A-Za-z0-9_]+)\}\}/g;
/** The SDK checks some IDs before it sends them, so a placeholder stands in as a valid value. */
const VALID = {
  catalogId: "102938475610293",
  confirmationCode: "ABCD-1234",
  offset: "1200",
  participantId: "84726153",
};
function standIn(name) {
  if (VALID[name]) return VALID[name];
  const digest = createHash("sha256").update(name).digest("hex");
  if (/phone/i.test(name))
    return `+1555${String(parseInt(digest.slice(0, 8), 16) % 1e7).padStart(7, "0")}`;
  return [
    digest.slice(0, 8),
    digest.slice(8, 12),
    `4${digest.slice(13, 16)}`,
    `8${digest.slice(17, 20)}`,
    digest.slice(20, 32),
  ].join("-");
}

const replaceOnce = (code, from, to, id) => {
  if (code.split(from).length !== 2)
    throw new Error(`${id}: expected ${JSON.stringify(from)} once`);
  return code.replace(from, () => to);
};
/** The shown program with the server, the credential and the placeholders filled in. */
function instrument(id, code, isPlaceholder) {
  let source = replaceOnce(code, "async fn main()", "pub async fn main()", id);
  source = replaceOnce(
    source,
    "region: MessagingRegion::Eu,",
    "region: MessagingRegion::Eu,\n            base_url: crate::origin(),",
    id,
  );
  source = source
    .replace(
      'project_token("{{POLYMORFA_API_KEY}}")',
      "project_token(crate::PROJECT_TOKEN)",
    )
    .replace(
      'team_api_key("{{POLYMORFA_API_KEY}}")',
      "team_api_key(crate::API_KEY)",
    );
  return source.replace(PLACEHOLDER, (text, name) =>
    isPlaceholder.has(name) ? standIn(name) : text,
  );
}

const placeholdersIn = (entry) => {
  // `{{name}}` is also WhatsApp's own variable syntax inside a template text. Only a value that
  // is a placeholder and nothing else is one for the reader to fill in.
  const names = new Set(["projectId"]);
  const visit = (value) => {
    if (typeof value === "string") {
      const name = /^\{\{([A-Za-z0-9_]+)\}\}$/.exec(value)?.[1];
      if (name) names.add(name);
    } else if (value && typeof value === "object")
      Object.values(value).forEach(visit);
  };
  visit([entry.pathParams, entry.query, entry.body]);
  for (const [, name] of (entry.idempotencyKey ?? "").matchAll(PLACEHOLDER))
    names.add(name);
  return names;
};

const FILES = {
  "group-picture.jpg": Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  "photo.enc": Buffer.from("encrypted photo"),
};

async function record(entry, response) {
  const requests = [];
  const server = createServer(async (incoming, outgoing) => {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    requests.push({
      method: incoming.method,
      url: new URL(incoming.url, "http://localhost"),
      headers: incoming.headers,
      body: Buffer.concat(chunks),
    });
    const { status, headers, body } =
      requests.length > 1 && response.next ? response.next : response;
    outgoing.writeHead(status, headers).end(body);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return {
    server,
    requests,
    origin: `http://127.0.0.1:${server.address().port}`,
  };
}

function received(request, placeholders) {
  const back = new Map(
    [...placeholders].map((name) => [standIn(name), `{{${name}}}`]),
  );
  const restore = (value) =>
    typeof value === "string"
      ? (back.get(value) ?? value)
      : Array.isArray(value)
        ? value.map(restore)
        : value && typeof value === "object"
          ? Object.fromEntries(
              Object.entries(value).map(([key, item]) => [key, restore(item)]),
            )
          : value;
  const query = {};
  for (const name of new Set(request.url.searchParams.keys())) {
    const values = request.url.searchParams.getAll(name).map(restore);
    query[name] = values.length > 1 ? values : values[0];
  }
  const result = {
    method: request.method,
    path: request.url.pathname
      .split("/")
      .map((part) => restore(decodeURIComponent(part)))
      .join("/"),
    query,
  };
  const type = request.headers["content-type"] ?? "";
  if (type.startsWith("application/json") && request.body.length)
    result.body = restore(JSON.parse(request.body.toString("utf8")));
  if (request.headers["idempotency-key"]) result.idempotencyKey = true;
  return result;
}

const asText = (query) =>
  Object.fromEntries(
    Object.entries(query).map(([name, value]) => [
      name,
      Array.isArray(value)
        ? value.length > 1
          ? value.map(String)
          : String(value[0])
        : String(value),
    ]),
  );
/** A list is sent as one comma-separated value when the contract says so. */
const separate = (sent, expected) =>
  Object.fromEntries(
    Object.entries(sent).map(([name, value]) => [
      name,
      Array.isArray(expected[name]) && typeof value === "string"
        ? value.split(",")
        : value,
    ]),
  );
const unpadded = (value) =>
  JSON.parse(
    JSON.stringify(value, (key, item) =>
      key === "fileEncSha256"
        ? item.replace(/=+$/, "").replaceAll("+", "-").replaceAll("/", "_")
        : item,
    ) ?? "null",
  );

function differences(entry, request, sent, code) {
  const found = [];
  const same = (label, actual, expected) => {
    if (!isDeepStrictEqual(actual, expected))
      found.push(
        `${label}: sent ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`,
      );
  };
  same("method", request.method, entry.method);
  same(
    "path",
    request.path,
    entry.path.replace(/\{([^{}]+)\}/g, (_, name) =>
      String(entry.pathParams[name]),
    ),
  );
  // The API reads this hash in either base64 alphabet, with or without padding.
  same(
    "query",
    unpadded(asText(separate(request.query, entry.query))),
    unpadded(asText(entry.query)),
  );
  // An optional body with no fields and no body at all are the same request.
  const empty = (body) =>
    body && typeof body === "object" && !Object.keys(body).length
      ? undefined
      : body;
  same("body", unpadded(empty(request.body)), unpadded(empty(entry.body)));
  const type = sent.headers["content-type"]?.split(";")[0];
  if (
    entry.contentType &&
    (request.body !== undefined || !entry.contentType.includes("json"))
  )
    same("content type", type, entry.contentType);
  const key = sent.headers["idempotency-key"];
  const wanted = /idempotency_key: Some\("([^"]+)"/.exec(code)?.[1];
  if (entry.idempotencyKey)
    same(
      "idempotency key",
      key,
      entry.idempotencyKey.replace(PLACEHOLDER, (_, name) => standIn(name)),
    );
  else if (entry.acceptsIdempotencyKey) {
    if (!wanted) found.push("the program sets no idempotency key");
    same("idempotency key", key, wanted);
  } else if (key)
    found.push("sends an idempotency key the operation does not take");
  return found;
}

export async function verify({ harness, root, programs, exceptions, model }) {
  const generated = resolve(harness, "src/generated");
  rmSync(generated, { recursive: true, force: true });
  mkdirSync(generated, { recursive: true });
  const ids = [...programs.keys()];
  const moduleOf = (id) => `case_${ids.indexOf(id)}`;
  for (const [id, { entry, code }] of programs)
    writeFileSync(
      resolve(generated, `${moduleOf(id)}.rs`),
      instrument(id, code, placeholdersIn(entry)),
    );
  writeFileSync(
    resolve(generated, "mod.rs"),
    [
      ...ids.map((id) => `mod ${moduleOf(id)};`),
      "pub fn run(id: &str) -> Result<(), Box<dyn std::error::Error>> {",
      "    match id {",
      ...ids.map((id) => `        "${id}" => ${moduleOf(id)}::main()?,`),
      '        _ => return Err(format!("no program for {id}").into()),',
      "    }",
      "    Ok(())",
      "}",
      "",
    ].join("\n"),
  );
  const environment = {
    ...process.env,
    DOC_EXAMPLES_API_KEY: credential("pmfa_"),
    DOC_EXAMPLES_PROJECT_TOKEN: credential("pmfa_pt_"),
  };
  let started = performance.now();
  const cargo = (args, stdio) =>
    execFileSync("cargo", args, {
      cwd: harness,
      env: environment,
      encoding: "utf8",
      stdio,
    });
  cargo(["build", "--locked", "--quiet"], ["ignore", "inherit", "inherit"]);
  const { target_directory: directory } = JSON.parse(
    cargo(
      ["metadata", "--locked", "--no-deps", "--format-version", "1"],
      ["ignore", "pipe", "inherit"],
    ),
  );
  console.log(
    `compiled in ${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
  started = performance.now();

  const specs = Object.fromEntries(
    ["messaging", "platform"].map((family) => [
      family,
      JSON.parse(
        readFileSync(resolve(root, `contracts/openapi.${family}.json`), "utf8"),
      ),
    ]),
  );
  const work = resolve(harness, "work/run");
  rmSync(work, { recursive: true, force: true });
  const results = new Map(),
    failures = [];
  const runOne = async (id) => {
    const { entry, code } = programs.get(id);
    const method = model.resolve(
      exceptions[entry.operationId]?.method ?? entry.sdk.rust,
    );
    const placeholders = placeholdersIn(entry);
    const exception = exceptions[entry.operationId] ?? {};
    const known = {
      projectId: /^\{\{|^$/.test(
        entry.query.projectId ?? entry.body?.projectId ?? "",
      )
        ? standIn("projectId")
        : (entry.query.projectId ?? entry.body?.projectId),
    };
    const response = {
      ...responseFor(specs[entry.family], entry, known, method.output, model),
      ...exception.response?.(entry),
    };
    if (exception.data) {
      const body = JSON.parse(response.body);
      response.body = JSON.stringify(exception.data(body));
    }
    const directoryOf = resolve(work, moduleOf(id));
    mkdirSync(directoryOf, { recursive: true });
    for (const [name, bytes] of Object.entries(FILES))
      writeFileSync(resolve(directoryOf, name), bytes);
    const { server, requests, origin } = await record(entry, response);
    const child = spawn(resolve(directory, "debug/doc-examples"), [id], {
      cwd: directoryOf,
      env: { ...environment, DOC_EXAMPLES_ORIGIN: origin },
      timeout: 30_000,
    });
    let output = "",
      errors = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (errors += chunk));
    const status = await new Promise((done) => child.on("close", done));
    server.closeAllConnections();
    server.close();
    const problems = [];
    if (status !== 0)
      problems.push(`exit ${status}: ${errors.trim().slice(0, 600)}`);
    else if (!output.trim()) problems.push("printed nothing");
    if (requests.length !== (exception.requests ?? 1))
      problems.push(`sent ${requests.length} requests`);
    if (requests.length) {
      const request = received(requests[0], placeholders);
      problems.push(...differences(entry, request, requests[0], code));
      results.set(id, request);
    }
    if (process.env.DOC_EXAMPLES_OUTPUT)
      writeFileSync(resolve(directoryOf, "stdout.txt"), `${id}\n${output}`);
    if (problems.length)
      failures.push(
        `${id}: ${problems.join("\n    ")}${status ? `\n    response ${String(response.body).slice(0, 700)}` : ""}`,
      );
  };
  const queue = [...ids];
  await Promise.all(
    Array.from({ length: Math.min(12, availableParallelism()) }, async () => {
      for (let id; (id = queue.shift());) await runOne(id);
    }),
  );
  console.log(
    `ran ${ids.length} programs in ${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
  if (failures.length)
    throw new Error(
      `${failures.length} programs failed:\n${failures.toSorted().join("\n")}`,
    );
  return results;
}
