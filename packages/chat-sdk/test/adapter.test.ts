import { createHmac } from "node:crypto";
import { Chat, emoji, type ChatInstance } from "chat";
import { createMemoryState } from "@chat-adapter/state-memory";
import { expect, it, vi } from "vitest";
import {
  createPolymorfaAdapter,
  normalizeIdentity,
  verifySignature,
  type PolymorfaMessage,
} from "../src/index.js";
import { MAX_BYTES } from "../src/webhook.js";

const config = {
  connection: "shop",
  apiKey: "token",
  webhookSecret: "signing",
  region: "eu",
} as const;
const timestamp = "2026-10-19T14:03:22.000Z";
const message: PolymorfaMessage = {
  id: "9007199254740993",
  conversation: { id: "75", phoneNumber: "+15550001111" },
  type: "text",
  text: "Hello 👋",
  timestamp: 1792418602,
  fromMe: false,
  pushName: "Jo",
  isGroup: false,
  whatsapp_ids: { linked_devices: "WA_MESSAGE" },
};
const event = {
  id: "evt-1",
  event: "message.received",
  connection: "shop",
  timestamp,
  payload: message,
};
const sign = (body: string) =>
  createHmac("sha256", config.webhookSecret).update(body).digest("hex");
function request(data: unknown = event, signature?: string) {
  const body = typeof data === "string" ? data : JSON.stringify(data);
  return new Request("https://example.test", {
    method: "POST",
    body,
    headers: { "X-Webhook-Signature": signature ?? sign(body) },
  });
}
async function setup() {
  const adapter = createPolymorfaAdapter(config);
  const chat = {
    processMessage: vi.fn(),
    processReaction: vi.fn(),
    processMessageUpdated: vi.fn(),
    processMessageDeleted: vi.fn(),
  };
  await adapter.initialize(chat as unknown as ChatInstance);
  return { adapter, chat };
}
const thread = "polymorfa:shop:dm:75";
const group = "polymorfa:shop:group:75";

