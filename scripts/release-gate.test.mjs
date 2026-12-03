import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { pathToFileURL } from "node:url";
import {
  validateAcceptance,
  releaseVersion,
  validateFeatureContractPins,
  validateGuestCallPublication,
  multiSourcePins,
  campaignSupplementPins,
  expectedContract,
  publishedProvenance,
} from "./release-gate.mjs";
const expected = {
  sourceSha: "a".repeat(40),
  apiVersion: "2026-09-22",
  environment: "staging",
  contracts: {
    messaging: {
      sourcePath: "apps/api/docs/openapi.json",
      sha256: "b".repeat(64),
    },
    platform: {
      sourcePath: "apps/api/docs/openapi.management.json",
      sha256: "c".repeat(64),
    },
  },
};
const receipt = {
  ...expected,
  schemaVersion: 1,
  repository: "polymorfa/polymorfa",
  result: "passed",
  scenarios: [{ result: "passed" }],
  deployment: { commit: expected.sourceSha, status: "finished" },
  acceptedAt: "2026-10-04T02:00:00Z",
  runUrl: "https://github.com/polymorfa/polymorfa/actions/runs/123",
};
test("campaign supplements bind both audiences to the accepted full contract", () => {
  const source = {
    repository: "polymorfa/polymorfa",
    commit: expected.sourceSha,
    contracts: expected.contracts,
  };
  const supplement = {
    repository: source.repository,
    commit: source.commit,
    sources: Object.fromEntries(
      Object.entries(source.contracts).map(([family, snapshot]) => [
        family,
        { sourcePath: snapshot.sourcePath, sourceSha256: snapshot.sha256 },
      ]),
    ),
  };
  validateFeatureContractPins(source, campaignSupplementPins(supplement));
  for (const changed of [
    { ...supplement, commit: "f".repeat(40) },
    { ...supplement, published: false },
    {
      ...supplement,
      sources: {
        ...supplement.sources,
        messaging: supplement.sources.platform,
      },
    },
  ])
    assert.throws(() =>
      validateFeatureContractPins(source, campaignSupplementPins(changed)),
    );
  assert.throws(() =>
    campaignSupplementPins({
      ...supplement,
      sources: { messaging: supplement.sources.messaging },
    }),
  );
});
test("unpublished campaign and custody additions block publication even after source reconciliation", () => {
  const supplement = JSON.parse(
    readFileSync(
      new URL("../contracts/campaign-custody-20261014.json", import.meta.url),
      "utf8",
    ),
  );
  const source = {
    repository: supplement.repository,
    commit: supplement.commit,
    contracts: Object.fromEntries(
      Object.entries(supplement.sources).map(([family, snapshot]) => [
        family,
        { sourcePath: snapshot.sourcePath, sha256: snapshot.sourceSha256 },
      ]),
    ),
  };
  assert.throws(
    () =>
      validateFeatureContractPins(source, campaignSupplementPins(supplement)),
    /held from publication/,
  );
});
test("nightly requires exact staging acceptance; stable requires production", () => {
  assert.equal(validateAcceptance(receipt, expected), receipt);
  for (const delta of [
    { environment: "production" },
    { sourceSha: "d".repeat(40) },
    { apiVersion: "2026-09-23" },
    { contracts: {} },
  ])
    assert.throws(() => validateAcceptance({ ...receipt, ...delta }, expected));
  assert.throws(() =>
    validateAcceptance(receipt, { ...expected, environment: "production" }),
  );
});
test("source merge and health are insufficient without actual passed scenarios", () => {
  for (const delta of [
    { result: "failed" },
    { scenarios: [] },
    { scenarios: [{ result: "failed" }] },
    { deployment: { commit: "d".repeat(40), status: "finished" } },
    { runUrl: "https://example.com/untrusted" },
  ])
    assert.throws(() => validateAcceptance({ ...receipt, ...delta }, expected));
});
test("nightly timestamp changes package version without changing API contract date", () => {
  assert.equal(
    releaseVersion(
      "nightly",
      undefined,
      "0.1.0",
      new Date("2026-10-04T02:00:00Z"),
    ),
    "0.1.0-dev.20261004020000",
  );
  assert.equal(receipt.apiVersion, "2026-09-22");
  assert.equal(releaseVersion("stable", "0.1.0", "0.1.0"), "0.1.0");
  for (const version of ["0.1.0-dev.1", "2026-09-22", "01.1.0", ""])
    assert.throws(() => releaseVersion("stable", version, "0.1.0"));
  assert.throws(() => releaseVersion("nightly", "0.1.0", "0.1.0"));
});

