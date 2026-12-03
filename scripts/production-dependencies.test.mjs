import assert from "node:assert/strict";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const modules = realpathSync(join(root, "node_modules"));
const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));

function insideModules(path) {
  const fromModules = relative(modules, path);
  return (
    fromModules !== ".." &&
    !fromModules.startsWith(`..${sep}`) &&
    !isAbsolute(fromModules)
  );
}

function dependency(parent, name) {
  const entry = realpathSync(parent.resolve(name));
  assert.ok(
    insideModules(entry),
    `${name} must resolve inside this checkout's installed graph`,
  );
  for (
    let directory = dirname(entry);
    directory !== modules && insideModules(directory);
    directory = dirname(directory)
  ) {
    const manifestPath = join(directory, "package.json");
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (manifest.name !== name) continue;
    return {
      path: manifestPath,
      manifest,
      require: createRequire(manifestPath),
    };
  }
  assert.fail(`No installed package manifest found for ${name}`);
}

const firestore = dependency(
  createRequire(join(root, "package.json")),
  "@google-cloud/firestore",
);
const api = dependency(firestore.require, "@google-cloud/firestore-api");
const gax = dependency(api.require, "google-gax");

test("the Firestore verification chain keeps its locked versions and production classification", () => {
  for (const entry of [firestore, api, gax]) {
    const key = relative(root, dirname(entry.path)).split(sep).join("/");
    const locked = lock.packages[key];
    assert.ok(locked, `${key} must be present in the selected lock`);
    assert.equal(locked.version, entry.manifest.version);
    assert.notEqual(
      locked.dev,
      true,
      `${key} must not be reclassified as dev-only`,
    );
  }
});

test("the Firestore chain no longer installs the legacy removal utility", () => {
  assert.ok(
    Number(gax.manifest.version.split(".")[0]) >= 6,
    "google-gax 6 or later drops the rimraf, Glob and Minimatch closure",
  );
  assert.equal(gax.manifest.dependencies?.rimraf, undefined);
  for (const key of Object.keys(lock.packages)) {
    assert.ok(
      !/(^|\/)node_modules\/rimraf$/.test(key),
      `${key} must not return to the installed graph`,
    );
  }
});
