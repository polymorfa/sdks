// Shared by the TypeScript and Python generators: the cases, and what a
// correct recorded request looks like.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { format } from "prettier";

export const root = resolve(import.meta.dirname, "../../..");
const directory = resolve(root, "contracts/doc-examples");

/** Two guides can make the same request. It is one example. */
export const readCases = () => [
  ...new Map(
    JSON.parse(readFileSync(resolve(directory, "cases.json"), "utf8")).map(
      (example) => [example.id, example],
    ),
  ).values(),
];

const pad = (index, length) => String(index).padStart(length, "0");
const RUN_VALUES = [
  [/^POLYMORFA_API_KEY$/, () => testCredential("pmfa_")],
  [/^(phone|to)$|Phone$/i, (index) => `+1555987${pad(index, 4)}`],
  [
    /^(catalogId|participantId|offset)$/,
    (index) => `9081726354${pad(index, 2)}`,
  ],
  [/^confirmationCode$/, (index) => `K7QM-${pad(index, 4)}`],
  [/^callLinkToken$/, (index) => `callLinkToken${pad(index, 4)}`],
  [/ids?\d*$/i, (index) => `7d3c1e90-0000-4000-8000-${pad(index + 1, 12)}`],
];
/**
 * The SDK checks the format of some values before it sends anything. The docs
 * replace each placeholder with a real value, and so does a run. Every value
 * here is unique, so the recorded request can be turned back.
 */
export function runValues(code) {
  const names = new Set(
    [...code.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]),
  );
  return new Map(
    [...names].flatMap((name, index) => {
      const value = RUN_VALUES.find(([pattern]) => pattern.test(name))?.[1](
        index,
      );
      return value ? [[`{{${name}}}`, value]] : [];
    }),
  );
}

/** Puts the placeholders back into a recorded request. */
export function withPlaceholders(request, values) {
  let text = JSON.stringify(request);
  for (const [placeholder, value] of values)
    text = text.replaceAll(value, placeholder);
  return JSON.parse(text);
}

/** A credential with a valid checksum that no server has issued. */
export function testCredential(prefix) {
  const bytes = Buffer.alloc(24, "documentation-example");
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return prefix + Buffer.concat([bytes, checksum]).toString("base64url");
}

const text = (value) =>
  Array.isArray(value) ? value.map(String).join(",") : String(value);

/** The request a case describes, in the shape that the server records. */
export function expectedRequest(example) {
  const path = example.path.replace(/\{(\w+)\}/g, (_, name) =>
    String(example.pathParams[name]),
  );
  const key =
    example.idempotencyKey ??
    (example.acceptsIdempotencyKey ? true : undefined);
  return {
    method: example.method,
    path,
    query: Object.fromEntries(
      Object.entries(example.query).map(([name, value]) => [name, text(value)]),
    ),
    ...(example.body === undefined ? {} : { body: example.body }),
    ...(key === undefined ? {} : { idempotencyKey: key }),
  };
}

const sorted = (value) =>
  Array.isArray(value)
    ? value.map(sorted)
    : value && typeof value === "object"
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, sorted(value[key])]),
        )
      : value;
export const same = (left, right) =>
  JSON.stringify(sorted(left)) === JSON.stringify(sorted(right));

/** Lists what differs between the recorded request and the case. */
export function differences(example, recorded, replaced = {}) {
  const expected = withPlaceholders(
    expectedRequest(example),
    Object.entries(replaced).map(([placeholder, value]) => [
      String(value),
      placeholder,
    ]),
  );
  const problems = [];
  for (const name of ["method", "path", "query"])
    if (!same(expected[name], recorded[name]))
      problems.push(
        `${name}: sent ${JSON.stringify(recorded[name])}, case has ${JSON.stringify(expected[name])}`,
      );
  // An empty JSON object and no body are the same request to the API.
  const isEmpty = (body) => body === undefined || same(body, {});
  if (
    !same(expected.body ?? null, recorded.body ?? null) &&
    !(isEmpty(expected.body) && isEmpty(recorded.body))
  )
    problems.push(
      `body: sent ${JSON.stringify(recorded.body)}, case has ${JSON.stringify(expected.body)}`,
    );
  if (
    expected.idempotencyKey === true
      ? !recorded.idempotencyKey
      : expected.idempotencyKey !== undefined &&
        expected.idempotencyKey !== recorded.idempotencyKey
  )
    problems.push(
      `idempotency key: sent ${recorded.idempotencyKey}, case has ${expected.idempotencyKey}`,
    );
  if (
    example.contentType &&
    example.contentType !== "application/json" &&
    !recorded.contentType?.startsWith(example.contentType)
  )
    problems.push(
      `content type: sent ${recorded.contentType}, case has ${example.contentType}`,
    );
  return problems;
}

/** The recorded request in the published shape. */
export function contractRequest(example, recorded) {
  const { method, path, query, body, idempotencyKey } = recorded;
  return {
    method,
    path,
    query,
    ...(body === undefined ? {} : { body }),
    // A key the program or the SDK creates is different on every run.
    ...(idempotencyKey === undefined
      ? {}
      : { idempotencyKey: example.idempotencyKey ?? true }),
  };
}

/** The text of `contracts/doc-examples/<language>.json`. */
export async function contractText(header, examples, omitted) {
  const byKey = (entries) =>
    Object.fromEntries([...entries].sort(([a], [b]) => (a < b ? -1 : 1)));
  return format(
    JSON.stringify({
      ...header,
      examples: byKey(examples),
      omitted: byKey(omitted),
    }),
    { parser: "json" },
  );
}

export function finish(language, contents, isCheck) {
  const file = resolve(directory, `${language}.json`);
  if (!isCheck) {
    writeFileSync(file, contents);
    return;
  }
  let committed = "";
  try {
    committed = readFileSync(file, "utf8");
  } catch {}
  if (committed !== contents) {
    console.error(
      `contracts/doc-examples/${language}.json is stale. Run node scripts/doc-examples/${language}/generate.mjs`,
    );
    process.exitCode = 1;
  }
}
