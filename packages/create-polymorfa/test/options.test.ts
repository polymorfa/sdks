import {
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { parse, projectName, writeProject } from "../src/options.js";

const dirs: string[] = [];
function temp() {
  const dir = mkdtempSync(join(tmpdir(), "polymorfa-test-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});
it("reads unattended selections", () => {
  expect(
    parse([
      "shop",
      "-y",
      "--stack",
      "express",
      "--region=br",
      "--template",
      "agent",
      "-p",
      "pnpm",
      "--skip-install",
      "--skip-git",
    ]),
  ).toMatchObject({
    target: "shop",
    stack: "express",
    region: "br",
    template: "agent",
    manager: "pnpm",
    yes: true,
    "skip-install": true,
    "skip-git": true,
  });
});
it.each([
  "",
  "..",
  "../outside",
  ".env",
  "/root",
  "dir/name",
  "My App",
  "bad;id",
  "con",
  "node_modules",
  "a".repeat(101),
])("rejects invalid name %j", (name) => {
  expect(() => projectName(name)).toThrow();
});
it.each(
  [
    ["foo", "bar"],
    ["--region", "us"],
    ["--stack", "react"],
    ["--template", "other"],
    ["-p", "npm && echo"],
    ["--force"],
    ["--stack"],
  ].map((args) => ({ args })),
)("rejects unsupported arguments $args", ({ args }) => {
  expect(() => parse(args)).toThrow();
});
it("allows an empty directory but never replaces generated files", () => {
  const dir = temp();
  writeProject(dir, { "lib/main.ts": "first" });
  expect(() => writeProject(dir, { "lib/main.ts": "second" })).toThrow();
  expect(readFileSync(join(dir, "lib/main.ts"), "utf8")).toBe("first");
});
it("refuses directories containing hidden files", () => {
  const dir = temp();
  writeFileSync(join(dir, ".env"), "existing");
  expect(() => writeProject(dir, { "README.md": "new" })).toThrow();
});
it("does not write through directory symlinks", () => {
  const link = join(temp(), "app");
  symlinkSync(temp(), link, "junction");
  expect(() => writeProject(link, { "README.md": "new" })).toThrow();
});

it.each(["typescript", "go", "python", "php", "rust", "dotnet"])(
  "accepts the %s SDK",
  (language) => {
    expect(
      parse([
        "project",
        "-l",
        language,
        "--template",
        "agent",
        "--region",
        "br",
        "-y",
      ]),
    ).toMatchObject({ language, template: "agent", region: "br" });
  },
);
it.each(
  [
    ["--language", "java"],
    ["-l", "python", "--stack", "hono"],
    ["-l", "rust", "-p", "npm"],
  ].map((args) => ({ args })),
)("rejects incompatible choices $args", ({ args }) => {
  expect(() => parse(args)).toThrow();
});
