// Turns a JSON request value into the Rust expression that serializes to it.
import { showType } from "./sdk-model.mjs";

/** A value the SDK type cannot produce. The message says why. */
export class Mismatch extends Error {}

export const quote = (text) =>
  `"${[...text]
    .map((char) => {
      if (char === "\n") return "\\n";
      if (char === "\r") return "\\r";
      if (char === "\t") return "\\t";
      if (char === '"' || char === "\\") return `\\${char}`;
      return char;
    })
    .join("")}"`;

const isObject = (value) =>
  !!value && typeof value === "object" && !Array.isArray(value);
const keysOf = (value) => Object.keys(value).join(", ");

/** What a program imports. Reports a clash instead of shadowing a name. */
export class Imports {
  #paths = new Map();
  constructor(model) {
    this.model = model;
  }
  add(path) {
    const name = path.split("::").at(-1);
    const existing = this.#paths.get(name);
    if (existing && existing !== path)
      throw new Error(`Both ${existing} and ${path} would be imported`);
    this.#paths.set(name, path);
    return name;
  }
  type(id) {
    const path = this.model.importPath(id);
    if (!path)
      throw new Mismatch(
        `${this.model.item(id)?.name} is not exported by the crate`,
      );
    return this.add(path.join("::"));
  }
  /** A public type of the crate by its name. */
  named(name) {
    return this.type(this.model.typeNamed(name).id);
  }
  render() {
    const modules = new Map();
    for (const path of this.#paths.values()) {
      const at = path.lastIndexOf("::");
      const module = path.slice(0, at);
      modules.set(module, [...(modules.get(module) ?? []), path.slice(at + 2)]);
    }
    const line = ([module, names]) =>
      `use ${module}::${names.length > 1 ? `{${names.toSorted().join(", ")}}` : names[0]};`;
    const standard = [...modules].filter(([module]) => /^std\b/.test(module));
    const external = [...modules].filter(([module]) => !/^std\b/.test(module));
    return [standard, external]
      .filter((group) => group.length)
      .map((group) => group.map(line).join("\n"))
      .join("\n\n");
  }
  /** Keep only what a discarded attempt did not add. */
  snapshot() {
    return new Map(this.#paths);
  }
  restore(snapshot) {
    this.#paths = snapshot;
  }
}

/**
 * Types whose JSON is not the plain serde form of their fields. Each entry maps the JSON to the
 * variant and fields to write, or to a finished expression.
 */
const SPECIAL = {
  // BRL centavos with a fixed offset that the SDK adds.
  PaymentOrderAmount: (value) => {
    if (value.offset !== 100) throw new Mismatch("BRL offset must be 100");
    const { offset: _, ...fields } = value;
    return { fields };
  },
  HmsConfiguration: ({ enabled, ...fields }) =>
    enabled ? { variant: "Enabled", fields } : { variant: "Disabled", fields },
  AudienceSegmentCondition: ({ field, operator, ...rest }) => {
    if (field === "campaign") return { variant: "Campaign", fields: rest };
    if (field === "consent") return { variant: "ConsentEquals", fields: rest };
    const variants = {
      tag: { contains: "TagContains", in: "TagIn", exists: "TagExists" },
      attribute: {
        equals: "AttributeEquals",
        contains: "AttributeText",
        before: "AttributeText",
        after: "AttributeText",
        in: "AttributeIn",
        greater_than: "AttributeCompare",
        less_than: "AttributeCompare",
        exists: "AttributeExists",
      },
    };
    const variant = variants[field]?.[operator];
    if (!variant) throw new Mismatch(`no condition for ${field} ${operator}`);
    return {
      variant,
      fields: /Text|Compare/.test(variant) ? { operator, ...rest } : rest,
    };
  },
  ResolveIdentityParams: (value) =>
    "username" in value
      ? {
          variant: "Username",
          fields: {
            username: value.username,
            ...("usernameKey" in value ? { key: value.usernameKey } : {}),
          },
        }
      : "phoneNumber" in value
        ? { variant: "PhoneNumber", fields: value.phoneNumber }
        : { variant: "Id", fields: value.id },
  CampaignBlueprintVersion: (value) => ({ expression: `${value}.into()` }),
  TemplateDefinitionVersion: (value) => ({ expression: `${value}.into()` }),
};

const only = (value, ...keys) => {
  const given = Object.keys(value);
  return given.length === keys.length && keys.every((key) => key in value);
};

/** The crate's own constructors, where they say the same thing in fewer lines. */
const CONSTRUCTORS = {
  ConversationReference: (value, name) =>
    only(value, "phoneNumber")
      ? `${name()}::phone(${quote(value.phoneNumber)})`
      : only(value, "id")
        ? `${name()}::id(${quote(value.id)})`
        : only(value, "bsuid")
          ? `${name()}::bsuid(${quote(value.bsuid)})`
          : undefined,
  // A text message. Other fields keep the constructor's values.
  SendMessageRequest: (value, name, encode) => {
    const { conversation, content, ...rest } = value;
    if (!content || !only(content, "text") || Object.keys(rest).length)
      return undefined;
    const to = encode("ConversationReference", conversation);
    return `${name()}::text(${to}, ${quote(content.text)})`;
  },
  MediaContent: (value, name) =>
    only(value, "url")
      ? `${name()}::url(${quote(value.url)})`
      : only(value, "base64")
        ? `${name()}::base64(${quote(value.base64)})`
        : undefined,
  SetStickerFavoriteRequest: (value, name, encode) => {
    if (value.favorite === false)
      return `${name()}::remove(${quote(value.fileSha256)})`;
    const descriptor = encode("StickerDescriptor", value.descriptor);
    return `${name()}::add(${quote(value.fileSha256)}, ${descriptor})`;
  },
};
/** Wrappers that convert from the type they flatten when nothing else is set. */
const CONVERTS = {
  ImageMediaContent: "media",
  VideoMediaContent: "media",
  StickerContent: "source",
};

export class Encoder {
  constructor(model, imports) {
    this.model = model;
    this.imports = imports;
    /** Values written through an `Unrecognized` variant because no typed one fits. */
    this.untyped = [];
  }

