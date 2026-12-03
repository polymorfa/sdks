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

function resolveSchema(document, value) {
  const seen = new Set();
  while (typeof value?.$ref === "string") {
    if (seen.has(value.$ref)) return undefined;
    seen.add(value.$ref);
    const match = /^#\/components\/([^/]+)\/([^/]+)$/.exec(value.$ref);
    value = match && document.components?.[match[1]]?.[match[2]];
  }
  return value;
}

// Refuse a source that predates the regional contract, such as the API
// baseline, so a wrong --commit cannot overwrite the pin.
function assertRegionalResponse(document, paths) {
  const operation = paths["/platform/sip/endpoint"]?.get;
  const response = resolveSchema(
    document,
    operation?.responses?.["200"]?.content?.["application/json"]?.schema,
  );
  const data = resolveSchema(document, response?.properties?.data);
  for (const region of ["eu", "br"])
    if (!data?.required?.includes(region) || !data.properties?.[region])
      throw new Error(
        `GET /platform/sip/endpoint must return a required ${region} endpoint`,
      );
}

export function readSipRegionalSource(apiRoot, commit, git = runGit) {
  if (!/^[a-f0-9]{40}$/.test(commit))
    throw new Error("An exact API commit is required");
  if (git(["-C", apiRoot, "cat-file", "-t", commit]).trim() !== "commit")
    throw new Error("--commit must name a commit object");
  return git(["-C", apiRoot, "show", `${commit}:${SIP_REGIONAL_SOURCE_PATH}`]);
}

function runGit(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
}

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
  for (const methods of Object.values(paths))
    for (const operation of Object.values(methods))
      for (const requirement of operation.security ?? document.security ?? [])
        for (const name of Object.keys(requirement)) {
          const scheme = document.components?.securitySchemes?.[name];
          if (!scheme) throw new Error(`Missing security scheme ${name}`);
          (components.securitySchemes ??= {})[name] = scheme;
        }
  assertRegionalResponse(document, paths);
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
  const raw = readSipRegionalSource(apiRoot, commit);
  const bytes = await format(
    JSON.stringify(extractSipRegionalContract(raw, commit)),
    { ...(await resolveConfig(output)), filepath: output },
  );
  if (args.includes("--check")) {
    if (readFileSync(output, "utf8") !== bytes)
      throw new Error("Regional SIP contract drifted");
  } else writeFileSync(output, bytes);
}
