// Reads the published package's type declarations. Argument order, typed
// request fields and readable response fields all come from here.
import { resolve } from "node:path";
import ts from "typescript";

export const compilerOptions = {
  strict: true,
  noUnusedLocals: true,
  noImplicitReturns: true,
  exactOptionalPropertyTypes: true,
  noUncheckedIndexedAccess: true,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  target: ts.ScriptTarget.ES2022,
  lib: ["lib.es2023.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
  types: ["node"],
  // The package's own declarations are published as they are.
  skipLibCheck: true,
};

/** A compiler host that also serves programs held in memory. */
export function memoryHost(files, directory) {
  const host = ts.createCompilerHost(compilerOptions);
  const { fileExists, readFile, getSourceFile } = host;
  host.getCurrentDirectory = () => directory;
  host.fileExists = (name) => files.has(name) || fileExists(name);
  host.readFile = (name) => files.get(name) ?? readFile(name);
  host.getSourceFile = (name, ...rest) =>
    files.has(name)
      ? ts.createSourceFile(name, files.get(name), rest[0], true)
      : getSourceFile(name, ...rest);
  return host;
}

export function loadSdk(directory) {
  const entry = resolve(directory, "clients.ts");
  const files = new Map([
    [
      entry,
      `import * as sdk from "@polymorfa/sdk";
export declare const Client: sdk.Client;
export declare const Project: sdk.Client<"project">;
export declare const MessagingClient: sdk.MessagingClient;
export declare const BridgeClient: sdk.BridgeClient;
export declare const SystemClient: sdk.SystemClient;
`,
    ],
  ]);
  const program = ts.createProgram(
    [entry],
    compilerOptions,
    memoryHost(files, directory),
  );
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(entry);
  const clients = new Map(
    checker
      .getExportsOfModule(checker.getSymbolAtLocation(source))
      .map((symbol) => [symbol.name, checker.getTypeOfSymbol(symbol)]),
  );

  const bare = (type) => checker.getNonNullableType(type);
  const property = (type, name) => {
    const symbol = checker.getPropertyOfType(bare(type), name);
    return symbol && checker.getTypeOfSymbol(symbol);
  };
  const has = (type, flag) => {
    const inner = bare(type);
    return (inner.isUnion() ? inner.types : [inner]).some(
      (part) => part.flags & flag,
    );
  };
  const SCALAR =
    ts.TypeFlags.StringLike |
    ts.TypeFlags.NumberLike |
    ts.TypeFlags.BooleanLike;

  /** One value of a type, for responses that the API spec does not describe. */
  function sample(type, name = "value", depth = 0) {
    const inner = bare(type);
    const part = inner.isUnion() ? inner.types[0] : inner;
    if (part.isLiteral()) return part.value;
    if (part.flags & ts.TypeFlags.BooleanLike) return true;
    if (part.flags & ts.TypeFlags.NumberLike) return 1;
    if (part.flags & ts.TypeFlags.StringLike) return `${name}_1`;
    if (checker.isArrayType(part))
      return [sample(checker.getTypeArguments(part)[0], name, depth + 1)];
    if (!(part.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)))
      return {};
    return Object.fromEntries(
      checker
        .getPropertiesOfType(part)
        .filter(
          (symbol) => depth < 5 || !(symbol.flags & ts.SymbolFlags.Optional),
        )
        .map((symbol) => [
          symbol.name,
          sample(checker.getTypeOfSymbol(symbol), symbol.name, depth + 1),
        ]),
    );
  }

  /** Methods that differ by client take `...args`, typed as a labelled tuple. */
  const tupleParameters = (type) =>
    checker.getTypeArguments(type).map((element, index) => ({
      name: type.target.labeledElementDeclarations[index].name.text,
      optional: Boolean(
        type.target.elementFlags[index] & ts.ElementFlags.Optional,
      ),
      type: element,
    }));

  return {
    /** The last overload of `MessagingClient.messages.send`. */
    method(path, isProject = path.includes(".project(projectId).")) {
      const [client, ...names] = path
        .replace("project(projectId).", "")
        .split(".");
      let type = clients.get(isProject ? "Project" : client);
      for (const name of names) type = type && property(type, name);
      const signature = type?.getCallSignatures().at(-1);
      if (!signature) return undefined;
      const result = signature.getReturnType();
      return {
        isPromise: result.symbol?.name === "Promise",
        result:
          result.symbol?.name === "Promise"
            ? checker.getTypeArguments(result)[0]
            : result,
        parameters: signature.getParameters().flatMap((symbol) => {
          const type = checker.getTypeOfSymbol(symbol);
          if (checker.isTupleType(type)) return tupleParameters(type);
          const { questionToken, initializer } = symbol.valueDeclaration;
          return {
            name: symbol.name,
            optional: Boolean(questionToken || initializer),
            type,
          };
        }),
      };
    },
    property,
    bare,
    name: (type) => bare(type).symbol?.name ?? bare(type).aliasSymbol?.name,
    argument: (type) => checker.getTypeArguments(bare(type))[0],
    element(type) {
      const inner = bare(type);
      return checker.isArrayType(inner) || checker.isTupleType(inner)
        ? checker.getTypeArguments(inner)[0]
        : undefined;
    },
    isNullable: (type) => bare(type) !== type,
    isVoid: (type) =>
      Boolean(type.flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined)),
    isScalar: (type) => has(type, SCALAR),
    isString: (type) => has(type, ts.TypeFlags.StringLike),
    isBoolean: (type) => has(type, ts.TypeFlags.BooleanLike),
    isNumber: (type) => has(type, ts.TypeFlags.NumberLike),
    /** `Record<string, unknown>`: the package does not describe the fields. */
    isRecord: (type) =>
      checker.getPropertiesOfType(bare(type)).length === 0 &&
      Boolean(checker.getIndexTypeOfType(bare(type), ts.IndexKind.String)),
    properties: (type) =>
      checker
        .getPropertiesOfType(bare(type))
        .map((symbol) => [symbol.name, checker.getTypeOfSymbol(symbol)]),
    /** The values a string must have, when the type lists them. */
    choices(type) {
      const inner = bare(type);
      const parts = inner.isUnion() ? inner.types : [inner];
      return parts.every((part) => part.isStringLiteral())
        ? parts.map((part) => part.value)
        : [];
    },
    required: (type) =>
      bare(type).isUnion()
        ? []
        : checker
            .getPropertiesOfType(bare(type))
            .filter((symbol) => !(symbol.flags & ts.SymbolFlags.Optional))
            .map((symbol) => symbol.name),
    sample,
  };
}
