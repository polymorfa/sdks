// Read-only report of what each registry still needs before a release.
//   node scripts/registry-readiness.mjs
// It sends no credentials. Registry trust settings are visible only to their
// owners, so the report names the setting to check instead of assuming it.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { nativePackages } from "./native-packages.mjs";

const root = resolve(import.meta.dirname, "..");
async function listed(url) {
  const response = await fetch(url, {
    headers: { "user-agent": "polymorfa-sdk-release" },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 404) return false;
  if (response.status === 200) return true;
  throw new Error(`${new URL(url).host} returned ${response.status}`);
}
const rows = [];
async function row(registry, name, url) {
  let state;
  try {
    state = (await listed(url)) ? "exists" : "MISSING";
  } catch (error) {
    state = `unknown (${error.message})`;
  }
  rows.push({ registry, package: name, state });
}

const { workspaces } = JSON.parse(readFileSync(join(root, "package.json")));
const npm = workspaces
  .map((dir) => JSON.parse(readFileSync(join(root, dir, "package.json"))))
  .filter((pkg) => !pkg.private)
  .map((pkg) => pkg.name);
for (const name of [...npm, "@polymorfa/cli"])
  await row(
    "npm",
    name,
    `https://registry.npmjs.org/${encodeURIComponent(name)}`,
  );
for (const { name } of nativePackages.rust)
  await row("crates.io", name, `https://crates.io/api/v1/crates/${name}`);
for (const { name } of nativePackages.dotnet)
  await row(
    "NuGet",
    name,
    `https://api.nuget.org/v3-flatcontainer/${name.toLowerCase()}/index.json`,
  );
for (const { name } of nativePackages.python)
  await row("PyPI", name, `https://pypi.org/pypi/${name}/json`);
for (const { name } of nativePackages.php)
  await row("Packagist", name, `https://packagist.org/packages/${name}.json`);
for (const { name } of nativePackages.go)
  await row("Go", name, `https://proxy.golang.org/${name}/@v/list`);

function gh(args) {
  try {
    return execFileSync("gh", args, { encoding: "utf8", stdio: "pipe" });
  } catch (error) {
    return /404/.test(String(error.stderr)) ? undefined : null;
  }
}
for (const [repository, environment, secrets] of [
  ["polymorfa/sdks", "npm-nightly", []],
  ["polymorfa/sdks", "npm-stable", []],
  ["polymorfa/sdks", "native-sdk-nightly", ["PHP_MIRROR_APP_PRIVATE_KEY"]],
  ["polymorfa/sdks", "native-sdk-stable", ["PHP_MIRROR_APP_PRIVATE_KEY"]],
  ["polymorfa/cli", "npm-nightly", []],
  ["polymorfa/cli", "npm-stable", []],
]) {
  const found = gh(["api", `repos/${repository}/environments/${environment}`]);
  let state =
    found === undefined
      ? "MISSING"
      : found === null
        ? "unknown (gh could not read it)"
        : "exists";
  if (found && secrets.length) {
    const present = gh([
      "api",
      `repos/${repository}/environments/${environment}/secrets`,
      "--jq",
      ".secrets[].name",
    ]);
    if (present === null || present === undefined) state += ", secrets unknown";
    else
      for (const secret of secrets)
        if (!present.split("\n").includes(secret)) state = `NEEDS ${secret}`;
  }
  rows.push({
    registry: "GitHub",
    package: `${repository} ${environment}`,
    state,
  });
}
console.table(rows);
console.log(
  "Confirm by hand: trusted publishers on npm, crates.io, NuGet and PyPI name the workflow file and the environment for each channel.",
);
