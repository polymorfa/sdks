// Reads the published crate's public API from rustdoc's JSON output.
//
// The JSON holds every public type, its serde attributes and every method signature, so the
// generator works from the crate the reader installs instead of a copied list of names.

import { Mismatch } from "./values.mjs";

export const CRATE = "polymorfa_sdk";
const FORMAT = 37; // Rust 1.85, pinned in harness/rust-toolchain.toml.

/** `#[serde(rename_all = "camelCase", tag = "type")]` as `{ rename_all: "camelCase", tag: "type" }`. */
function serde(attributes) {
  const found = {};
  for (const attribute of attributes) {
    const body = /^#\[serde\((.*)\)\]$/s.exec(attribute)?.[1];
    if (!body) continue;
    for (const [, name, value] of body.matchAll(
      /(\w+)(?:\s*=\s*"((?:[^"\\]|\\.)*)")?/g,
    ))
      found[name] = value ?? true;
  }
  return found;
}

const KEYWORDS = new Set(
  "as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return static struct super trait true type unsafe use where while abstract become box do final macro override priv try typeof unsized virtual yield gen".split(
    " ",
  ),
);
/** A name as Rust source writes it. */
export const identifier = (name) => (KEYWORDS.has(name) ? `r#${name}` : name);

const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1);

/** serde's own renaming rules, for a snake_case field or a PascalCase variant. */
function rename(name, rule, isVariant) {
  if (!rule) return name;
  // serde splits a variant before every capital letter, so `A1b` and `URL` differ from English.
  const parts = isVariant
    ? name.split(/(?=[A-Z])/).map((word) => word.toLowerCase())
    : name.split("_");
  switch (rule) {
    case "lowercase":
      return isVariant ? name.toLowerCase() : name;
    case "UPPERCASE":
      return name.toUpperCase();
    case "PascalCase":
      return isVariant ? name : parts.map(capital).join("");
    case "camelCase":
      return isVariant
        ? name.charAt(0).toLowerCase() + name.slice(1)
        : parts.map((word, i) => (i ? capital(word) : word)).join("");
    case "snake_case":
      return parts.join("_");
    case "SCREAMING_SNAKE_CASE":
      return parts.join("_").toUpperCase();
    case "kebab-case":
      return parts.join("-");
    case "SCREAMING-KEBAB-CASE":
      return parts.join("-").toUpperCase();
    default:
      throw new Error(`Unknown serde rename rule ${rule}`);
  }
}

export class SdkModel {
  constructor(document) {
    if (document.format_version !== FORMAT)
      throw new Error(
        `rustdoc JSON format ${document.format_version} is not the expected ${FORMAT}`,
      );
    this.index = document.index;
    this.paths = document.paths;
    this.root = document.root;
    this.version = document.crate_version;
    this.#indexPublicPaths();
  }