it("receives a signed DM through Chat and deduplicates delivery retries", async () => {
  const adapter = createPolymorfaAdapter(config);
  const bot = new Chat({
    userName: "Shop",
    adapters: { polymorfa: adapter },
    state: createMemoryState(),
  });
  const seen = vi.fn();
  bot.onDirectMessage(async (t, m) => {
    seen(t.id, m.text);
  });
  for (let i = 0; i < 2; i++)
    expect((await bot.webhooks.polymorfa(request())).status).toBe(200);
  expect(seen).toHaveBeenCalledExactlyOnceWith(thread, "Hello 👋");
  await bot.shutdown();
});
it("verifies exact bytes including whitespace", () => {
  const bytes = Buffer.from(" 🧑‍💻 ");
  expect(verifySignature(bytes, sign(" 🧑‍💻 "), "signing")).toBe(true);
  expect(verifySignature(bytes, sign("🧑‍💻"), "signing")).toBe(false);
});
it.each([
  "",
  "f".repeat(64),
  sign(JSON.stringify(event)) + "00",
  "sha256=" + sign(JSON.stringify(event)),
  sign(JSON.stringify(event)).toUpperCase(),
])("rejects invalid signature %s", async (signature) => {
  const { adapter, chat } = await setup();
  expect((await adapter.handleWebhook(request(event, signature))).status).toBe(
    401,
  );
  expect(chat.processMessage).not.toHaveBeenCalled();
});
it.each([
  "{",
  "{}",
  { ...event, payload: { id: "1" } },
  { ...event, payload: { ...message, timestamp: "invalid" } },
  { object: "event_batch", version: 2, events: [event] },
])("rejects malformed verified data %o", async (body) => {
  const { adapter } = await setup();
  expect((await adapter.handleWebhook(request(body))).status).toBe(400);
});
it("caps streamed bodies even without a length header", async () => {
  const { adapter } = await setup();
  expect(
    (await adapter.handleWebhook(request("x".repeat(MAX_BYTES + 1)))).status,
  ).toBe(413);
});
it("does not acknowledge a delivery before initialization", async () => {
  expect(
    (await createPolymorfaAdapter(config).handleWebhook(request())).status,
  ).toBe(503);
});
it("prevalidates all batch members and ignores unrelated connections, events and echoes", async () => {
  const { adapter, chat } = await setup();
  const batch = {
    object: "event_batch",
    version: 1,
    id: "b",
    events: [
      { ...event, event: "connection.status" },
      { ...event, payload: { ...message, fromMe: true } },
      { ...event, connection: "other" },
      event,
    ],
  };
  expect(
    (
      await adapter.handleWebhook(
        request({
          ...batch,
          events: [...batch.events, { ...event, payload: {} }],
        }),
      )
    ).status,
  ).toBe(400);
  expect(chat.processMessage).not.toHaveBeenCalled();
  const options = { waitUntil: vi.fn() };
  await adapter.handleWebhook(request(batch), options);
  expect(chat.processMessage).toHaveBeenCalledExactlyOnceWith(
    adapter,
    thread,
    expect.objectContaining({ id: message.id }),
    {},
  );
  expect(options.waitUntil).toHaveBeenCalledOnce();
});
it("routes group replies by group, keeps participant and quoted IDs separate", async () => {
  const { adapter } = await setup();
  const result = adapter.parseMessage({
    ...message,
    conversation: { id: "75", sender: { lid: "911:4@lid" } },
    isGroup: true,
    parentMessageId: "WA1",
  });
  expect(result.threadId).toBe(group);
  expect(result.author).toMatchObject({ userId: "911@lid", fullName: "Jo" });
  expect(result.replyTo?.id).toBe("WA1");
  expect(result.metadata.dateSent.getTime()).toBe(1792418602000);
  expect(adapter.isDM(group)).toBe(false);
  expect(adapter.channelIdFromThreadId(group)).toBe(group);
});
it("prefers public context ID and handles Cloud sender, interactive and unix string fields", async () => {
  const { adapter } = await setup();
  const result = adapter.parseMessage({
    id: "5",
    type: "interactive",
    timestamp: "1792418602",
    conversation: { id: "75", sender: { id: "6" } },
    senderName: "Ann",
    parentMessageId: "wa",
    context: { id: "23" },
    interactive: { button_reply: { title: "Buy" } },
    replyChoice: { kind: "button", id: "button1" },
  });
  expect(result).toMatchObject({
    text: "Buy",
    threadId: group,
    replyTo: { id: "23" },
    author: { userId: "6", fullName: "Ann" },
  });
});
it.each([
  ["image", "image"],
  ["audio", "audio"],
  ["document", "file"],
  ["video", "video"],
  ["sticker", "image"],
])("normalizes %s", async (type, expected) => {
  const { adapter } = await setup();
  const parsed = adapter.parseMessage({
    ...message,
    type: type!,
    text: undefined,
    caption: "hello",
    mediaUrl: "https://cdn.example.org/item",
    filename: "item",
    mimeType: "example/media",
  });
  expect(parsed.text).toBe("hello");
  expect(parsed.attachments[0]).toMatchObject({
    type: expected,
    url: "https://cdn.example.org/item",
    name: "item",
    mimeType: "example/media",
  });
});
it("preserves cloud media metadata without automatically fetching media", async () => {
  const { adapter } = await setup();
  const parsed = adapter.parseMessage({
    ...message,
    type: "image",
    text: undefined,
    media: { id: "media123", mime_type: "image/png", caption: "Hi" },
  });
  expect(parsed.text).toBe("Hi");
  expect(parsed.attachments[0]).toMatchObject({
    mimeType: "image/png",
    fetchMetadata: { mediaId: "media123" },
  });
});
it.each(["👍", ""])(
  "dispatches reaction %s to the target message",
  async (reaction) => {
    const { adapter, chat } = await setup();
    await adapter.handleWebhook(
      request({
        ...event,
        event: "message.reaction",
        payload: { ...message, type: "reaction", reactionTo: "42", reaction },
      }),
    );
    expect(chat.processReaction).toHaveBeenCalledWith(
      expect.objectContaining({
        messageId: "42",
        rawEmoji: reaction,
        added: !!reaction,
        threadId: thread,
      }),
      undefined,
    );
    expect(chat.processMessage).not.toHaveBeenCalled();
  },
);
it("routes updates and revocations to the corresponding SDK events", async () => {
  const { adapter, chat } = await setup();
  await adapter.handleWebhook(request({ ...event, event: "message.edited" }));
  await adapter.handleWebhook(
    request({
      ...event,
      event: "message.revoked",
      payload: { ...message, revokedId: "22" },
    }),
  );
  expect(chat.processMessageUpdated).toHaveBeenCalledOnce();
  expect(chat.processMessageDeleted).toHaveBeenCalledWith(
    expect.objectContaining({ messageId: "22" }),
    undefined,
  );
});
it("canonicalizes phone JIDs while preserving opaque LIDs and group JIDs", async () => {
  const { adapter } = await setup();
  expect(normalizeIdentity("12345:7@s.whatsapp.net")).toBe("+12345");
  expect(normalizeIdentity("12345:7@lid")).toBe("12345@lid");
  const address = { conversationId: "123-456@g.us", isGroup: true };
  expect(adapter.decodeThreadId(adapter.encodeThreadId(address))).toEqual(
    address,
  );
  expect(() => adapter.decodeThreadId("polymorfa:other:dm:75")).toThrow();
  expect(() => adapter.decodeThreadId(thread + ":extra")).toThrow();
});
it("rejects empty webhook configuration", () => {
  expect(() =>
    createPolymorfaAdapter({ ...config, webhookSecret: "" }),
  ).toThrow();
});

