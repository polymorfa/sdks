import { crc32 } from "node:zlib";
// Synthetic SDK fixture, never sent over the network.
const fixture = Buffer.alloc(24);
fixture.writeUInt32BE(crc32(fixture.subarray(0, 20)), 20);
const fixtureKey = "pmfa_pt_" + fixture.toString("base64url");
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { redisStore } from "../lib/receipts";
import { POST } from "../app/api/webhooks/polymorfa/route";

const dir = mkdtempSync(join(tmpdir(), "pm-"));
const socket = join(dir, "r.sock");
let server: ChildProcess;
let calls = 0;
let sends = 0;
function redis(...args: string[]) {
  return JSON.parse(
    execFileSync("redis-cli", ["-s", socket, "--json", ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );
}
const options = { url: "https://cache.example.org", token: "fake" };

beforeAll(async () => {
  server = spawn("redis-server", [
    "--port",
    "0",
    "--save",
    "",
    "--dir",
    dir,
    "--unixsocket",
    socket,
    "--unixsocketperm",
    "700",
  ]);
  await vi.waitFor(() => expect(redis("PING")).toBe("PONG"), { timeout: 5000 });
  // Pass the real Upstash client commands to an isolated local Redis via its Unix socket.
  vi.stubGlobal(
    "fetch",
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const data = JSON.parse(String(init?.body));
      if (url === options.url + "/pipeline")
        return Response.json(
          data.map((args: unknown[]) => ({
            result: redis(...args.map(String)),
          })),
        );
      if (url === "https://api.openai.com/v1/responses") {
        calls++;
        return Response.json({
          id: "resp_1",
          created_at: 1700000000,
          model: "gpt-4.1-mini",
          status: "completed",
          output: [
            {
              type: "message",
              role: "assistant",
              id: "msg_1",
              status: "completed",
              content: [
                { type: "output_text", text: "Hello back!", annotations: [] },
              ],
            },
          ],
          usage: { input_tokens: 2, output_tokens: 3, total_tokens: 5 },
        });
      }
      if (
        url ===
        "https://eu.messaging.polymorfa.com/messaging/shop/messages/send"
      ) {
        expect(data).toEqual({
          conversation: { id: "55" },
          content: { text: "Hello back!" },
        });
        sends++;
        return Response.json({ success: true, data: { id: "45" } });
      }
      throw new Error("Unrecognized test endpoint");
    },
  );
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  server?.kill();
  rmSync(dir, { recursive: true, force: true });
});

it("allows a single lease owner and rejects stale writes in Redis", async () => {
  const store = redisStore(options);
  const results = await Promise.all(
    ["a", "b", "c"].map((owner) => store.replace("key", null, owner)),
  );
  expect(results.filter(Boolean)).toHaveLength(1);
  const owner = await store.get("key");
  expect(await store.replace("key", owner, "done")).toBe(true);
  expect(await store.replace("key", owner, "bad")).toBe(false);
  expect(await store.get("key")).toBe("done");
  expect(redis("TTL", "key")).toBeGreaterThan(600000);
});
it("runs the production route through OpenAI and Polymorfa HTTP fixtures with durable deduplication", async () => {
  const env = {
    POLYMORFA_REGION: "eu",
    POLYMORFA_API_KEY: fixtureKey,
    POLYMORFA_CONNECTION_ID: "shop",
    POLYMORFA_WEBHOOK_SECRET: "test-secret",
    NODE_ENV: "production",
    OPENAI_API_KEY: "test",
    UPSTASH_REDIS_REST_URL: options.url,
    UPSTASH_REDIS_REST_TOKEN: options.token,
  };
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const body = JSON.stringify({
    id: "event",
    connection: "shop",
    timestamp: "2026-12-07T13:03:22.000Z",
    event: "message.received",
    payload: {
      id: "42",
      conversation: { id: "55" },
      fromMe: false,
      isGroup: false,
      type: "text",
      text: "Hello",
    },
  });
  const signature = createHmac("sha256", "test-secret")
    .update(body)
    .digest("hex");
  for (let i = 0; i < 2; i++) {
    const res = await POST(
      new Request("https://example.org", {
        method: "POST",
        body,
        headers: { "X-Webhook-Signature": signature },
      }),
    );
    expect(res.status).toBe(200);
  }
  expect(calls).toBe(1);
  expect(sends).toBe(1);
});
