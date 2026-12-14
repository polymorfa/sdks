import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { releaseTag, validateReleaseAuthorization } from "./release-policy.mjs";
import { publicationFingerprint, releaseSource } from "./release-gate.mjs";
import {
  missingNpmPackages,
  npmVersion,
  waitForNpm,
} from "./registry-wait.mjs";

const directory = resolve(process.env.RELEASE_OUTPUT);
const provenance = JSON.parse(
  readFileSync(join(directory, "release-contract.json")),
);
const channel = process.env.RELEASE_CHANNEL;
assert.equal(provenance.channel, channel);
assert.equal(provenance.sourceSha, process.env.GITHUB_SHA);
assert.equal(provenance.sourceSha, releaseSource());
assert.equal(provenance.repository, "polymorfa/sdks");
const environment =
  provenance.acceptance === null
    ? "unverified"
    : channel === "stable"
      ? "production"
      : "staging";
validateReleaseAuthorization(provenance);
assert.equal(
  provenance.fingerprint,
  publicationFingerprint(),
  "Release fingerprint differs from checkout",
);
const tag = releaseTag(channel);
const manifest = JSON.parse(readFileSync(join(directory, "manifest.json")));
const missing = await missingNpmPackages(manifest.map((pkg) => pkg.name));
assert.ok(
  missing.length === 0 || process.env.NODE_AUTH_TOKEN,
  `Nothing was published. Trusted publishing cannot create ${missing.join(", ")} on npm. Publish each package once from an owner account, then add its trusted publisher.`,
);
for (const pkg of manifest) {
  assert.equal(pkg.version, provenance.packageVersion);
  assert.match(pkg.tarball, /^[a-zA-Z0-9._-]+\.tgz$/);
  const archive = join(directory, pkg.tarball);
  const integrity = `sha512-${createHash("sha512").update(readFileSync(archive)).digest("base64")}`;
  assert.equal(integrity, pkg.integrity);
  const embedded = JSON.parse(
    execFileSync(
      "tar",
      ["-xzOf", archive, "package/dist/release-contract.json"],
      { encoding: "utf8" },
    ),
  );
  assert.deepEqual(embedded, provenance);
  let published = await npmVersion(pkg.name, pkg.version);
  if (published === undefined) {
    execFileSync(
      "npm",
      ["publish", archive, "--tag", tag, "--access", "public", "--provenance"],
      { stdio: "inherit" },
    );
    published = await waitForNpm(pkg.name, pkg.version);
  }
  assert.ok(
    published,
    `npm accepted ${pkg.name}@${pkg.version} but does not serve it yet. Re-run this job to resume; it will not upload the version twice.`,
  );
  assert.equal(
    published.dist.integrity,
    integrity,
    "Existing npm version has different tarball contents",
  );
  // Repair a missing tag after a partially successful retry, preserving versions.
  assert.ok(
    await waitForNpm(pkg.name, tag, pkg.version),
    `Published version needs ${tag} dist-tag repair before recording completion`,
  );
}
const packages = Object.fromEntries(
  manifest.map((pkg) => [pkg.name, pkg.version]),
);
const events = (provenance.acceptance?.featureLinks ?? []).map((feature) => {
  const stage = channel === "stable" ? "stable_published" : "nightly_published";
  const identity = {
    featureId: feature.id,
    deliveryLevel: "sdk",
    stage,
    sourceSha: provenance.acceptance.sourceSha,
    apiVersion: provenance.acceptance.apiVersion,
    packageVersions: packages,
  };
  return {
    schemaVersion: 1,
    eventId: createHash("sha256")
      .update(JSON.stringify(identity))
      .digest("hex"),
    ...identity,
    sdkSourceSha: provenance.sourceSha,
    notionUrl: feature.notionUrl,
    linearIssueIds: feature.linearIssueIds,
    trackingStatus: feature.trackingStatus,
    environment,
    evidenceUrl: provenance.acceptance.runUrl,
    occurredAt: new Date().toISOString(),
  };
});
writeFileSync(
  join(directory, "stage-events.json"),
  JSON.stringify(events, null, 2) + "\n",
);