  encode(type, value, at = "value") {
    const fail = (reason) => {
      throw new Mismatch(`${at}: ${reason}`);
    };
    const text = JSON.stringify(value)?.slice(0, 80);
    switch (type.kind) {
      case "ref":
        return type.to.name === "str"
          ? this.encode(type.to, value, at)
          : `&${this.encode(type.to, value, at)}`;
      case "primitive":
        return this.#primitive(type.name, value, fail);
      case "slice":
      case "array":
        if (!Array.isArray(value)) fail(`expected a list, not ${text}`);
        return `[${value.map((item, i) => this.encode(type.args[0], item, `${at}[${i}]`)).join(", ")}]`;
      case "impl":
        if (type.name === "Into") {
          if (type.args[0].name === "String" && typeof value === "string")
            return quote(value);
        }
        return fail(`cannot write ${showType(type)}`);
      case "path":
        break;
      default:
        fail(`cannot write ${showType(type)}`);
    }
    const [first, second] = type.args;
    switch (type.name) {
      case "String":
        if (typeof value !== "string") fail(`expected text, not ${text}`);
        return `${quote(value)}.into()`;
      case "Option":
        return value === null
          ? "None"
          : `Some(${this.encode(first, value, at)})`;
      case "Vec":
        // A query joins a list with commas.
        if (at.startsWith("query.") && typeof value === "string")
          return this.encode(type, value.split(","), at);
        if (!Array.isArray(value)) fail(`expected a list, not ${text}`);
        return value.length
          ? `vec![${value.map((item, i) => this.encode(first, item, `${at}[${i}]`)).join(", ")}]`
          : "vec![]";
      case "BTreeMap":
      case "HashMap": {
        if (!isObject(value)) fail(`expected an object, not ${text}`);
        this.imports.add(`std::collections::${type.name}`);
        const entries = Object.entries(value).map(
          ([key, item]) =>
            `(${this.encode(first, key, at)}, ${this.encode(second, item, `${at}.${key}`)})`,
        );
        return entries.length
          ? `${type.name}::from([${entries.join(", ")}])`
          : `${type.name}::new()`;
      }
      case "Value":
        this.imports.add("serde_json::json");
        return `json!(${JSON.stringify(value)})`;
      case "Map": {
        this.imports.add("serde_json::json");
        return fail("serde_json::Map is not supported here");
      }
      case "Number":
        if (typeof value !== "number") fail(`expected a number, not ${text}`);
        if (!Number.isInteger(value)) fail("expected a whole number");
        return `${value}.into()`;
    }
    const code = this.#shape(type, value, at, fail);
    return type.boxed ? `Box::new(${code})` : code;
  }

