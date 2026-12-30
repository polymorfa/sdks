import { crc32 } from "node:zlib";
// Synthetic SDK fixture, never sent over the network.
const fixture = Buffer.alloc(24);
fixture.writeUInt32BE(crc32(fixture.subarray(0, 20)), 20);
const fixtureKey = "pmfa_pt_" + fixture.toString("base64url");
import { afterEach, expect, it, vi } from "vitest";
import { MockLanguageModelV4 } from "ai/test";
import { reply } from "../lib/agent";
import { configuration } from "../lib/config";
import { health, sendText } from "../lib/polymorfa";

const usage = {
  inputTokens: { total: 3, noCache: 3, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 4, text: 4, reasoning: 0 },
};
const call = {
  content: [
    {
      type: "tool-call" as const,
      toolCallId: "call1",
      toolName: "localTime",
      input: '{"timeZone":"Asia/Beirut"}',
    },
  ],
  finishReason: { unified: "tool-calls" as const, raw: "tool_calls" },
  usage,
  warnings: [],
};
const answer = {
  content: [{ type: "text" as const, text: "  In Beirut it is noon. " }],
  finishReason: { unified: "stop" as const, raw: "stop" },
  usage,
  warnings: [],
};
const env = {
  POLYMORFA_REGION: "br",
  POLYMORFA_API_KEY: fixtureKey,
  POLYMORFA_CONNECTION_ID: "sales team",
};
const client = configuration(env).messaging!;
afterEach(() => vi.unstubAllGlobals());
it("runs an actual AI SDK tool loop with a deterministic provider", async () => {
  const model = new MockLanguageModelV4({ doGenerate: [call, answer] });
  expect(
    await reply(model, "Time in Beirut?", new AbortController().signal),
  ).toBe("In Beirut it is noon.");
  expect(model.doGenerateCalls).toHaveLength(2);
  const result = model.doGenerateCalls[1].prompt.at(-1);
  expect(result?.role).toBe("tool");
  expect(JSON.stringify(result)).toContain("Asia/Beirut");
  expect(JSON.stringify(result)).toContain("timeZone");
});
it("caps tool usage at three iterations and never sends an empty answer", async () => {
  const model = new MockLanguageModelV4({ doGenerate: call });
  await expect(
    reply(model, "Time?", new AbortController().signal),
  ).rejects.toThrow(/No answer/);
  expect(model.doGenerateCalls).toHaveLength(3);
});
it.each(["br", "eu"])(
  "sends to the configured %s region only",
  async (region) => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ success: true, data: { id: "1" } }),
    );
    vi.stubGlobal("fetch", fetch);
    await sendText(
      configuration({ ...env, POLYMORFA_REGION: region }).messaging!,
      "77",
      "Hi",
      "key",
      new AbortController().signal,
    );
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe(
      "https://" +
        region +
        ".messaging.polymorfa.com/messaging/sales%20team/messages/send",
    );
    expect({
      ...init,
      headers: Object.fromEntries(new Headers(init?.headers)),
    }).toMatchObject({
      method: "POST",
      redirect: "error",
      headers: {
        authorization: "Bearer " + fixtureKey,
        "polymorfa-version": "2026-09-22",
        "idempotency-key": "key",
      },
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      conversation: { id: "77" },
      content: { text: "Hi" },
    });
  },
);
it.each([200, 401, 429, 503])(
  "rejects unsuccessful or missing send receipts %i",
  async (status) => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ success: true, data: {} }, { status }),
    );
    await expect(
      sendText(client, "77", "Hi", "key", new AbortController().signal),
    ).rejects.toThrow();
  },
);
it("disallows invalid region, partial storage configuration and production memory fallback", () => {
  expect(
    configuration({ ...env, POLYMORFA_REGION: "other" }).messaging,
  ).toBeUndefined();
  expect(configuration({ ...env, NODE_ENV: "production" }).memory).toBe(false);
  expect(configuration({ ...env, NODE_ENV: "development" }).memory).toBe(true);
  expect(
    configuration({
      ...env,
      NODE_ENV: "development",
      UPSTASH_REDIS_REST_TOKEN: "partial",
    }).memory,
  ).toBe(false);
});
it.each([
  [200, "Profile reachable"],
  [403, "Check key and profile access"],
  [404, "Check connection and region"],
  [429, "Rate limited"],
  [503, "Profile unavailable"],
] as const)(
  "checks profile access with status %i",
  async (status, expected) => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ success: true, data: { status: "private" } }, { status }),
    );
    vi.stubGlobal("fetch", fetch);
    expect(await health(client)).toBe(expected);
    expect(fetch.mock.calls[0][0]).toBe(client.base + "/profile");
  },
);
it("makes no requests for incomplete setup", async () => {
  vi.stubGlobal("fetch", vi.fn());
  expect(await health(undefined)).toBe("Setup needed");
  expect(fetch).not.toHaveBeenCalled();
});
