// Registries accept an upload before every read path serves it. npm took two
// minutes on 2026-11-24, so a short wait reported a published version as failed
// and left the remaining packages unpublished.
export async function waitFor(
  check,
  {
    timeoutMs = 10 * 60_000,
    intervalMs = 10_000,
    now = Date.now,
    sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  } = {},
) {
  const deadline = now() + timeoutMs;
  while (true) {
    const result = await check();
    if (result !== undefined) return result;
    if (now() + intervalMs > deadline) return undefined;
    await sleep(intervalMs);
  }
}

const npmRegistry = "https://registry.npmjs.org";
async function npmRead(path, request) {
  const response = await request(`${npmRegistry}/${path}`, {
    signal: AbortSignal.timeout(30_000),
    redirect: "error",
  });
  if (response.status === 404) return undefined;
  // A registry error is not proof of absence. Keep waiting for a real answer.
  if (response.status === 429 || response.status >= 500) return null;
  if (response.status !== 200)
    throw new Error(`npm lookup for ${path} returned ${response.status}`);
  return response.json();
}

/** Resolves to the published manifest, undefined when absent; throws when npm cannot answer. */
export function npmVersion(name, version, options = {}) {
  return npmAnswer(
    `${encodeURIComponent(name)}/${encodeURIComponent(version)}`,
    options,
  );
}
async function npmAnswer(path, options) {
  const request = options.fetch ?? fetch;
  const answer = await waitFor(
    async () => {
      const value = await npmRead(path, request);
      return value === null ? undefined : { value };
    },
    { timeoutMs: 60_000, intervalMs: 5_000, ...options },
  );
  if (!answer)
    throw new Error(`npm could not answer for ${decodeURIComponent(path)}`);
  return answer.value;
}

/** Waits until npm serves a version or tag, optionally at an exact version. */
export function waitForNpm(name, reference, expected, options = {}) {
  const request = options.fetch ?? fetch;
  const path = `${encodeURIComponent(name)}/${encodeURIComponent(reference)}`;
  return waitFor(async () => {
    const value = await npmRead(path, request);
    return value && (!expected || value.version === expected)
      ? value
      : undefined;
  }, options);
}

/**
 * Trusted publishing cannot create an npm package. Find missing packages before
 * the first upload so one release never publishes only part of its set. This
 * asks for the package itself: a prerelease-only package may have no `latest`.
 */
export async function missingNpmPackages(names, options = {}) {
  const missing = [];
  for (const name of names)
    if ((await npmAnswer(encodeURIComponent(name), options)) === undefined)
      missing.push(name);
  return missing;
}
