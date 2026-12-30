import { z } from "zod";
import { describe, expect, it, vi } from "vitest";
import {
  createClient,
  createNotify,
  NotifyRpcProviderError,
} from "@betternotify/core";
import { whatsappChannel, type RenderedWhatsApp } from "@betternotify/whatsapp";
import { polymorfaTransport } from "../src/index.js";

const to = "+5511999999999";
const config = {
  region: "br",
  connection: "sales team",
  apiKey: "test",
} as const;
const ctx = { route: "receipt", messageId: "abc", attempt: 1 };
const text = { action: "text", to, body: "Paid" } as const;
const success = { success: true, data: { id: "9007199254740993" } };
function setup(handler: typeof fetch = async () => Response.json(success)) {
  const fetch = vi.fn(handler);
  const transport = polymorfaTransport({ ...config, fetch });
  function request(index = 0) {
    const [url, init] = fetch.mock.calls[index]!;
    return {
      url,
      headers: new Headers(init!.headers),
      body: JSON.parse(String(init!.body)),
      method: init!.method,
    };
  }
  return { transport, fetch, request };
}

it("integrates with the released WhatsApp action builder and client", async () => {
  const { transport, request } = setup();
  const rpc = createNotify({ channels: { whatsapp: whatsappChannel() } });
  const catalog = rpc.catalog({
    receipt: rpc
      .whatsapp()
      .text()
      .input(z.object({ status: z.string() }))
      .body(({ input }) => input.status),
  });
  const client = createClient({
    catalog,
    transportsByChannel: { whatsapp: transport },
  });
  const receipt = await client.receipt.send({ to, input: { status: "Paid" } });
  expect(receipt.data).toEqual({ messageId: success.data.id });
  const sent = request();
  expect(sent.url).toBe(
    "https://br.messaging.polymorfa.com/messaging/sales%20team/messages/send",
  );
  expect(sent.method).toBe("POST");
  expect(sent.headers.get("authorization")).toBe("Bearer test");
  expect(sent.headers.get("polymorfa-version")).toBe("2026-09-22");
  expect(sent.headers.get("idempotency-key")).toMatch(/^[a-f0-9]{64}$/);
  expect(sent.body).toEqual({
    conversation: { phoneNumber: to },
    content: { text: "Paid" },
  });
});
it("uses EU without fallback and returns the provider ID as a string", async () => {
  const { fetch, request } = setup();
  const provider = polymorfaTransport({ ...config, region: "eu", fetch });
  expect(await provider.send(text, ctx)).toEqual({
    ok: true,
    data: { messageId: success.data.id },
  });
  expect(request().url).toMatch(/^https:\/\/eu\.messaging\.polymorfa\.com\//);
});
it("reuses a key for retries and distinguishes new sends of identical text", async () => {
  const { transport, request } = setup();
  for (const c of [ctx, { ...ctx, attempt: 2 }, { ...ctx, messageId: "next" }])
    await transport.send(text, c);
  const key = (n: number) => request(n).headers.get("idempotency-key");
  expect(key(0)).toMatch(/^[a-f0-9]{64}$/);
  expect(key(1)).toBe(key(0));
  expect(key(2)).not.toBe(key(0));
});
it.each([
  ["9007199254740993", { id: "9007199254740993" }],
  ["5511999999999:17@s.whatsapp.net", { phoneNumber: to }],
  ["BR.abc123", { bsuid: "BR.abc123" }],
] as const)("maps %s", async (to, expected) => {
  const { transport, request } = setup();
  await transport.send({ ...text, to }, ctx);
  expect(request().body.conversation).toEqual(expected);
});
const url = "https://cdn.example.org/file";
const examples: [RenderedWhatsApp, unknown][] = [
  [
    { action: "image", to, url, caption: "order" },
    { image: { url, caption: "order" } },
  ],
  [
    { action: "video", to, url, mimeType: "video/mp4" },
    { video: { url, mimeType: "video/mp4" } },
  ],
  [
    {
      action: "document",
      to,
      data: Buffer.from("abc"),
      mimeType: "text/plain",
      filename: "a.txt",
      caption: "txt",
    },
    {
      file: {
        base64: "YWJj",
        mimeType: "text/plain",
        filename: "a.txt",
        caption: "txt",
      },
    },
  ],
  [
    {
      action: "audio",
      to,
      data: new Uint8Array([1, 2]),
      mimeType: "audio/ogg",
    },
    { voice: { base64: "AQI=", mimeType: "audio/ogg" } },
  ],
  [
    { action: "location", to, latitude: 0, longitude: 2, address: "Main St" },
    { location: { lat: 0, long: 2, address: "Main St" } },
  ],
];
it.each(examples)("sends %o without a template", async (message, expected) => {
  const { transport, request } = setup();
  await transport.send(message, ctx);
  expect(request().body.content).toEqual(expected);
});
it("reacts using the message ID", async () => {
  const { transport, request } = setup();
  await transport.send(
    { action: "reaction", to, messageId: "17", emoji: "🚀" },
    ctx,
  );
  expect(request().url).toMatch(/messages\/react$/);
  expect(request().body).toEqual({
    conversation: { phoneNumber: to },
    id: "17",
    reaction: "🚀",
  });
});
describe("failures", () => {
  const invalid: RenderedWhatsApp[] = [
    { ...text, to: "123@lid" },
    { ...text, to: "" },
    { ...text, body: " " },
    { action: "image", to, url: "file:///etc/passwd" },
    { action: "audio", to, data: Buffer.alloc(0), mimeType: "audio/ogg" },
    { action: "location", to, latitude: 95, longitude: 0 },
    { action: "contacts", to, contacts: [] },
    { action: "reaction", to, messageId: "bad", emoji: "x" },
  ];
  it.each(invalid)("rejects %o before sending", async (message) => {
    const { transport, fetch } = setup();
    expect(await transport.send(message, ctx)).toMatchObject({
      ok: false,
      error: { code: "VALIDATION", retriable: false },
    });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([
    [401, "CONFIG", false],
    [403, "CONFIG", false],
    [422, "VALIDATION", false],
    [429, "RATE_LIMITED", true],
    [503, "PROVIDER", true],
    [504, "TIMEOUT", true],
    [409, "PROVIDER", false],
  ] as const)("maps HTTP %s", async (status, code, retriable) => {
    const { transport } = setup(async () =>
      Response.json(
        { error: { code: "example", message: "private" } },
        { status, headers: { "retry-after": "3" } },
      ),
    );
    const result = await transport.send(text, ctx);
    expect(result).toMatchObject({
      ok: false,
      error: {
        provider: "polymorfa",
        httpStatus: status,
        providerCode: "example",
        retryAfterMs: 3000,
        code,
        retriable,
        route: "receipt",
        messageId: "abc",
      },
    });
    if (!result.ok) {
      expect(result.error).toBeInstanceOf(NotifyRpcProviderError);
      expect(result.error.message).not.toContain("private");
    }
  });
  it("classifies an in-progress conflict as retryable", async () => {
    const { transport } = setup(async () =>
      Response.json(
        { error: { code: "idempotency_in_progress" } },
        { status: 409 },
      ),
    );
    expect(await transport.send(text, ctx)).toMatchObject({
      ok: false,
      error: { retriable: true },
    });
  });
  it.each([
    ["TimeoutError", "TIMEOUT"],
    ["TypeError", "PROVIDER"],
  ])("maps %s", async (name, code) => {
    const { transport } = setup(async () => {
      throw new DOMException("private", name);
    });
    expect(await transport.send(text, ctx)).toMatchObject({
      ok: false,
      error: { code, retriable: true },
    });
  });
  it.each(["{}", "bad", '{"success":true,"data":{}}'])(
    "rejects invalid receipts %s",
    async (body) => {
      const { transport } = setup(async () => new Response(body));
      expect(await transport.send(text, ctx)).toMatchObject({
        ok: false,
        error: { providerCode: "invalid_response" },
      });
    },
  );
  it("prevents arbitrary hostnames", () => {
    expect(() =>
      polymorfaTransport({ ...config, region: "xx" as "br" }),
    ).toThrow(/region/);
  });
});

it("supports a stable application key", async () => {
  const { fetch, request } = setup();
  const transport = polymorfaTransport({
    ...config,
    fetch,
    idempotencyKey: () => "job-1",
  });
  await transport.send(text, ctx);
  expect(request().headers.get("idempotency-key")).toBe("job-1");
});
it("sends contact data as one vCard and escapes injected line breaks", async () => {
  const { transport, request } = setup();
  await transport.send(
    {
      action: "contacts",
      to,
      contacts: [{ name: { formatted: "Jo\nTest" }, phones: [{ phone: to }] }],
    },
    ctx,
  );
  const card = request().body.content.contact.vcard;
  expect(card).toContain("FN:Jo\\nTest\r\n");
  expect(card).toContain("TEL:" + to);
});
it("translates interactive buttons and lists", async () => {
  const { transport, request } = setup();
  await transport.send(
    {
      action: "interactive",
      to,
      body: "Order",
      buttons: [{ id: "yes", title: "OK" }],
    },
    ctx,
  );
  expect(request().body.content.buttons).toEqual({
    body: "Order",
    buttons: [{ type: "reply", id: "yes", text: "OK" }],
  });
  const rows = [
    { id: "1", title: "Beirut" },
    {
      id: "2",
      title: "São Paulo",
      description: "Collect your order from the downtown store",
    },
  ];
  await transport.send(
    {
      action: "interactive",
      to,
      body: "Select",
      sections: [{ title: "Cities", rows }],
    },
    ctx,
  );
  expect(request(1).body.content.list.sections[0].rows).toEqual(rows);
});
it("supports optional approved templates", async () => {
  const { transport, request } = setup();
  await transport.send(
    { action: "template", to, templateName: "welcome", language: "en_US" },
    ctx,
  );
  expect(request().body.content.template).toEqual({
    name: "welcome",
    language: "en_US",
  });
});
