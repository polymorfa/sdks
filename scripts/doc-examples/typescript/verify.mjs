// Type-checks every program in one strict batch, then runs each one in this
// process against a local server and compares the recorded request.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { format } from "node:util";
import ts from "typescript";
import {
  contractRequest,
  differences,
  runValues,
  testCredential,
  withPlaceholders,
} from "./cases.mjs";
import { usesProject } from "./render.mjs";
import { responseFor } from "./responses.mjs";
import { compilerOptions, memoryHost } from "./sdk.mjs";
import { startServer } from "./server.mjs";

const ORIGINS = {
  platform: "https://eu.platform.polymorfa.com",
  messaging: "https://eu.messaging.polymorfa.com",
};

const fileName = (id) => id.replace(/[^\w-]/g, "_");

/** Compiles the programs to JavaScript. Returns problems by case. */
function compile(programs, directory, output) {
  const files = new Map(
    programs.map(({ id, code }) => [
      resolve(directory, "programs", `${fileName(id)}.mts`),
      code,
    ]),
  );
  const options = {
    ...compilerOptions,
    rootDir: resolve(directory, "programs"),
    outDir: output,
  };
  const program = ts.createProgram(
    [...files.keys()],
    options,
    memoryHost(files, directory),
  );
  const problems = ts.getPreEmitDiagnostics(program).map((diagnostic) => {
    const text = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
    const file = diagnostic.file?.fileName.split("/").at(-1) ?? "";
    const line = diagnostic.file
      ? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start).line + 1
      : 0;
    return `${file}:${line} ${text}`;
  });
  program.emit();
  return problems;
}

async function run({ sdk, example, values, replaced, file, server }) {
  const response = responseFor(sdk, example, usesProject(sdk, example));
  const requests = server.expect(response);
  const printed = { log: [], error: [] };
  const { log, error } = console;
  console.log = (...values) => printed.log.push(format(...values));
  console.error = (...values) => printed.error.push(format(...values));
  const problems = [];
  let request;
  try {
    let timer;
    await Promise.race([
      import(pathToFileURL(file).href),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timed out")), 10_000);
      }),
    ]).finally(() => clearTimeout(timer));
  } catch (cause) {
    problems.push(`threw ${cause.stack ?? cause}`);
  } finally {
    Object.assign(console, { log, error });
    process.exitCode = undefined;
  }
  if (printed.error.length) problems.push(printed.error.join(" | "));
  if (requests.length !== 1)
    problems.push(`sent ${requests.length} requests instead of 1`);
  else {
    request = withPlaceholders(requests[0], values);
    problems.push(...differences(example, request, replaced));
  }
  if (!printed.log.length) problems.push("printed nothing");
  if (printed.log.some((line) => /\bundefined\b|\[object/.test(line)))
    problems.push(`printed ${JSON.stringify(printed.log)}`);
  return {
    problems,
    request: request && contractRequest(example, request),
    output: printed.log,
  };
}

/** Returns the recorded request and the problems for each program. */
export async function verify(sdk, programs, directory) {
  const output = resolve(directory, "out");
  rmSync(output, { recursive: true, force: true });
  mkdirSync(output, { recursive: true });
  writeFileSync(resolve(output, "group-picture.jpg"), "example\n");
  const compileProblems = compile(programs, directory, output);

  const server = await startServer();
  const { fetch } = globalThis;
  const hosts = new Set();
  // The programs use the real API hosts. Only the network call is redirected.
  globalThis.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    hosts.add(url.origin);
    const local = new URL(url.pathname + url.search, server.origin);
    return fetch(
      input instanceof Request ? new Request(local, input) : local,
      init,
    );
  };
  const previous = process.cwd();
  process.chdir(output);
  const results = new Map();
  try {
    for (const { id, code, example, replaced } of programs) {
      // Fill in the placeholders that the SDK validates, as the docs do.
      const source = resolve(output, `${fileName(id)}.mjs`);
      const values = runValues(code);
      if (code.includes('type: "projectToken"'))
        values.set("{{POLYMORFA_API_KEY}}", testCredential("pmfa_pt_"));
      let program = readFileSync(source, "utf8");
      for (const [placeholder, value] of values)
        program = program.replaceAll(placeholder, value);
      writeFileSync(source, program);
      hosts.clear();
      const result = await run({
        sdk,
        example,
        values,
        replaced,
        file: source,
        server,
      });
      const unknown = [...hosts].filter(
        (host) => !Object.values(ORIGINS).includes(host),
      );
      if (unknown.length) result.problems.push(`called ${unknown}`);
      results.set(id, { ...result, code });
    }
  } finally {
    process.chdir(previous);
    globalThis.fetch = fetch;
    server.close();
  }
  return { compileProblems, results };
}
