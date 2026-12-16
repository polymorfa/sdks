import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readFileSync,
  mkdirSync,
  mkdtempSync,
  copyFileSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { join } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import { unverifiedProvenance, releaseVersion } from "./release-gate.mjs";
import {
  releaseTag,
  tagVersion,
  unverifiedStableVersions,
  validateReleaseAuthorization,
} from "./release-policy.mjs";

const manual = {
  GITHUB_EVENT_NAME: "workflow_dispatch",
  GITHUB_REF: "refs/heads/main",
  GITHUB_RUN_ID: "123",
  GITHUB_ACTOR: "synthetic-operator",
};
function fixture() {
  return {
    schemaVersion: 1,
    repository: "polymorfa/sdks",
    sourceSha: "a".repeat(40),
    fingerprint: "b".repeat(64),
    channel: "nightly",
    packageVersion: "0.1.0-nightly.20261116120000",
    acceptance: null,
    unverified: unverifiedProvenance(manual),
  };
}
test("an unverified nightly records its source and coverage without accepting the API", () => {
  const receipt = fixture();
  validateReleaseAuthorization(receipt);
  const guest = JSON.parse(
    readFileSync(
      new URL("../contracts/calls-guests.candidate.json", import.meta.url),
    ),
  );
  const pin = receipt.unverified.featureContracts.find(
    (f) => f.file === "contracts/calls-guests.candidate.json",
  );
  assert.equal(pin.sourceAccepted, guest.sourceAccepted);
  assert.equal(pin.published, guest.published);
  assert.equal(receipt.acceptance, null);
  const ledger = JSON.parse(
    readFileSync(new URL("../contracts/coverage.json", import.meta.url)),
  );
  assert.equal(
    receipt.unverified.coverage.operationCount,
    ledger.operations.length,
  );
  assert.equal(releaseTag("nightly"), "nightly");
  for (const retired of ["preview", "dev"])
    assert.throws(() => releaseTag(retired), /Unknown release channel/);
  assert.equal(releaseTag("stable"), "latest");
});
test("an unverified release cannot claim acceptance or run from another branch", () => {
  for (const mutate of [
    (r) => {
      r.acceptance = { result: "passed" };
    },
    (r) => {
      r.unverified.apiAcceptance = "passed";
    },
    (r) => {
      r.unverified.authorization.eventName = "pull_request";
    },
    (r) => {
      r.unverified.authorization.ref = "refs/heads/feature";
    },
    (r) => {
      r.unverified.authorization.eventName = "push";
    },
    (r) => {
      // A version tag publishes stable, never a nightly.
      r.unverified.authorization.eventName = "push";
      r.unverified.authorization.ref = "refs/tags/v0.1.0";
    },
    (r) => {
      r.unverified.apiSource.contracts.messaging.sha256 = "invalid";
    },
    (r) => {
      // A gap in the counts must be named in the incomplete list.
      r.unverified.coverage.languages.go.counts.covered -= 1;
      r.unverified.coverage.languages.go.counts.missing += 1;
    },
    (r) => {
      r.channel = "stable";
      r.packageVersion = "0.1.1";
    },
    (r) => {
      delete r.unverified;
    },
  ]) {
    const receipt = fixture();
    mutate(receipt);
    assert.throws(() => validateReleaseAuthorization(receipt));
  }
});
test("only the named stable versions may ship without a production receipt", () => {
  assert.deepEqual(unverifiedStableVersions, ["0.1.0", "0.2.0", "0.3.0"]);
  const stable = () => {
    const receipt = fixture();
    receipt.channel = "stable";
    receipt.packageVersion = "0.1.0";
    for (const language of Object.values(
      receipt.unverified.coverage.languages,
    )) {
      language.counts.covered +=
        language.counts.missing + language.counts.partial;
      language.counts.missing = language.counts.partial = 0;
      language.incomplete = [];
    }
    return receipt;
  };
  validateReleaseAuthorization(stable());
  const tagged = (ref) => {
    const receipt = stable();
    receipt.unverified.authorization.eventName = "push";
    receipt.unverified.authorization.ref = ref;
    return receipt;
  };
  validateReleaseAuthorization(tagged("refs/tags/v0.1.0"));
  for (const ref of [
    "refs/tags/v0.1.1",
    "refs/tags/packages/go/v0.1.0",
    "refs/heads/main",
  ])
    assert.throws(() => validateReleaseAuthorization(tagged(ref)));
  validateReleaseAuthorization({ ...stable(), packageVersion: "0.2.0" });
  validateReleaseAuthorization({ ...stable(), packageVersion: "0.3.0" });
  for (const version of ["0.1.1", "0.2.1", "0.3.1", "0.4.0", "1.0.0"])
    assert.throws(
      () =>
        validateReleaseAuthorization({ ...stable(), packageVersion: version }),
      /requires a production API acceptance receipt/,
    );
  const scheduled = stable();
  scheduled.unverified.authorization.eventName = "schedule";
  assert.throws(
    () => validateReleaseAuthorization(scheduled),
    /requires the tag v0\.1\.0/,
  );
  const incomplete = stable();
  incomplete.unverified.coverage.languages.go.counts.covered -= 1;
  incomplete.unverified.coverage.languages.go.counts.missing += 1;
  incomplete.unverified.coverage.languages.go.incomplete = [
    { operationId: "listStickers", status: "missing" },
  ];
  assert.throws(
    () => validateReleaseAuthorization(incomplete),
    /complete coverage/,
  );
});
test("only an exact version tag names a stable release", () => {
  assert.equal(tagVersion("refs/tags/v1.20.3"), "1.20.3");
  for (const ref of [
    undefined,
    "refs/heads/main",
    "refs/heads/v0.1.0",
    "refs/tags/0.1.0",
    "refs/tags/v0.1",
    "refs/tags/v01.0.0",
    "refs/tags/v0.1.0-nightly.20261214000000",
    "refs/tags/packages/go/v0.1.0",
  ])
    assert.equal(tagVersion(ref), undefined);
});
test("release source refuses a dirty, mismatched or unmerged revision", async () => {
  const parent = join(homedir(), ".polymorfa-agent-work/sdk-release-tests");
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(join(parent, "source-"));
  mkdirSync(join(dir, "scripts"));
  for (const name of [
    "release-gate.mjs",
    "release-policy.mjs",
    "check-coverage.mjs",
    "route-tables.mjs",
    "sync-contract.mjs",
  ])
    copyFileSync(
      new URL(`./${name}`, import.meta.url),
      join(dir, "scripts", name),
    );
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: dir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  git("init", "-q", "-b", "main");
  git("add", "scripts");
  git(
    "-c",
    "user.name=SDK test",
    "-c",
    "user.email=sdk-test@example.invalid",
    "commit",
    "-qm",
    "Synthetic source",
  );
  const sha = git("rev-parse", "HEAD");
  git("update-ref", "refs/remotes/origin/main", sha);
  const { releaseSource } = await import(
    pathToFileURL(join(dir, "scripts/release-gate.mjs")).href
  );
  assert.equal(releaseSource({ ...manual, GITHUB_SHA: sha }), sha);
  const tag = { ...manual, GITHUB_REF: "refs/tags/v0.1.0" };
  assert.equal(releaseSource({ ...tag, GITHUB_SHA: sha }), sha);
  assert.throws(
    () => releaseSource({ ...manual, GITHUB_SHA: "b".repeat(40) }),
    /workflow revision/,
  );
  assert.throws(
    () =>
      releaseSource({
        ...manual,
        GITHUB_REF: "refs/heads/feature",
        GITHUB_SHA: sha,
      }),
    /only from main/,
  );
  git(
    "-c",
    "user.name=SDK test",
    "-c",
    "user.email=sdk-test@example.invalid",
    "commit",
    "--allow-empty",
    "-qm",
    "Synthetic unmerged source",
  );
  const unmerged = git("rev-parse", "HEAD");
  assert.throws(
    () => releaseSource({ ...tag, GITHUB_SHA: unmerged }),
    /must be merged/,
  );
  assert.throws(
    () => releaseSource({ ...manual, GITHUB_SHA: unmerged }),
    /must be merged/,
  );
  git("update-ref", "refs/remotes/origin/main", unmerged);
  assert.equal(releaseSource({ ...manual, GITHUB_SHA: unmerged }), unmerged);
  git("update-ref", "-d", "refs/remotes/origin/main");
  assert.throws(
    () => releaseSource({ ...manual, GITHUB_SHA: unmerged }),
    /must be merged/,
  );
  git("update-ref", "refs/remotes/origin/main", unmerged);
  copyFileSync(
    new URL("./release-policy.test.mjs", import.meta.url),
    join(dir, "untracked.mjs"),
  );
  assert.throws(
    () => releaseSource({ ...manual, GITHUB_SHA: unmerged }),
    /must be clean/,
  );
});

