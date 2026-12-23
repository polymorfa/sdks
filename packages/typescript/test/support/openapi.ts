import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface Schema {
  readonly $ref?: string;
  readonly type?: string;
  readonly enum?: readonly unknown[];
  readonly nullable?: boolean;
  readonly properties?: Readonly<Record<string, Schema>>;
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean | Schema;
  readonly items?: Schema;
  readonly allOf?: readonly Schema[];
  readonly oneOf?: readonly Schema[];
  readonly anyOf?: readonly Schema[];
}

export interface OpenApiDocument {
  readonly paths: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly components: { readonly schemas: Readonly<Record<string, Schema>> };
}

export const root = resolve(import.meta.dirname, "../../../..");
const readContract = (name: string) =>
  JSON.parse(
    readFileSync(resolve(root, `contracts/${name}.json`), "utf8"),
  ) as OpenApiDocument;

/** The pinned contract, plus the username operations waiting for an API merge. */
export function load(family: "messaging" | "platform"): OpenApiDocument {
  const pinned = readContract(`openapi.${family}`);
  if (family === "platform") return pinned;
  const usernames = readContract("usernames.candidate");
  return {
    paths: { ...pinned.paths, ...usernames.paths },
    components: {
      schemas: {
        ...pinned.components.schemas,
        ...usernames.components.schemas,
      },
    },
  };
}

export function resolveRef(document: OpenApiDocument, schema: Schema): Schema {
  if (schema.$ref === undefined) return schema;
  const name = schema.$ref.split("/").pop()!;
  const target = document.components.schemas[name];
  if (target === undefined) throw new Error(`Unresolved ${schema.$ref}`);
  return resolveRef(document, target);
}

/** Merges the parts of an `allOf` object schema into one. */
export function flatten(document: OpenApiDocument, input: Schema): Schema {
  const schema = resolveRef(document, input);
  if (schema.allOf === undefined) return schema;
  const parts = schema.allOf.map((part) => flatten(document, part));
  return {
    type: "object",
    properties: Object.assign({}, ...parts.map((part) => part.properties)),
    required: parts.flatMap((part) => part.required ?? []),
  };
}

/** Validates a value against the OpenAPI subset the specs use. */
export function violations(
  document: OpenApiDocument,
  input: Schema,
  value: unknown,
  path = "$",
): string[] {
  const schema = resolveRef(document, input);
  if (value === null)
    return schema.nullable === true || schema.enum?.includes(null) === true
      ? []
      : [`${path} is null but not nullable`];
  if (schema.allOf)
    return schema.allOf.flatMap((part) =>
      violations(document, part, value, path),
    );
  const alternatives = schema.oneOf ?? schema.anyOf;
  if (alternatives)
    return alternatives.some(
      (part) => violations(document, part, value, path).length === 0,
    )
      ? []
      : [`${path} matches no alternative`];
  if (schema.enum && !schema.enum.includes(value))
    return [`${path}=${JSON.stringify(value)} is outside the enum`];
  switch (schema.type) {
    case "string":
      return typeof value === "string" ? [] : [`${path} is not a string`];
    case "integer":
      return Number.isInteger(value) ? [] : [`${path} is not an integer`];
    case "number":
      return typeof value === "number" ? [] : [`${path} is not a number`];
    case "boolean":
      return typeof value === "boolean" ? [] : [`${path} is not a boolean`];
    case "array":
      return Array.isArray(value)
        ? value.flatMap((item, index) =>
            violations(document, schema.items ?? {}, item, `${path}[${index}]`),
          )
        : [`${path} is not an array`];
  }
  if (schema.type !== "object" && schema.properties === undefined) return [];
  if (typeof value !== "object" || Array.isArray(value))
    return [`${path} is not an object`];
  const record = value as Record<string, unknown>;
  const properties = schema.properties ?? {};
  return [
    ...(schema.required ?? [])
      .filter((key) => !(key in record))
      .map((key) => `${path}.${key} is required`),
    ...Object.entries(record).flatMap(([key, item]) =>
      key in properties
        ? violations(document, properties[key]!, item, `${path}.${key}`)
        : schema.additionalProperties === false
          ? [`${path}.${key} is not in the contract`]
          : [],
    ),
  ];
}
