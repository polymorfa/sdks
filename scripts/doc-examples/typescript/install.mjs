// Installs the published TypeScript package from the lockfile into .cache/.
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";

const here = import.meta.dirname;
const cache = resolve(here, ".cache");

/** Returns the folder that holds the published package. */
export function install() {
  const lock = readFileSync(resolve(here, "package-lock.json"), "utf8");
  const stamp = resolve(cache, "installed-lock.json");
  if (existsSync(stamp) && readFileSync(stamp, "utf8") === lock) return cache;
  mkdirSync(cache, { recursive: true });
  for (const name of ["package.json", "package-lock.json"])
    copyFileSync(resolve(here, name), resolve(cache, name));
  execFileSync("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], {
    cwd: cache,
    stdio: ["ignore", "ignore", "inherit"],
  });
  writeFileSync(stamp, lock);
  return cache;
}