  #primitive(name, given, fail) {
    let value = given;
    // A query is text on the wire, where the SDK often has a number or a flag.
    if (typeof given === "string" && name !== "str")
      if (name === "bool" ? /^(true|false)$/.test(given) : /^\d+$/.test(given))
        value = JSON.parse(given);
    if (name === "str") {
      if (typeof value !== "string") fail("expected text");
      return quote(value);
    }
    if (name === "bool") {
      if (typeof value !== "boolean") fail("expected true or false");
      return String(value);
    }
    if (typeof value !== "number") fail(`expected a number for ${name}`);
    if (name.startsWith("f"))
      return Number.isInteger(value) ? `${value}.0` : String(value);
    if (!Number.isInteger(value) || (name.startsWith("u") && value < 0))
      fail(`expected a whole number for ${name}`);
    const limit = { u8: 255, i8: 127, u16: 65535, i16: 32767 }[name];
    if (limit && value > limit) fail(`${value} does not fit ${name}`);
    return String(value).replace(
      /(?<=\d)(?=(\d{3})+$)/g,
      value < 10_000 ? "" : "_",
    );
  }

  #shape(type, value, at, fail) {
    const shape = this.model.shape(type);
    if (!shape) return fail(`cannot write ${showType(type)}`);
    const name = () => this.imports.type(type.id);
    const special = SPECIAL[shape.name]?.(value);
    if (special?.expression) return special.expression;
    if (isObject(value)) {
      const code = CONSTRUCTORS[shape.name]?.(value, name, (other, item) =>
        this.encode(this.model.typeNamed(other), item, at),
      );
      if (code) return code;
    }
    if (shape.kind === "enum") {
      if (special) {
        const variant = shape.variants.find((v) => v.name === special.variant);
        return this.#variant(type, shape, variant, special.fields, at);
      }
      return this.#enum(type, shape, value, at, fail);
    }
    if (shape.kind === "tuple") return fail(`${shape.name} has no constructor`);
    if (!isObject(value)) return fail(`expected an object for ${shape.name}`);
    const { code, used } = this.#object(
      type,
      shape,
      special?.fields ?? value,
      at,
    );
    this.#requireAll(special?.fields ?? value, used, shape.name, at);
    return code;
  }
  #requireAll(value, used, name, at) {
    const extra = Object.keys(value).filter((key) => !used.has(key));
    if (extra.length)
      throw new Mismatch(`${at}: ${name} has no field for ${extra.join(", ")}`);
  }

  #object(type, shape, value, at) {
    const convert = CONVERTS[shape.name];
    if (convert) {
      const field = shape.fields.find((item) => item.name === convert);
      const before = this.imports.snapshot();
      const inner = this.#flattened(field.type, value, at);
      const rest = shape.fields.filter((item) => item !== field);
      if (!rest.some((item) => item.wire in value)) {
        // `into` has to know its source, which a constructor or a variant names.
        if (/^\w+::/.test(inner.code))
          return { code: `${inner.code}.into()`, used: inner.used };
      }
      this.imports.restore(before);
    }
    const name = this.imports.type(type.id);
    const { written, used, omitted } = this.#fields(shape, value, at);
    if (shape.hidden)
      throw new Mismatch(`${at}: ${shape.name} has private fields`);
    if (!omitted.length)
      return { code: `${name} { ${written.join(", ")} }`, used };
    const replaceable =
      shape.hasDefault && omitted.every((field) => field.optional);
    if (!replaceable && omitted.some((field) => !field.optional))
      throw new Mismatch(
        `${at}: ${shape.name} requires ${omitted
          .filter((field) => !field.optional)
          .map((field) => field.wire)
          .join(", ")}`,
      );
    if (!written.length && replaceable)
      return { code: `${name}::default()`, used };
    return {
      code: `${name} { ${[
        ...written,
        ...(replaceable
          ? ["..Default::default()"]
          : omitted.map((field) => `${field.name}: None`)),
      ].join(", ")} }`,
      used,
    };
  }

  /** Write each field that the JSON has, in the order the struct declares them. */
  #fields(shape, value, at) {
    const written = [],
      used = new Set(),
      omitted = [];
    const typed = new Set();
    const named = new Set(
      shape.fields.filter((field) => !field.flatten).map((field) => field.wire),
    );
    // An open map takes what is left after every typed field, flattened ones included.
    const isMap = (type) => type.name === "BTreeMap" || type.name === "HashMap";
    for (const field of shape.fields)
      if (field.flatten && !isMap(field.type))
        this.#wireNames(
          this.model.shape(
            field.type.name === "Option" ? field.type.args[0] : field.type,
          ),
        ).forEach((key) => typed.add(key));
    for (const item of shape.fields) {
      const field = this.#isNestedParameters(shape, item, value)
        ? { ...item, flatten: true }
        : item;
      if (field.flatten) {
        const rest = Object.fromEntries(
          Object.entries(value).filter(
            ([key]) =>
              !named.has(key) && !(isMap(field.type) && typed.has(key)),
          ),
        );
        if (
          isMap(field.type) &&
          shape.hasDefault &&
          !Object.keys(rest).length
        ) {
          omitted.push({ ...field, optional: true });
          continue;
        }
        if (field.type.name === "Option" && !Object.keys(rest).length) {
          omitted.push({ ...field, optional: true });
          continue;
        }
        const inner = this.#flattened(
          field.type.name === "Option" ? field.type.args[0] : field.type,
          rest,
          at,
        );
        inner.used.forEach((key) => used.add(key));
        written.push({
          key: [...inner.used][0] ?? "",
          code: `${field.name}: ${field.type.name === "Option" ? `Some(${inner.code})` : inner.code}`,
        });
        continue;
      }
      if (!(field.wire in value)) {
        const isOption = field.type.name === "Option";
        if (
          isOption &&
          !field.skipsNone &&
          shape.traits.includes("Serialize") &&
          !shape.customSerialize
        )
          throw new Mismatch(
            `${at}: ${shape.name} always sends ${field.wire}, as null when it is not set`,
          );
        omitted.push({
          ...field,
          optional:
            isOption ||
            (shape.hasDefault &&
              (field.skipsNone || !shape.traits.includes("Serialize"))),
        });
        continue;
      }
      used.add(field.wire);
      const given = value[field.wire];
      if (
        given === null &&
        field.type.name === "Option" &&
        field.skipsNone &&
        field.type.args[0].name !== "Option"
      )
        throw new Mismatch(
          `${at}: ${shape.name} cannot send ${field.wire} as null`,
        );
      const code =
        given === null && field.type.args?.[0]?.name === "Option"
          ? "Some(None)"
          : this.encode(field.type, given, `${at}.${field.wire}`);
      written.push({ key: field.wire, code: `${field.name}: ${code}` });
    }
    // Keep the order of the request, which puts a name first.
    const order = Object.keys(value);
    const ordered = written
      .toSorted((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
      .map((item) => item.code);
    return { written: ordered, used, omitted };
  }

  /** Query structs group shared filters in a field of their own. */
  #isNestedParameters(shape, field, value) {
    if (shape.traits.includes("Serialize") || field.wire in value) return false;
    const inner = field.type.kind === "path" && this.model.shape(field.type);
    return inner?.kind === "struct" && !inner.traits.includes("Serialize");
  }

  /** A flattened field takes the keys it knows and leaves the others to its container. */
  #flattened(type, value, at) {
    if (type.name === "BTreeMap" || type.name === "HashMap")
      return {
        code: this.encode(type, value, at),
        used: new Set(Object.keys(value)),
      };
    const shape = this.model.shape(type);
    if (!shape) throw new Mismatch(`${at}: cannot flatten ${showType(type)}`);
    if (shape.kind === "struct") {
      const keys = new Set(this.#wireNames(shape));
      const own = Object.fromEntries(
        Object.entries(value).filter(([key]) => keys.has(key)),
      );
      return {
        code: this.encode(type, own, at),
        used: new Set(Object.keys(own)),
      };
    }
    // Enum: the variant that uses the most keys wins, as long as it can be written.
    const names = [
      ...new Set(
        shape.variants.flatMap((variant) => [
          ...(shape.container.tag ? [shape.container.tag] : []),
          ...variant.fields.flatMap((field) =>
            field.flatten || variant.style === "tuple"
              ? this.#wireNames(this.model.shape(field.type))
              : [field.wire],
          ),
        ]),
      ),
    ];
    const own = Object.fromEntries(
      Object.entries(value).filter(([key]) => names.includes(key)),
    );
    return {
      code: this.encode(type, own, at),
      used: new Set(Object.keys(own)),
    };
  }
  #wireNames(shape) {
    if (!shape) return [];
    const fields = shape.fields ?? shape.variants.flatMap((v) => v.fields);
    return [
      ...(shape.container.tag ? [shape.container.tag] : []),
      ...fields.flatMap((field) =>
        field.flatten
          ? this.#wireNames(this.model.shape(field.type))
          : [field.wire],
      ),
    ];
  }

  #enum(type, shape, value, at, fail) {
    const name = () => this.imports.type(type.id);
    const typed = shape.variants.filter(
      (v) => !/^Un(recognized|known)$/.test(v.name),
    );
    const tag = shape.container.tag;
    const reasons = [];
    const attempt = (variant, fields) => {
      const before = this.imports.snapshot();
      const untyped = this.untyped.length;
      try {
        const code = this.#variant(type, shape, variant, fields, at);
        return { code, untyped: this.untyped.length - untyped };
      } catch (error) {
        if (!(error instanceof Mismatch)) throw error;
        this.imports.restore(before);
        this.untyped.length = untyped;
        reasons.push(`${variant.name}: ${error.message}`);
        return undefined;
      }
    };
    if (shape.container.untagged) {
      for (const variant of typed) {
        const found = attempt(variant, value);
        if (found && !found.untyped) return found.code;
      }
    } else if (tag) {
      if (isObject(value)) {
        const variant = typed.find((item) => item.wire === value[tag]);
        if (variant) {
          const { [tag]: _, ...rest } = value;
          const content = shape.container.content;
          const found = attempt(variant, content ? rest[content] : rest);
          if (found) return found.code;
        } else reasons.push(`no variant for ${tag} ${value[tag]}`);
      }
    } else if (typeof value === "string") {
      const variant = typed.find(
        (item) => item.style === "unit" && item.wire === value,
      );
      if (variant) return `${name()}::${variant.name}`;
      reasons.push(`no variant for ${value}`);
    } else if (isObject(value) && Object.keys(value).length === 1) {
      const [key, inner] = Object.entries(value)[0];
      const variant = typed.find((item) => item.wire === key);
      const found = variant && attempt(variant, inner);
      if (found) return found.code;
    }
    const fallback = shape.variants.find((v) => v.name === "Unrecognized");
    if (fallback) {
      const code = this.encode(fallback.fields[0].type, value, at);
      this.untyped.push(`${at}: ${shape.name}: ${reasons.join("; ")}`);
      return `${name()}::Unrecognized(${code})`;
    }
    return fail(
      `no ${shape.name} variant fits ${isObject(value) ? keysOf(value) : JSON.stringify(value)} (${reasons.join("; ")})`,
    );
  }

  #variant(type, shape, variant, value, at) {
    const name = `${this.imports.type(type.id)}::${variant.name}`;
    if (variant.style === "unit") {
      if (isObject(value) && Object.keys(value).length)
        throw new Mismatch(`${at}: ${variant.name} takes no fields`);
      return name;
    }
    if (variant.style === "tuple") {
      if (variant.fields.length !== 1)
        throw new Mismatch(`${at}: ${variant.name} has several values`);
      return `${name}(${this.encode(variant.fields[0].type, value, at)})`;
    }
    if (!isObject(value))
      throw new Mismatch(`${at}: ${variant.name} needs an object`);
    const { written, used, omitted } = this.#fields(
      {
        ...shape,
        hasDefault: false,
        name: `${shape.name}::${variant.name}`,
        fields: variant.fields,
      },
      value,
      at,
    );
    this.#requireAll(value, used, variant.name, at);
    const missing = omitted.filter((field) => !field.optional);
    if (missing.length)
      throw new Mismatch(
        `${at}: ${variant.name} requires ${missing.map((field) => field.wire).join(", ")}`,
      );
    return `${name} { ${[...written, ...omitted.map((field) => `${field.name}: None`)].join(", ")} }`;
  }
}
