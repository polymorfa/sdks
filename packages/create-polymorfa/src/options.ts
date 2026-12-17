import { languages } from "./native.js";
import { parseArgs } from "node:util";
import { basename, resolve, dirname, join } from "node:path";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { managers, modes, regions, stacks } from "./project.js";

export function projectName(target: string) {
  const name = target === "." ? basename(resolve(".")) : target;
  if (
    !/^[a-z0-9][a-z0-9_-]{0,99}$/.test(name) ||
    /^(node_modules|con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(name)
  )
    throw new Error(
      "Use a lowercase directory name with letters, numbers, dashes or underscores.",
    );
  return name;
}

function choice<T extends string>(
  value: string | undefined,
  options: readonly T[],
  flag: string,
) {
  if (value === undefined) return;
  const found = options.find((v) => v === value);
  if (!found)
    throw new Error("Choose --" + flag + " from " + options.join(", ") + ".");
  return found;
}
export function parse(args: string[]) {
  const { values: v, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
      yes: { type: "boolean", short: "y" },
      language: { type: "string", short: "l" },
      stack: { type: "string" },
      template: { type: "string" },
      region: { type: "string" },
      "package-manager": { type: "string", short: "p" },
      "skip-install": { type: "boolean" },
      "skip-git": { type: "boolean" },
      "dry-run": { type: "boolean" },
    },
  });
  if (positionals.length > 1) throw new Error("Provide a single project name.");
  const target = positionals[0];
  if (target !== undefined) projectName(target);
  const language = choice(v.language, languages, "language");
  if (
    language &&
    language !== "typescript" &&
    (v.stack !== undefined || v["package-manager"] !== undefined)
  )
    throw new Error("--stack and --package-manager only apply to TypeScript.");
  return {
    ...v,
    language,
    target,
    stack: choice(v.stack, stacks, "stack"),
    template: choice(v.template, modes, "template"),
    region: choice(v.region, regions, "region"),
    manager: choice(v["package-manager"], managers, "package-manager"),
  };
}
export function checkDirectory(dir: string) {
  const stat = lstatSync(dir, { throwIfNoEntry: false });
  if (stat && (!stat.isDirectory() || readdirSync(dir).length))
    throw new Error(
      "Choose a new or empty directory. Existing files are never overwritten.",
    );
}
export function writeProject(dir: string, files: Record<string, string>) {
  checkDirectory(dir);
  if (!existsSync(dir)) mkdirSync(dir);
  for (const [file, content] of Object.entries(files)) {
    const path = join(dir, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content, {
      flag: "wx",
      mode: file === ".env.local" ? 0o600 : 0o644,
    });
  }
}