  #indexPublicPaths() {
    this.publicPaths = new Map();
    const visit = (moduleId, path, seen) => {
      if (seen.has(moduleId)) return;
      const items = this.index[moduleId]?.inner.module?.items ?? [];
      for (const id of items) {
        const item = this.index[id];
        if (!item || item.visibility !== "public") continue;
        const use = item.inner.use;
        if (use) {
          if (use.is_glob) visit(use.id, path, new Set([...seen, moduleId]));
          else this.#addPath(use.id, [...path, use.name]);
        } else if (item.inner.module)
          visit(id, [...path, item.name], new Set([...seen, moduleId]));
        else this.#addPath(id, [...path, item.name]);
      }
    };
    visit(this.root, [CRATE], new Set());
  }
  #addPath(id, path) {
    const all = this.publicPaths.get(id) ?? [];
    all.push(path);
    this.publicPaths.set(id, all);
  }

  /** The path a reader would import: the crate root, then `models`, then the owning module. */
  importPath(id) {
    const all = this.publicPaths.get(id);
    if (!all) return undefined;
    const rank = (path) =>
      path.length === 2 ? 0 : path[1] === "models" ? 1 : 2;
    return all.toSorted(
      (a, b) => rank(a) - rank(b) || a.join().localeCompare(b.join()),
    )[0];
  }

  item(id) {
    return this.index[id];
  }

  /** A small type tree: { kind, name, id, args } with aliases and boxes resolved. */
  type(node, generics = {}) {
    if (!node) return { kind: "unit" };
    if (node.primitive) return { kind: "primitive", name: node.primitive };
    if (node.generic)
      return generics[node.generic] ?? { kind: "generic", name: node.generic };
    if (node.borrowed_ref)
      return { kind: "ref", to: this.type(node.borrowed_ref.type, generics) };
    if (node.tuple)
      return node.tuple.length
        ? { kind: "tuple", args: node.tuple.map((t) => this.type(t, generics)) }
        : { kind: "unit" };
    if (node.slice)
      return { kind: "slice", args: [this.type(node.slice, generics)] };
    if (node.array)
      return { kind: "array", args: [this.type(node.array.type, generics)] };
    if (node.impl_trait) {
      const bound = node.impl_trait.find((b) => b.trait_bound)?.trait_bound
        .trait;
      const list = bound?.args?.angle_bracketed;
      const first = list?.args?.find((arg) => arg.type)?.type;
      const output = list?.constraints?.find((c) => c.name === "Item")?.binding
        ?.equality?.type;
      return {
        kind: "impl",
        name: bound?.name,
        args: [first ?? output]
          .filter(Boolean)
          .map((t) => this.type(t, generics)),
      };
    }
    if (node.resolved_path) {
      const { id, name, args } = node.resolved_path;
      const list = (args?.angle_bracketed?.args ?? [])
        .filter((arg) => arg.type)
        .map((arg) => this.type(arg.type, generics));
      const item = this.index[id];
      if (item?.inner.type_alias) {
        const alias = item.inner.type_alias;
        const names = alias.generics.params
          .filter((param) => param.kind.type)
          .map((param) => param.name);
        return this.type(
          alias.type,
          Object.fromEntries(names.map((name, i) => [name, list[i]])),
        );
      }
      const short = name.split("::").at(-1);
      if (short === "Box") return { ...list[0], boxed: true };
      return { kind: "path", name: short, id, args: list };
    }
    return { kind: "other", node };
  }

  #genericsOf(type) {
    const item = this.index[type.id];
    const params =
      (item?.inner.struct ?? item?.inner.enum)?.generics.params ?? [];
    return Object.fromEntries(
      params
        .filter((param) => param.kind.type)
        .map((param, i) => [param.name, type.args[i]]),
    );
  }

  #field(id, rule, generics) {
    const item = this.index[id];
    const attributes = serde(item.attrs);
    return {
      name: identifier(item.name),
      wire: attributes.rename ?? rename(item.name, rule, false),
      public: item.visibility !== "crate",
      flatten: !!attributes.flatten,
      skipsNone: !!attributes.skip_serializing_if,
      serializeWith: attributes.serialize_with ?? attributes.with,
      deserializeWith: attributes.deserialize_with,
      hasDefault: "default" in attributes,
      skipped: !!attributes.skip || !!attributes.skip_serializing,
      type: this.type(item.inner.struct_field, generics),
      docs: item.docs,
    };
  }

  /** A struct or enum of this crate with serde names applied, or undefined for a foreign type. */
  shape(type) {
    const item = this.index[type?.id];
    if (!item || item.crate_id !== 0) return undefined;
    const container = serde(item.attrs);
    const generics = this.#genericsOf(type);
    const impls = (item.inner.struct ?? item.inner.enum)?.impls ?? [];
    const base = {
      name: item.name,
      container,
      hasDefault: this.#implements(impls, "Default"),
      traits: impls
        .map((id) => this.index[id]?.inner.impl?.trait?.name)
        .filter(Boolean),
      customSerialize: this.#customSerde(impls, "Serialize"),
      nonExhaustive: item.attrs.includes("#[non_exhaustive]"),
    };
    if (item.inner.struct) {
      const { kind } = item.inner.struct;
      if (kind === "unit") return { ...base, kind: "struct", fields: [] };
      if (kind.tuple)
        return {
          ...base,
          kind: "tuple",
          fields: kind.tuple.map(
            (id) => id !== null && this.#field(id, undefined, generics),
          ),
        };
      return {
        ...base,
        kind: "struct",
        hidden: kind.plain.has_stripped_fields,
        // A parameter struct without Serialize writes camelCase query names itself.
        fields: kind.plain.fields.map((id) =>
          this.#field(
            id,
            container.rename_all ??
              (base.traits.includes("Serialize") ? undefined : "camelCase"),
            generics,
          ),
        ),
      };
    }
    if (item.inner.enum)
      return {
        ...base,
        kind: "enum",
        variants: item.inner.enum.variants.map((id) => {
          const variant = this.index[id];
          const attributes = serde(variant.attrs);
          const { kind } = variant.inner.variant;
          const rule = attributes.rename_all ?? container.rename_all_fields;
          const fields = (kind.tuple ?? kind.struct?.fields ?? []).map(
            (field) => this.#field(field, rule, generics),
          );
          return {
            name: variant.name,
            wire:
              attributes.rename ??
              rename(variant.name, container.rename_all, true),
            style: kind.struct ? "struct" : kind.tuple ? "tuple" : "unit",
            untagged: !!container.untagged || !!attributes.untagged,
            fields,
          };
        }),
      };
    return undefined;
  }
  #implements(impls, trait) {
    return impls.some(
      (id) => this.index[id]?.inner.impl?.trait?.name === trait,
    );
  }
  #customSerde(impls, trait) {
    return impls.some((id) => {
      const implementation = this.index[id];
      return (
        implementation?.inner.impl?.trait?.name === trait &&
        !implementation.attrs.some((a) => a.includes("automatically_derived"))
      );
    });
  }

  /** Every inherent method of a type, by name, including the ones it reaches through Deref. */
  methods(typeId) {
    const item = this.index[typeId];
    const target = (item.inner.struct ?? item.inner.enum).impls
      .map((id) => this.index[id]?.inner.impl)
      .find((found) => found?.trait?.name === "Deref" && !found.blanket_impl);
    const targetId =
      target &&
      this.index[target.items.find((id) => this.index[id]?.name === "Target")]
        ?.inner.assoc_type?.type?.resolved_path?.id;
    const found = targetId ? this.methods(targetId) : new Map();
    for (const id of (item.inner.struct ?? item.inner.enum).impls) {
      const implementation = this.index[id]?.inner.impl;
      if (!implementation || implementation.trait) continue;
      for (const methodId of implementation.items) {
        const method = this.index[methodId];
        if (!method?.inner.function || method.visibility !== "public") continue;
        const { sig, generics, header } = method.inner.function;
        const bounds = Object.fromEntries(
          generics.params
            .filter((param) => param.kind.type)
            .map((param) => [
              param.name,
              this.type({ impl_trait: param.kind.type.bounds }),
            ]),
        );
        found.set(method.name, {
          name: method.name,
          docs: method.docs,
          isAsync: header.is_async,
          takesSelf: sig.inputs[0]?.[0] === "self",
          parameters: sig.inputs
            .filter(([name]) => name !== "self")
            .map(([name, type]) => ({ name, type: this.type(type, bounds) })),
          output: this.type(sig.output, bounds),
        });
      }
    }
    return found;
  }

  typeNamed(name) {
    const found = [...this.publicPaths].filter(
      ([, paths]) => paths[0].at(-1) === name,
    );
    if (found.length !== 1)
      throw new Error(`${found.length} public types are called ${name}`);
    return { kind: "path", name, id: Number(found[0][0]), args: [] };
  }

  findRoot(name) {
    for (const [id, paths] of this.publicPaths)
      if (paths.some((path) => path.length === 2 && path[1] === name))
        return Number(id);
    throw new Error(`${name} is not exported at the crate root`);
  }

  /** Follow `MessagingClient.chats.list` to its signature. */
  resolve(method) {
    const [client, ...rest] = method.replaceAll("()", "").split(".");
    const name = rest.pop();
    let id = this.findRoot(client);
    const accessors = [];
    for (const accessor of rest) {
      const found = this.methods(id).get(accessor);
      if (!found) throw new Mismatch(`${client} has no ${accessor}`);
      const fallible = found.output.name === "Result";
      const output = fallible ? found.output.args[0] : found.output;
      accessors.push({ ...found, fallible });
      id = output.id;
    }
    const found = this.methods(id).get(name);
    if (!found) throw new Mismatch(`${method} is not in the published crate`);
    return { client, accessors, ...found };
  }
}

export const showType = (type) =>
  type.kind === "ref"
    ? `&${showType(type.to)}`
    : type.kind === "unit"
      ? "()"
      : `${type.name ?? type.kind}${type.args?.length ? `<${type.args.map(showType).join(", ")}>` : ""}`;
