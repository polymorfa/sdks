import { describe, expect, it, vi } from "vitest";
import {
  Client,
  MessagingClient,
  PolymorfaConfigurationError,
} from "../src/index.js";
import { TEAM_API_KEY } from "./support/credentials.js";

const HASH = `${"A".repeat(43)}=`;

function setup(body: unknown, status = 200) {
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () =>
      new Response(status === 204 ? null : JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
  );
  return {
    sent() {
      const [url, init] = fetch.mock.calls[0]!;
      return [
        init?.method,
        String(url),
        init?.body === undefined ? undefined : JSON.parse(String(init.body)),
      ];
    },
    messaging: new MessagingClient({
      credential: { type: "apiKey", value: TEAM_API_KEY },
      region: "br",
      fetch,
    }),
    client: new Client({
      credential: { type: "teamApiKey", value: TEAM_API_KEY },
      fetch,
    }),
  };
}

const testing =
  "https://br.messaging.polymorfa.com/messaging/testing/projects/p1/connections/test%20a";

describe("Testing", () => {
  const calls: [
    string,
    (client: MessagingClient) => Promise<{ data: unknown }>,
    [string, string, unknown],
    number?,
  ][] = [
    [
      "connection",
      (m) => m.testing.getConnection("p1", "test a"),
      ["GET", testing, undefined],
    ],
    [
      "cloud",
      (m) => m.testing.getCloud("p1", "test a"),
      ["GET", `${testing}/cloud`, undefined],
    ],
    [
      "messages",
      (m) =>
        m.testing.listCloudMessages("p1", "test a", {
          limit: 2,
          customer: "+15550100001",
        }),
      [
        "GET",
        `${testing}/cloud/messages?limit=2&customer=%2B15550100001`,
        undefined,
      ],
    ],
    [
      "outbound",
      (m) => m.testing.listCloudOutbound("p1", "test a", { after: "c/1" }),
      ["GET", `${testing}/cloud/outbound?after=c%2F1`, undefined],
    ],
    [
      "outbound message",
      (m) => m.testing.getCloudOutbound("p1", "test a", "m/1"),
      ["GET", `${testing}/cloud/outbound/m%2F1`, undefined],
    ],
    [
      "status",
      (m) =>
        m.testing.setCloudOutboundStatus("p1", "test a", "m1", {
          status: "failed",
          error: { code: 131026 },
        }),
      [
        "POST",
        `${testing}/cloud/outbound/m1/status`,
        { status: "failed", error: { code: 131026 } },
      ],
    ],
    [
      "inbound",
      (m) =>
        m.testing.sendCloudInbound("p1", "test a", {
          from: "+15550100001",
          message: { type: "text", text: "hi" },
        }),
      [
        "POST",
        `${testing}/cloud/inbound`,
        { from: "+15550100001", message: { type: "text", text: "hi" } },
      ],
      202,
    ],
    [
      "override",
      (m) =>
        m.testing.createCloudDeliveryOverride("p1", "test a", {
          to: "+15550100001",
          outcome: "hold",
          expiresInSeconds: 60,
        }),
      [
        "POST",
        `${testing}/cloud/delivery-overrides`,
        { to: "+15550100001", outcome: "hold", expiresInSeconds: 60 },
      ],
      201,
    ],
  ];
  it.each(calls)("calls %s", async (_name, run, expected, status = 200) => {
    const { messaging, sent } = setup({ ok: 1 }, status);
    expect((await run(messaging)).data).toEqual({ ok: 1 });
    expect(sent()).toEqual(expected);
  });

  it("deletes an override with no response body", async () => {
    const { messaging, sent } = setup(undefined, 204);
    const result = await messaging.testing.deleteCloudDeliveryOverride(
      "p1",
      "test a",
      "o1",
    );
    expect(result.data).toBeUndefined();
    expect(sent()).toEqual([
      "DELETE",
      `${testing}/cloud/delivery-overrides/o1`,
      undefined,
    ]);
  });

  it("refuses client tokens before sending", () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const browser = new MessagingClient({
      credential: { type: "clientToken", value: "pmfa_ct_YnJvd3Nlcg" },
      fetch,
    });
    expect(() => browser.testing.getCloud("p1", "a")).toThrow(
      PolymorfaConfigurationError,
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("stickers", () => {
  const base = "https://br.messaging.polymorfa.com/messaging/a/stickers";
  it("lists a page", async () => {
    const page = {
      success: true,
      data: [{ fileSha256: HASH, favorite: true }],
      nextCursor: null,
    };
    const { messaging, sent } = setup(page);
    const result = await messaging.stickers.list("a", {
      collection: "favorite",
      limit: 10,
    });
    expect(result.data).toEqual(page);
    expect(sent()).toEqual([
      "GET",
      `${base}?collection=favorite&limit=10`,
      undefined,
    ]);
  });

  const descriptor = {
    directPath: "/v/t62",
    mediaKey: HASH,
    fileSha256: HASH,
    fileEncSha256: HASH,
    mimeType: "image/webp" as const,
  };
  const writes: [
    string,
    (client: MessagingClient) => Promise<{ data: unknown }>,
    [string, string, unknown],
  ][] = [
    [
      "a favorite",
      (m) =>
        m.stickers.setFavorite("a", {
          fileSha256: HASH,
          favorite: true,
          descriptor,
        }),
      [
        "PUT",
        `${base}/favorite`,
        { fileSha256: HASH, favorite: true, descriptor },
      ],
    ],
    [
      "a removal",
      (m) =>
        m.stickers.removeRecent("a", {
          fileSha256: HASH,
          lastStickerSentTs: 5,
        }),
      [
        "POST",
        `${base}/recents/remove`,
        { fileSha256: HASH, lastStickerSentTs: 5 },
      ],
    ],
    [
      "a reupload request",
      (m) => m.stickers.requestReupload("a", { fileSha256s: [HASH] }),
      ["POST", `${base}/reuploads`, { fileSha256s: [HASH] }],
    ],
    [
      "a recents request",
      (m) => m.stickers.requestRecents("a"),
      ["POST", `${base}/recents/bootstrap`, undefined],
    ],
  ];
  it.each(writes)("sends %s", async (_name, run, expected) => {
    const { messaging, sent } = setup({
      success: true,
      data: { status: "applied" },
    });
    expect((await run(messaging)).data).toEqual({ status: "applied" });
    expect(sent()).toEqual(expected);
  });
});

describe("feature terms and Inspector claims", () => {
  const scope = {
    kind: "team" as const,
    id: "11111111-1111-4111-8111-111111111111",
  };
  const base = "https://eu.platform.polymorfa.com/platform/feature-terms";
  it("lists terms", async () => {
    const { client, sent } = setup({ success: true, data: { items: [] } });
    const result = await client.featureTerms.list({ locale: "pt-BR" });
    expect(result.data).toEqual({ items: [] });
    expect(sent()).toEqual(["GET", `${base}?locale=pt-BR`, undefined]);
  });
  it("accepts a version", async () => {
    const { client, sent } = setup({ success: true, data: { id: "a" } });
    const input = {
      scope,
      version: "v1",
      textDigest: "a".repeat(64),
      locale: "en" as const,
    };
    await client.featureTerms.accept("calls.simultaneous", input);
    expect(sent()).toEqual([
      "POST",
      `${base}/calls.simultaneous/accept`,
      input,
    ]);
  });
  it("withdraws when nothing was accepted", async () => {
    const { client, sent } = setup({ success: true, data: null });
    const result = await client.featureTerms.withdraw("key", { scope });
    expect(result.data).toBeNull();
    expect(sent()).toEqual(["POST", `${base}/key/withdraw`, { scope }]);
  });
  it("releases an Inspector claim in the Connection's region", async () => {
    const { client, sent } = setup({ data: { released: true } });
    const result = await client.connections.releaseInspectorClaim("c1");
    expect(result.data.data).toEqual({ released: true });
    expect(sent()).toEqual([
      "POST",
      "https://eu.messaging.polymorfa.com/platform/connections/c1/inspector/claim/release",
      {},
    ]);
  });
});

describe("QuickLink regions", () => {
  it("lets the browser session choose the region", async () => {
    const t = setup({ success: true, data: { id: "ql" } });
    const body = { region: "auto", autoRegionTarget: "customer" } as const;
    await t.messaging.quickLinks.create(body);
    expect(t.sent()).toEqual([
      "POST",
      "https://eu.platform.polymorfa.com/platform/quicklinks",
      body,
    ]);
  });

  it("rejects an unknown region before sending", () => {
    const t = setup({});
    expect(() =>
      t.messaging.quickLinks.create({ region: "us" as unknown as "eu" }),
    ).toThrow(PolymorfaConfigurationError);
  });
});
