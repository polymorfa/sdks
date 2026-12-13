import assert from "node:assert/strict";
import test from "node:test";
import {
  missingNpmPackages,
  npmVersion,
  waitFor,
  waitForNpm,
} from "./registry-wait.mjs";

function clock() {
  let time = 0;
  return {
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
  };
}
const reply = (status, body) => ({ status, json: async () => body });

test("a version that appears after two minutes still counts as published", async () => {
  const time = clock();
  const fetch = async () =>
    time.now() < 130_000 ? reply(404) : reply(200, { version: "0.1.0" });
  assert.equal(
    (await waitForNpm("@polymorfa/sdk", "0.1.0", undefined, { fetch, ...time }))
      .version,
    "0.1.0",
  );
});
test("waiting ends without a result instead of claiming publication", async () => {
  const time = clock();
  assert.equal(await waitFor(async () => undefined, time), undefined);
  assert.ok(time.now() <= 10 * 60_000);
});
test("a tag on an older version is not accepted", async () => {
  const fetch = async () => reply(200, { version: "0.0.9" });
  assert.equal(
    await waitForNpm("@polymorfa/sdk", "latest", "0.1.0", {
      fetch,
      ...clock(),
    }),
    undefined,
  );
});
test("a registry outage never reads as a missing version", async () => {
  await assert.rejects(
    npmVersion("@polymorfa/sdk", "0.1.0", {
      fetch: async () => reply(503),
      ...clock(),
    }),
    /could not answer/,
  );
  await assert.rejects(
    npmVersion("@polymorfa/sdk", "0.1.0", {
      fetch: async () => reply(403),
      ...clock(),
    }),
    /returned 403/,
  );
});
test("missing packages are found before any upload", async () => {
  const fetch = async (url) =>
    reply(url.includes("ui-kit") ? 404 : 200, { version: "0.1.0" });
  assert.deepEqual(
    await missingNpmPackages(["@polymorfa/sdk", "@polymorfa/ui-kit"], {
      fetch,
      ...clock(),
    }),
    ["@polymorfa/ui-kit"],
  );
});

test("a prerelease-only package without a latest tag is not missing", async () => {
  const fetch = async (url) =>
    url.endsWith("/latest") ? reply(404) : reply(200, { "dist-tags": {} });
  assert.deepEqual(
    await missingNpmPackages(["@polymorfa/ui-kit"], { fetch, ...clock() }),
    [],
  );
});
