// Extracts the regional SIP endpoint operation and its component closure from
// one exact API commit. Source attribution only: native execution, package
// publication and API deployment are separate gates.
import { format, resolveConfig } from "prettier";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SIP_REGIONAL_OPERATION = "getSipEndpoint";
export const SIP_REGIONAL_SOURCE_PATH = "apps/api/docs/openapi.management.json";
const output = resolve(
  import.meta.dirname,
  "../contracts/sip-regional-endpoints.json",
);
const provenance = {
  branch: "rajeh/regional-sip-backend",
  pullRequest: "polymorfa/polymorfa#1226",
  note: "Regional SIP endpoint source candidate. The API pull request is not merged. Package publication, staging acceptance and baseline reconciliation remain separate gates.",
};

export function extractSipRegionalContract(raw, commit) {
  if (!/^[a-f0-9]{40}$/.test(commit))
    throw new Error("An exact API commit is required");
  const document = JSON.parse(raw);
  const paths = {};
  for (const [path, methods] of Object.entries(document.paths ?? {}))
    for (const [method, operation] of Object.entries(methods)) {
      if (operation?.operationId !== SIP_REGIONAL_OPERATION) continue;
      if (Object.keys(paths).length)
        throw new Error("Duplicate SIP endpoint operation");
      paths[path] = { [method]: operation };
    }
  if (!Object.keys(paths).length)
    throw new Error("The SIP endpoint operation is missing");
  const components = {};
  const visited = new Set();
  function visit(value) {
    if (!value || typeof value !== "object") return;
    if (typeof value.$ref === "string" && !visited.has(value.$ref)) {
      const match = /^#\/components\/([^/]+)\/([^/]+)$/.exec(value.$ref);
      if (!match) throw new Error(`Unsupported reference ${value.$ref}`);
      visited.add(value.$ref);
      const target = document.components?.[match[1]]?.[match[2]];
      if (!target) throw new Error(`Missing reference ${value.$ref}`);
      (components[match[1]] ??= {})[match[2]] = target;
      visit(target);
    }
    for (const nested of Object.values(value)) visit(nested);
  }
  visit(paths);
  return {
    repository: "polymorfa/polymorfa",
    commit,
    branch: provenance.branch,
    pullRequest: provenance.pullRequest,
    published: false,
    releaseStatus: "source-only",
    note: provenance.note,
    sources: {
      platform: {
        sourcePath: SIP_REGIONAL_SOURCE_PATH,
        sourceSha256: createHash("sha256").update(raw).digest("hex"),
        paths,
        components,
      },
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const value = (flag) =>
    args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
  const apiRoot = value("--api-root");
  const commit = value("--commit");
  if (!apiRoot || !commit)
    throw new Error(
      "Use --api-root <own API checkout> --commit <full SHA> [--check]",
    );
  if (!/^[a-f0-9]{40}$/.test(commit))
    throw new Error("An exact API commit is required");
  const raw = execFileSync(
    "git",
    ["-C", apiRoot, "show", `${commit}:${SIP_REGIONAL_SOURCE_PATH}`],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  );
  const bytes = await format(
    JSON.stringify(extractSipRegionalContract(raw, commit)),
    { ...(await resolveConfig(output)), filepath: output },
  );
  if (args.includes("--check")) {
    if (readFileSync(output, "utf8") !== bytes)
      throw new Error("Regional SIP contract drifted");
  } else writeFileSync(output, bytes);
}