test("new feature contracts cannot publish against an older accepted source", () => {
  const source = {
    repository: "polymorfa/polymorfa",
    commit: "a".repeat(40),
    contracts: {
      platform: {
        sha256: "b".repeat(64),
        sourcePath: "apps/api/docs/openapi.management.json",
      },
    },
  };
  const pin = {
    family: "platform",
    sourcePath: source.contracts.platform.sourcePath,
    repository: source.repository,
    sourceCommit: source.commit,
    sourceSha256: source.contracts.platform.sha256,
  };
  validateFeatureContractPins(source, [pin]);
  assert.throws(
    () =>
      validateFeatureContractPins(source, [
        { ...pin, sourceCommit: "c".repeat(40) },
      ]),
    /not been reconciled/,
  );
  assert.throws(
    () =>
      validateFeatureContractPins(source, [
        { ...pin, sourceSha256: "d".repeat(64) },
      ]),
    /hash mismatch/,
  );
});

test("Messaging feature pins cannot borrow Platform acceptance or bypass a publication hold", () => {
  const source = {
    repository: "polymorfa/polymorfa",
    commit: "a".repeat(40),
    contracts: {
      messaging: {
        sha256: "b".repeat(64),
        sourcePath: "apps/api/docs/openapi.json",
      },
      platform: {
        sha256: "c".repeat(64),
        sourcePath: "apps/api/docs/openapi.management.json",
      },
    },
  };
  const pin = {
    repository: source.repository,
    sourceCommit: source.commit,
    family: "messaging",
    sourcePath: source.contracts.messaging.sourcePath,
    sourceSha256: source.contracts.messaging.sha256,
    published: true,
  };
  validateFeatureContractPins(source, [pin]);
  for (const delta of [
    { family: "platform" },
    { family: undefined },
    { published: false },
    { sourceSha256: source.contracts.platform.sha256 },
    { sourcePath: source.contracts.platform.sourcePath },
  ])
    assert.throws(() =>
      validateFeatureContractPins(source, [{ ...pin, ...delta }]),
    );
});
test("source-aligned frequency-cap and segment/drip supplements retain their publication hold", () => {
  const source = JSON.parse(
    readFileSync(new URL("../contracts/source.json", import.meta.url), "utf8"),
  );
  for (const name of [
    "campaign-frequency-cap.json",
    "campaign-segments-drip.json",
  ]) {
    const supplement = JSON.parse(
      readFileSync(new URL(`../contracts/${name}`, import.meta.url), "utf8"),
    );
    const pins = campaignSupplementPins(supplement);
    assert.deepEqual(pins.map((pin) => pin.family).sort(), [
      "messaging",
      "platform",
    ]);
    assert.equal(supplement.commit, source.commit);
    assert.equal(supplement.published, false);
    assert.throws(
      () => validateFeatureContractPins(source, pins),
      /held from publication/,
    );
    assert.throws(
      () =>
        validateFeatureContractPins(
          source,
          pins.map((pin) => ({ ...pin, sourceCommit: "0".repeat(40) })),
        ),
      /not been reconciled/,
    );
    // Matching source and hashes cannot remove an explicit publication hold.
    const reconciled = {
      repository: supplement.repository,
      commit: supplement.commit,
      contracts: Object.fromEntries(
        Object.entries(supplement.sources).map(([family, snapshot]) => [
          family,
          { sourcePath: snapshot.sourcePath, sha256: snapshot.sourceSha256 },
        ]),
      ),
    };
    assert.throws(
      () => validateFeatureContractPins(reconciled, pins),
      /held from publication/,
    );
    // Only synthetic accepted pins exercise the positive metadata path.
    validateFeatureContractPins(
      reconciled,
      pins.map((pin) => ({ ...pin, published: true })),
    );
  }
  // The current release contract therefore fails closed.
  assert.throws(() => expectedContract(), /reconciled|held from publication/);
});

test("A two-audience supplement is checked per family and honours its hold", () => {
  const source = {
    repository: "polymorfa/polymorfa",
    commit: "a".repeat(40),
    contracts: {
      messaging: {
        sha256: "b".repeat(64),
        sourcePath: "apps/api/docs/openapi.json",
      },
      platform: {
        sha256: "c".repeat(64),
        sourcePath: "apps/api/docs/openapi.management.json",
      },
    },
  };
  const supplement = {
    repository: source.repository,
    commit: source.commit,
    published: true,
    sources: {
      messaging: {
        sourcePath: source.contracts.messaging.sourcePath,
        sourceSha256: source.contracts.messaging.sha256,
      },
      platform: {
        sourcePath: source.contracts.platform.sourcePath,
        sourceSha256: source.contracts.platform.sha256,
      },
    },
  };
  const pins = multiSourcePins(supplement);
  assert.deepEqual(
    pins.map(({ family }) => family),
    ["messaging", "platform"],
  );
  validateFeatureContractPins(source, pins);
  assert.throws(
    () =>
      validateFeatureContractPins(
        source,
        multiSourcePins({ ...supplement, published: false }),
      ),
    /held from publication/,
  );
  assert.throws(
    () =>
      validateFeatureContractPins(
        source,
        multiSourcePins({ ...supplement, commit: "e".repeat(40) }),
      ),
    /not been reconciled/,
  );
});

