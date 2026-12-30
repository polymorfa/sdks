import { createHmac } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { handle, type Dependencies } from "../lib/handler";
import { memoryStore } from "../lib/receipts";
import { readDelivery, MAX_BYTES } from "../lib/webhook";
import { POST } from "../app/api/webhooks/polymorfa/route";

const secret = "test-hosted",
  localSecret = "test-cli";
const payload = {
  conversation: { id: "123", sender: { id: "123" } },
  id: "9007199254740993",
  type: "text",
  text: "What time is it?",
  fromMe: false,
  isGroup: false,
};
const event = {
  event: "message.received",
  id: "evt-1",
  connection: "shop",
  timestamp: "2026-10-19T14:03:22.000Z",
  payload,
};
function signature(body: string, key = secret) {
  return createHmac("sha256", key).update(body).digest("hex");
}
function request(data: unknown = event, headers?: HeadersInit) {
  const body = typeof data === "string" ? data : JSON.stringify(data);
  return new Request("https://example.org/api/webhooks/polymorfa", {
    method: "POST",
    body,
    headers: headers ?? { "X-Webhook-Signature": signature(body) },
  });
}
function setup() {
  const send = vi.fn<Dependencies["send"]>(async () => {});
  const generate = vi.fn<Dependencies["generate"]>(async () => "It is 2pm");
  const deps = {
    send,
    generate,
    secret,
    localSecret,
    store: memoryStore(),
    connection: "shop",
  };
  return { ...deps, run: (req: Request) => handle(req, deps) };
}
function cli(ts = Math.floor(Date.now() / 1000), key = localSecret) {
  const body = JSON.stringify(event);
  return request(body, {
    "Polymorfa-Local-Signature": `t=${ts},v1=${signature(ts + "." + body, key)}`,
  });
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it("verifies the raw body and responds to a direct conversation including a sender", async () => {
  const { run, generate, send } = setup();
  const response = await run(request("  " + JSON.stringify(event) + "\n"));
  expect(response.status).toBe(200);
  expect(generate).toHaveBeenCalledWith(payload.text, expect.any(AbortSignal));
  expect(send).toHaveBeenCalledWith(
    "123",
    "It is 2pm",
    expect.stringMatching(/^[a-f0-9]{64}$/),
    expect.any(AbortSignal),
  );
});
it.each([
  "",
  "0".repeat(64),
  signature("wrong"),
  signature(JSON.stringify(event)) + "00",
])("fails closed on a bad signature %s", async (value) => {
  const { run, generate } = setup();
  expect(
    (await run(request(event, { "x-webhook-signature": value }))).status,
  ).toBe(401);
  expect(generate).not.toHaveBeenCalled();
});
it("rejects reserialization of otherwise identical JSON", async () => {
  const { run } = setup();
  expect(
    (
      await run(
        request(JSON.stringify(event) + " ", {
          "x-webhook-signature": signature(JSON.stringify(event)),
        }),
      )
    ).status,
  ).toBe(401);
});
it("verifies CLI forwarding only when explicitly enabled", async () => {
  const { run } = setup();
  expect((await run(cli())).status).toBe(200);
  expect(await readDelivery(cli(), secret)).toMatchObject({ status: 401 });
  expect((await run(cli(undefined, secret))).status).toBe(401);
});
it.each([-301, 301])("rejects local timestamp offset %s", async (offset) => {
  vi.useFakeTimers().setSystemTime(1700000000000);
  const { run } = setup();
  expect((await run(cli(1700000000 + offset))).status).toBe(401);
});
it("limits streamed bytes before verification", async () => {
  expect((await setup().run(request("x".repeat(MAX_BYTES + 1)))).status).toBe(
    413,
  );
});
it.each([
  "{",
  {},
  { ...event, payload: { ...payload, conversation: { id: "../other" } } },
  { ...event, payload: { ...payload, text: "x".repeat(16001) } },
])("rejects invalid signed payload %#", async (data) => {
  const { run, generate } = setup();
  expect((await run(request(data))).status).toBe(400);
  expect(generate).not.toHaveBeenCalled();
});
it.each([
  { fromMe: true },
  { type: "image" },
  { isGroup: true },
  { isGroup: undefined, conversation: { id: "9", sender: { id: "4" } } },
  { unavailable: true },
])("ignores unsupported or unsafe payload %o", async (patch) => {
  const { run, generate } = setup();
  expect(
    (await run(request({ ...event, payload: { ...payload, ...patch } })))
      .status,
  ).toBe(200);
  expect(generate).not.toHaveBeenCalled();
});
it("does not answer status updates or another connection", async () => {
  const { run, generate } = setup();
  for (const change of [{ event: "message.sent" }, { connection: "other" }])
    expect((await run(request({ ...event, ...change }))).status).toBe(200);
  expect(generate).not.toHaveBeenCalled();
});
it("deduplicates by member ID across single and batched deliveries, preserving order", async () => {
  const { run, generate, send } = setup();
  const batch = {
    object: "event_batch",
    id: "b",
    version: 1,
    events: [
      event,
      {
        ...event,
        id: "evt-2",
        payload: { ...payload, id: "34", text: "second" },
      },
    ],
  };
  await run(request(event));
  await run(request(batch));
  await run(request(batch));
  expect(generate.mock.calls.map((c) => c[0])).toEqual([
    payload.text,
    "second",
  ]);
  expect(send.mock.calls[0][2]).not.toBe(send.mock.calls[1][2]);
});
it("does not acknowledge concurrently active work as complete", async () => {
  const { run, generate, send } = setup();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  generate.mockImplementationOnce(async () => {
    await pending;
    return "answer";
  });
  const first = run(request());
  await vi.waitFor(() => expect(generate).toHaveBeenCalledOnce());
  expect((await run(request())).status).toBe(503);
  release();
  expect((await first).status).toBe(200);
  expect((await run(request())).status).toBe(200);
  expect(send).toHaveBeenCalledOnce();
});
it("releases a failed generation and does not expose private errors", async () => {
  const { run, generate, send } = setup();
  generate.mockRejectedValueOnce(new Error("private"));
  const result = await run(request());
  expect(result.status).toBe(503);
  expect(await result.text()).not.toContain("private");
  expect((await run(request())).status).toBe(200);
  expect(send).toHaveBeenCalledOnce();
});
it("resends the exact stored draft and key after an ambiguous failure", async () => {
  const { run, generate, send } = setup();
  send.mockRejectedValueOnce(new Error("timeout"));
  expect((await run(request())).status).toBe(503);
  expect((await run(request())).status).toBe(200);
  expect(generate).toHaveBeenCalledOnce();
  expect(send.mock.calls[1].slice(0, 3)).toEqual(
    send.mock.calls[0].slice(0, 3),
  );
});
it("requires review instead of silently resending outside the API receipt window", async () => {
  vi.useFakeTimers();
  const { run, send } = setup();
  send.mockRejectedValueOnce(new Error());
  await run(request());
  vi.advanceTimersByTime(3600000);
  expect((await run(request())).status).toBe(409);
  expect(send).toHaveBeenCalledOnce();
});
it("production route requires a durable store and rejects CLI signatures", async () => {
  vi.stubEnv("NODE_ENV", "production");
  const env = {
    POLYMORFA_REGION: "br",
    POLYMORFA_API_KEY: "token",
    POLYMORFA_CONNECTION_ID: "shop",
    POLYMORFA_WEBHOOK_SECRET: secret,
    OPENAI_API_KEY: "example",
    UPSTASH_REDIS_REST_URL: "",
    UPSTASH_REDIS_REST_TOKEN: "",
  };
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
  vi.stubGlobal("fetch", vi.fn());
  expect((await POST(request())).status).toBe(503);
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.org");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
  expect((await POST(cli())).status).toBe(401);
  expect((await POST(request(event, {}))).status).toBe(401);
  expect(fetch).not.toHaveBeenCalled();
});
