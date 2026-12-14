// Generates contracts/doc-examples/rust.json from contracts/doc-examples/cases.json.
//
//   node scripts/doc-examples/rust/generate.mjs            render, compile, run and write the file
//   node scripts/doc-examples/rust/generate.mjs --check    fail when the committed file is stale
//   node scripts/doc-examples/rust/generate.mjs --verify   compile and run every committed program
//
// Needs rustup and network access to crates.io. harness/rust-toolchain.toml pins the toolchain.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { EXCEPTIONS } from "./exceptions.mjs";
import { placeJson, render } from "./program.mjs";
import { SdkModel } from "./sdk-model.mjs";
import { Mismatch } from "./values.mjs";
import { verify } from "./verify.mjs";

const here = import.meta.dirname;
const root = resolve(here, "../../..");
const harness = resolve(here, "harness");
const VERSION = "0.1.0";
const target = resolve(root, "contracts/doc-examples/rust.json");
const casesFile =
  process.env.DOC_EXAMPLES_CASES ??
  resolve(root, "contracts/doc-examples/cases.json");
const mode = process.argv[2];
if (mode && !["--check", "--verify"].includes(mode))
  throw new Error(`Unknown option ${mode}`);

const cases = JSON.parse(readFileSync(casesFile, "utf8"));
const seconds = (from) => `${((performance.now() - from) / 1000).toFixed(1)} s`;

/** rustdoc's description of the crate from the registry. It is reused until the lock changes. */
function loadModel() {
  mkdirSync(resolve(harness, "src/generated"), { recursive: true });
  const cargo = (...args) =>
    execFileSync("cargo", args, {
      cwd: harness,
      // rustdoc's JSON output is not stable yet, so the pinned toolchain has to be told to allow it.
      env: { ...process.env, RUSTC_BOOTSTRAP: "1" },
      encoding: "utf8",
      maxBuffer: 1 << 28,
      stdio: ["ignore", "pipe", "pipe"],
    });
  cargo(
    ..."rustdoc --locked --package polymorfa-sdk --lib -- -Z unstable-options --output-format json".split(
      " ",
    ),
  );
  const { target_directory: directory } = JSON.parse(
    cargo(..."metadata --locked --no-deps --format-version 1".split(" ")),
  );
  const model = new SdkModel(
    JSON.parse(
      readFileSync(resolve(directory, "doc/polymorfa_sdk.json"), "utf8"),
    ),
  );
  if (model.version !== VERSION)
    throw new Error(`The lock file has polymorfa-sdk ${model.version}`);
  return model;
}

function rustfmt(files) {
  execFileSync("rustfmt", ["--edition", "2021", ...files], {
    cwd: harness,
    stdio: ["ignore", "inherit", "inherit"],
  });
}

const TEXT = /"(?:[^"\\]|\\.)*"/g;
/** Format every program. rustfmt gives up on a statement with a text it cannot fit, so those
 *  texts are shortened for a second pass and put back afterwards. */
function format(programs) {
  const directory = resolve(harness, "work/format");
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  const file = (id) => resolve(directory, `${id}.rs`);
  for (const [id, program] of programs) writeFileSync(file(id), program.source);
  rustfmt([...programs.keys()].map(file));
  const overflowing = [];
  for (const [id, program] of programs) {
    program.code = readFileSync(file(id), "utf8");
    if (program.code.split("\n").some((line) => line.length > 100))
      overflowing.push(id);
  }
  const texts = new Map();
  for (const id of overflowing) {
    const found = [];
    writeFileSync(
      file(id),
      programs.get(id).source.replace(TEXT, (text) => {
        if (text.length < 60) return text;
        found.push(text);
        return `"__long_text_${String(found.length - 1).padStart(30, "0")}__"`;
      }),
    );
    texts.set(id, found);
  }
  if (overflowing.length) rustfmt(overflowing.map(file));
  for (const id of overflowing)
    programs.get(id).code = readFileSync(file(id), "utf8").replace(
      /"__long_text_(\d+)__"/g,
      (_, index) => texts.get(id)[Number(index)],
    );
  for (const program of programs.values())
    program.code = placeJson(program.code, program.json);
}

function renderAll(model) {
  const programs = new Map(),
    omitted = {},
    failures = [];
  for (const entry of cases) {
    if (programs.has(entry.id)) continue;
    try {
      const program = render(entry, model);
      if (program.untyped.length)
        console.warn(
          `${entry.id}: untyped value: ${program.untyped.join("; ")}`,
        );
      programs.set(entry.id, { entry, ...program });
    } catch (error) {
      if (error instanceof Mismatch) omitted[entry.id] = error.message;
      else failures.push(`${entry.id}: ${error.stack}`);
    }
  }
  if (failures.length) throw new Error(failures.join("\n"));
  format(programs);
  return { programs, omitted };
}

const sorted = (value) =>
  Object.fromEntries(
    Object.entries(value).toSorted(([a], [b]) => (a < b ? -1 : 1)),
  );
const catalogue = (examples, omitted) => ({
  language: "rust",
  package: "polymorfa-sdk",
  version: VERSION,
  install: [
    `cargo add polymorfa-sdk@${VERSION} serde_json futures-util base64`,
    "cargo add tokio --features macros,rt-multi-thread",
  ].join("\n"),
  examples: sorted(examples),
  omitted: sorted(omitted),
});

const started = performance.now();
const model = loadModel();
if (mode === "--verify") {
  const committed = JSON.parse(readFileSync(target, "utf8"));
  const byId = new Map(cases.map((entry) => [entry.id, entry]));
  const programs = new Map(
    Object.entries(committed.examples).map(([id, example]) => [
      id,
      { entry: byId.get(id), code: example.code },
    ]),
  );
  const requests = await verify({
    harness,
    root,
    programs,
    exceptions: EXCEPTIONS,
    model,
  });
  for (const [id, request] of requests)
    if (
      JSON.stringify(request) !== JSON.stringify(committed.examples[id].request)
    )
      throw new Error(`${id}: the committed request differs from the one sent`);
  console.log(
    `rust: ${programs.size} programs verified in ${seconds(started)}`,
  );
} else {
  const { programs, omitted } = renderAll(model);
  if (mode === "--check") {
    const committed = JSON.parse(readFileSync(target, "utf8"));
    const examples = Object.fromEntries(
      [...programs].map(([id, program]) => [
        id,
        { code: program.code, request: committed.examples[id]?.request },
      ]),
    );
    if (
      JSON.stringify(catalogue(examples, omitted)) !== JSON.stringify(committed)
    )
      throw new Error(
        "contracts/doc-examples/rust.json is stale. Run node scripts/doc-examples/rust/generate.mjs.",
      );
  } else {
    const requests = await verify({
      harness,
      root,
      programs,
      exceptions: EXCEPTIONS,
      model,
    });
    const examples = Object.fromEntries(
      [...programs].map(([id, program]) => [
        id,
        { code: program.code, request: requests.get(id) },
      ]),
    );
    writeFileSync(
      target,
      `${JSON.stringify(catalogue(examples, omitted), null, 2)}\n`,
    );
  }
  for (const [id, reason] of Object.entries(omitted))
    console.log(`omitted ${id}: ${reason}`);
  console.log(
    `rust: ${programs.size} examples, ${Object.keys(omitted).length} omitted, ${seconds(started)}`,
  );
}