test("preview records held source while nightly and stable feature gates remain enforced", async () => {
  const parent = join(
    homedir(),
    ".polymorfa-agent-work",
    "guest-calls",
    "release-gate-fixtures",
  );
  mkdirSync(parent, { recursive: true });
  const fixture = mkdtempSync(join(parent, "guest-hold-"));
  mkdirSync(join(fixture, "scripts"));
  mkdirSync(join(fixture, "contracts"));
  mkdirSync(join(fixture, "packages/typescript/src"), { recursive: true });
  copyFileSync(
    new URL("./release-gate.mjs", import.meta.url),
    join(fixture, "scripts/release-gate.mjs"),
  );
  for (const name of [
    "release-policy.mjs",
    "check-coverage.mjs",
    "interactive-supplement.mjs",
    "audience-profile-filter-coverage.mjs",
    "native-supplements.mjs",
  ])
    copyFileSync(
      new URL(`./${name}`, import.meta.url),
      join(fixture, "scripts", name),
    );
  copyFileSync(
    new URL("../packages/typescript/src/version.ts", import.meta.url),
    join(fixture, "packages/typescript/src/version.ts"),
  );
  const source = JSON.parse(
    readFileSync(new URL("../contracts/source.json", import.meta.url)),
  );
  writeFileSync(join(fixture, "contracts/source.json"), JSON.stringify(source));
  for (const snapshot of ["openapi.messaging.json", "openapi.platform.json"])
    copyFileSync(
      new URL("../contracts/" + snapshot, import.meta.url),
      join(fixture, "contracts", snapshot),
    );
  for (const name of [
    "calls-simultaneous-calls.json",
    "sip-regional-endpoints.json",
    "analytics-device-signals.json",
    "abprops-capabilities.json",
    "request-logs.json",
    "client-token-ceilings.json",
    "campaign-ab-tests.json",
    "campaign-message-variations.json",
    "campaign-follow-ups.json",
    "campaign-custody-20261014.json",
    "campaign-frequency-cap.json",
    "campaign-segments-drip.json",
    "official-api-round2.json",
  ]) {
    const pin = JSON.parse(
      readFileSync(new URL("../contracts/" + name, import.meta.url)),
    );
    pin.repository = source.repository;
    pin.commit = source.commit;
    pin.sourceCommit = source.commit;
    pin.published = true;
    if (pin.sources) {
      for (const [family, value] of Object.entries(pin.sources)) {
        value.sourcePath = source.contracts[family].sourcePath;
        value.sourceSha256 = source.contracts[family].sha256;
      }
    } else {
      pin.sourcePath = source.contracts[pin.family].sourcePath;
      pin.sourceSha256 = source.contracts[pin.family].sha256;
    }
    writeFileSync(join(fixture, "contracts", name), JSON.stringify(pin));
  }
  const candidate = JSON.parse(
    readFileSync(
      new URL("../contracts/calls-guests.candidate.json", import.meta.url),
    ),
  );
  const candidatePath = join(fixture, "contracts/calls-guests.candidate.json");
  writeFileSync(candidatePath, JSON.stringify(candidate));
  const publisher = await import(
    pathToFileURL(join(fixture, "scripts/release-gate.mjs")).href
  );
  assert.equal(publisher.expectedContract("preview").sourceSha, source.commit);
  assert.throws(
    () => publisher.expectedContract("nightly"),
    /Guest calls.*held from publication/,
  );
  assert.throws(
    () => publisher.expectedContract("stable"),
    /Guest calls.*held from publication/,
  );
  // The guest-call exception does not waive any other feature hold.
  const heldPath = join(fixture, "contracts/request-logs.json");
  const held = JSON.parse(readFileSync(heldPath));
  writeFileSync(heldPath, JSON.stringify({ ...held, published: false }));
  assert.throws(
    () => publisher.expectedContract("nightly"),
    /Guest calls.*held from publication/,
  );
  writeFileSync(heldPath, JSON.stringify(held));
  assert.equal(candidate.sourceAccepted, false);
  assert.equal(candidate.published, false);
  assert.deepEqual(JSON.parse(readFileSync(candidatePath)), candidate);
  candidate.sourceAccepted = candidate.published = true;
  candidate.httpControl.sourceAccepted = candidate.httpControl.published = true;
  candidate.candidateSource.repository = source.repository;
  candidate.candidateSource.commit = source.commit;
  candidate.candidateSource.files = [
    {
      path: source.contracts.messaging.sourcePath,
      sha256: source.contracts.messaging.sha256,
    },
  ];
  writeFileSync(candidatePath, JSON.stringify(candidate));
  assert.equal(publisher.expectedContract("stable").sourceSha, source.commit);
  assert.equal(publisher.expectedContract("nightly").sourceSha, source.commit);
  writeFileSync(heldPath, JSON.stringify({ ...held, published: false }));
  assert.equal(publisher.expectedContract("preview").sourceSha, source.commit);
  assert.throws(
    () => publisher.expectedContract("nightly"),
    /held from publication/,
  );
});