test("pack rejects foreign source and fingerprints before changing package inputs", async () => {
  const parent = join(homedir(), ".polymorfa-agent-work/sdk-release-tests");
  mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(join(parent, "pack-binding-"));
  const source = join(dir, "source");
  mkdirSync(join(source, "scripts"), { recursive: true });
  mkdirSync(join(source, "packages/example/dist"), { recursive: true });
  for (const name of [
    "pack-npm-release.mjs",
    "release-gate.mjs",
    "release-policy.mjs",
    "check-coverage.mjs",
    "route-tables.mjs",
    "sync-contract.mjs",
  ])
    copyFileSync(
      new URL(`./${name}`, import.meta.url),
      join(source, "scripts", name),
    );
  writeFileSync(join(source, ".gitignore"), "dist/\n");
  writeFileSync(
    join(source, "package.json"),
    JSON.stringify({
      name: "synthetic-release-fixture",
      private: true,
      workspaces: ["packages/example"],
    }),
  );
  const manifest = {
    name: "@polymorfa/example",
    version: "0.1.0-dev.0",
    type: "module",
    files: ["dist"],
    exports: { ".": "./dist/index.js" },
    repository: {
      url: "git+https://github.com/polymorfa/sdks.git",
      directory: "packages/example",
    },
  };
  writeFileSync(
    join(source, "packages/example/package.json"),
    JSON.stringify(manifest),
  );
  const code = 'export const version = "0.1.0-dev.0";\n';
  writeFileSync(join(source, "packages/example/dist/index.js"), code);
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: source,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  git("init", "-q", "-b", "main");
  git("add", ".");
  git(
    "-c",
    "user.name=SDK test",
    "-c",
    "user.email=sdk-test@example.invalid",
    "commit",
    "-qm",
    "Synthetic package source",
  );
  const tools = await import(
    pathToFileURL(join(source, "scripts/release-gate.mjs")).href
  );
  const receipt = {
    ...fixture(),
    sourceSha: git("rev-parse", "HEAD"),
    fingerprint: tools.publicationFingerprint(),
  };
  tools.verifySourceProvenance(receipt);
  const path = join(dir, "receipt.json"),
    output = join(dir, "packs");
  for (const delta of [
    { sourceSha: "f".repeat(40) },
    { fingerprint: "f".repeat(64) },
  ]) {
    writeFileSync(path, JSON.stringify({ ...receipt, ...delta }));
    const result = spawnSync(
      process.execPath,
      [
        "scripts/pack-npm-release.mjs",
        "pack",
        "--version",
        receipt.packageVersion,
        "--out",
        output,
        "--provenance",
        path,
      ],
      { cwd: source, encoding: "utf8" },
    );
    assert.notEqual(result.status, 0);
    assert.match(
      result.stderr,
      /provenance (source|fingerprint) differs from checkout/,
    );
    assert.deepEqual(
      JSON.parse(readFileSync(join(source, "packages/example/package.json"))),
      manifest,
    );
    assert.equal(
      readFileSync(join(source, "packages/example/dist/index.js"), "utf8"),
      code,
    );
    assert.equal(existsSync(output), false);
  }
  writeFileSync(path, JSON.stringify(receipt));
  const result = spawnSync(
    process.execPath,
    [
      "scripts/pack-npm-release.mjs",
      "pack",
      "--version",
      receipt.packageVersion,
      "--out",
      output,
      "--provenance",
      path,
    ],
    { cwd: source, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(
    JSON.parse(readFileSync(join(output, "manifest.json")))[0].version,
    receipt.packageVersion,
  );
});