function transport(
  data: unknown = { id: "44", timestamp, conversation: { id: "75" } },
  status = 200,
) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json(
      status === 200
        ? { success: true, data, nextCursor: "next" }
        : { error: { code: "missing_scope", request_id: "abc" } },
      { status },
    ),
  );
  const adapter = createPolymorfaAdapter({ ...config, fetch });
  function call(n = 0) {
    const [url, init] = fetch.mock.calls[n]!;
    return {
      url,
      method: init?.method,
      headers: new Headers(init?.headers),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
  }
  return { adapter, call, fetch };
}
it("sends formatted quoted group messages using regional auth and idempotency", async () => {
  const { adapter, call } = transport();
  const sent = await adapter.reply(
    group,
    "42",
    { markdown: "**Hello** _there_" },
    { idempotencyKey: "job-1" },
  );
  expect(sent).toMatchObject({
    id: "44",
    threadId: group,
    raw: { fromMe: true, isGroup: true },
  });
  expect(call()).toMatchObject({
    method: "POST",
    url: "https://eu.messaging.polymorfa.com/messaging/shop/messages/send",
    body: {
      conversation: { id: "75" },
      quotedMessage: { id: "42" },
      content: { text: "*Hello* _there_" },
    },
  });
  expect(call().headers.get("authorization")).toBe("Bearer token");
  expect(call().headers.get("idempotency-key")).toBe("job-1");
});
it("selects Brazil and uses E.164 for outbound phone JIDs", async () => {
  const { fetch, call } = transport();
  const adapter = createPolymorfaAdapter({ ...config, region: "br", fetch });
  await adapter.postMessage(
    await adapter.openDM("15550001111:5@s.whatsapp.net"),
    "Hi",
  );
  expect(call().url).toContain("https://br.messaging.polymorfa.com/");
  expect(call().body.conversation).toEqual({ phoneNumber: "+15550001111" });
});
it("never silently sends to the numeric portion of a LID", async () => {
  const { adapter, fetch, call } = transport();
  const lid = await adapter.openDM("123:9@lid");
  await expect(adapter.postMessage(lid, "Hello")).rejects.toThrow(
    /resolveAddress/,
  );
  expect(fetch).not.toHaveBeenCalled();
  const resolveAddress = vi.fn(async () => "982");
  await createPolymorfaAdapter({
    ...config,
    fetch,
    resolveAddress,
  }).postMessage(lid, "Hello");
  expect(resolveAddress).toHaveBeenCalledWith("123@lid");
  expect(call().body.conversation).toEqual({ id: "982" });
});
it("sends an uploaded file or URL with caption", async () => {
  const { adapter, call } = transport();
  await adapter.postMessage(thread, {
    raw: "invoice",
    files: [{ filename: "a.pdf", data: Buffer.from("abc") }],
  });
  expect(call().body.content).toEqual({
    file: { filename: "a.pdf", base64: "YWJj", caption: "invoice" },
  });
  await adapter.postMessage(thread, {
    raw: "",
    attachments: [{ type: "image", url: "https://example.org/img" }],
  });
  expect(call(1).body.content).toEqual({
    image: { url: "https://example.org/img" },
  });
});
it("refuses multiple files or empty messages without a side effect", async () => {
  const { adapter, fetch } = transport();
  await expect(
    adapter.postMessage(thread, {
      raw: "text",
      attachments: [{ type: "image" }, { type: "audio" }],
    }),
  ).rejects.toThrow();
  await expect(adapter.postMessage(thread, " ")).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});