test("guest-call publication binds both holds, version, repository, commit and Messaging hash", () => {
  const source = {
    repository: "polymorfa/polymorfa",
    commit: expected.sourceSha,
    contracts: expected.contracts,
  };
  const candidate = {
    schemaVersion: 1,
    sourceAccepted: true,
    published: true,
    httpControl: { sourceAccepted: true, published: true },
    apiVersion: expected.apiVersion,
    candidateSource: {
      repository: source.repository,
      commit: source.commit,
      files: [
        {
          path: source.contracts.messaging.sourcePath,
          sha256: source.contracts.messaging.sha256,
        },
      ],
    },
  };
  validateGuestCallPublication(source, candidate, expected.apiVersion);
  for (const delta of [
    { sourceAccepted: false },
    { sourceAccepted: undefined },
    { published: false },
    { published: undefined },
    { httpControl: undefined },
    { httpControl: { sourceAccepted: false, published: true } },
    { httpControl: { sourceAccepted: true, published: false } },
    { httpControl: { published: true } },
    { httpControl: { sourceAccepted: true } },
    { apiVersion: "2000-01-01" },
    {
      candidateSource: {
        ...candidate.candidateSource,
        repository: "other/repo",
      },
    },
    {
      candidateSource: { ...candidate.candidateSource, commit: "f".repeat(40) },
    },
    {
      candidateSource: {
        ...candidate.candidateSource,
        files: [
          {
            path: source.contracts.messaging.sourcePath,
            sha256: "f".repeat(64),
          },
        ],
      },
    },
    {
      candidateSource: {
        ...candidate.candidateSource,
        files: [
          {
            path: source.contracts.platform.sourcePath,
            sha256: source.contracts.platform.sha256,
          },
        ],
      },
    },
    { candidateSource: { ...candidate.candidateSource, files: [] } },
    {
      candidateSource: {
        ...candidate.candidateSource,
        files: [
          ...candidate.candidateSource.files,
          ...candidate.candidateSource.files,
        ],
      },
    },
  ])
    assert.throws(() =>
      validateGuestCallPublication(
        source,
        { ...candidate, ...delta },
        expected.apiVersion,
      ),
    );
});

test("published npm provenance leaves the release output untouched", async (t) => {
  const scratch = join(homedir(), ".polymorfa-agent-work", "npm-release-tests");
  mkdirSync(scratch, { recursive: true });
  const fixture = mkdtempSync(join(scratch, "published-provenance-"));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));

  const output = join(fixture, "release");
  mkdirSync(output);
  mkdirSync(join(fixture, "package", "dist"), { recursive: true });
  const provenance = {
    packageVersion: "0.1.0-preview.20261116213644",
    repository: "polymorfa/sdks",
  };
  writeFileSync(
    join(fixture, "package", "dist", "release-contract.json"),
    JSON.stringify(provenance),
  );
  const archive = execFileSync("tar", ["-czf", "-", "-C", fixture, "package"]);
  const tarball = "https://registry.npmjs.org/@polymorfa/sdk/-/sdk.tgz";
  const metadata = "https://registry.npmjs.org/@polymorfa%2fsdk/preview";
  t.mock.method(globalThis, "fetch", async (url) => {
    if (String(url) === tarball) return new Response(archive);
    assert.equal(String(url), metadata);
    return Response.json({
      version: provenance.packageVersion,
      dist: {
        tarball,
        integrity: `sha512-${createHash("sha512").update(archive).digest("base64")}`,
      },
    });
  });

  assert.deepEqual(await publishedProvenance("preview", output), provenance);
  assert.deepEqual(readdirSync(output), []);
});