it("edits and deletes with separate keys", async () => {
  const { adapter, call } = transport();
  await adapter.editMessage(group, "43", "updated");
  await adapter.deleteMessage(group, "43");
  expect(call()).toMatchObject({
    url: "https://eu.messaging.polymorfa.com/messaging/shop/chats/75/messages/43",
    method: "PUT",
    body: { text: "updated" },
  });
  expect(call(1).method).toBe("DELETE");
  expect(call().headers.get("idempotency-key")).toBeTruthy();
  expect(call().headers.get("idempotency-key")).not.toBe(
    call(1).headers.get("idempotency-key"),
  );
});
it("adds and removes a Unicode reaction", async () => {
  const { adapter, call } = transport();
  await adapter.addReaction(thread, "43", emoji.thumbs_up);
  await adapter.removeReaction(thread, "43", "👍");
  expect(call().url).toMatch(/messages\/react$/);
  expect(call().body).toEqual({
    conversation: { id: "75" },
    id: "43",
    reaction: "👍",
  });
  expect(call(1).body.reaction).toBe("");
});
it("types against a received message then pauses", async () => {
  const { adapter, call } = transport();
  await adapter.startTyping(thread, undefined, { messageId: "24" });
  await adapter.endTyping(thread);
  expect(call().body).toEqual({
    state: "typing",
    id: "24",
    conversation: { id: "75" },
  });
  expect(call(1).body.state).toBe("paused");
});
it("reads chat metadata", async () => {
  const { adapter } = transport({
    conversation: { id: "75", username: "Jo" },
    kind: "direct",
  });
  expect(await adapter.fetchThread(thread)).toMatchObject({
    channelName: "Jo",
    isDM: true,
  });
});
it("returns oldest first within each backward history page", async () => {
  const { adapter, call } = transport([
    { ...message, id: "8" },
    { ...message, id: "7" },
  ]);
  const result = await adapter.fetchMessages(group, {
    cursor: "before",
    limit: 200,
  });
  expect(result.messages.map((m) => m.id)).toEqual(["7", "8"]);
  expect(result.messages[0]?.threadId).toBe(group);
  expect(result.nextCursor).toBe("next");
  expect(call().url).toMatch(/messages\?order=desc&limit=100&cursor=before/);
  expect(call().headers.has("idempotency-key")).toBe(false);
});
it("preserves ascending API order when reading forward", async () => {
  const { adapter, call } = transport([
    { ...message, id: "7" },
    { ...message, id: "8" },
  ]);
  const result = await adapter.fetchMessages(thread, { direction: "forward" });
  expect(result.messages.map((m) => m.id)).toEqual(["7", "8"]);
  expect(call().url).toContain("order=asc");
});
it("returns null on missing history and preserves API error details on other failures", async () => {
  expect(
    await transport(null, 404).adapter.fetchMessage(thread, "7"),
  ).toBeNull();
  await expect(
    transport(null, 403).adapter.postMessage(thread, "Hi"),
  ).rejects.toMatchObject({
    status: 403,
    code: "missing_scope",
    requestId: "abc",
  });
});
it("returns early when the host owns background work and propagates opted-in failures", async () => {
  const { adapter, chat } = await setup();
  const waitUntil = vi.fn();
  let reject!: (error: Error) => void;
  chat.processMessage.mockImplementation(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  expect(
    (
      await adapter.handleWebhook(request(), {
        waitUntil,
        propagateHandlerErrors: true,
      })
    ).status,
  ).toBe(200);
  reject(new Error("worker failed"));
  await expect(waitUntil.mock.calls[0]![0]).rejects.toThrow("worker failed");
});
it("verifies local forwarding only with the dedicated secret", async () => {
  const body = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", "forward")
    .update(t + "." + body)
    .digest("hex");
  const req = () =>
    new Request("https://example.test", {
      method: "POST",
      body,
      headers: { "Polymorfa-Local-Signature": `t=${t},v1=${v1}` },
    });
  const { adapter, chat } = await setup();
  expect((await adapter.handleWebhook(req())).status).toBe(401);
  const dev = createPolymorfaAdapter({
    ...config,
    localWebhookSecret: "forward",
  });
  await dev.initialize(chat as unknown as ChatInstance);
  expect((await dev.handleWebhook(req())).status).toBe(200);
  expect(chat.processMessage).toHaveBeenCalledOnce();
});
