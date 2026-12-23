import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  Client,
  MessagingClient,
  type ContactDevice,
  type PlatformCampaignOperation,
  type PlatformCampaignStopResult,
  type PlatformConnection,
  type SendMessageRequest,
} from "../src/index.js";
import { TEAM_API_KEY } from "./support/credentials.js";
import { startTestServer, type TestServer } from "./support/http-server.js";
import {
  load,
  resolveRef,
  violations,
  type OpenApiDocument,
  type Schema,
} from "./support/openapi.js";

const specs = { messaging: load("messaging"), platform: load("platform") };
const ID = "00000000-0000-4000-8000-000000000001";
const PROJECT = "00000000-0000-4000-8000-000000000002";
const HASH = "B".repeat(42) + "A=";

function operation(spec: OpenApiDocument, method: string, path: string) {
  const found = spec.paths[path]?.[method];
  if (found === undefined) throw new Error(`No ${method} ${path}`);
  return found as {
    readonly requestBody: {
      readonly content: Record<string, { readonly schema: Schema }>;
    };
    readonly responses: Record<
      string,
      { readonly content: Record<string, { readonly schema: Schema }> }
    >;
  };
}

/** Schema problems of a JSON request body for one documented operation. */
function requestProblems(
  family: keyof typeof specs,
  method: string,
  path: string,
  body: unknown,
) {
  const spec = specs[family];
  const schema = operation(spec, method, path).requestBody.content[
    "application/json"
  ]!.schema;
  return violations(spec, schema, body);
}

function dataProblems(
  family: keyof typeof specs,
  method: string,
  path: string,
  data: unknown,
) {
  const spec = specs[family];
  const schema = resolveRef(
    spec,
    operation(spec, method, path).responses["200"]!.content["application/json"]!
      .schema,
  );
  return violations(spec, schema.properties!["data"]!, data);
}

let server: TestServer;
let messaging: MessagingClient;
let platform: Client;
beforeAll(async () => {
  server = await startTestServer(() => ({
    body: '{"success":true,"data":{"id":"739182640518203"}}',
  }));
  messaging = new MessagingClient({
    credential: { type: "apiKey", value: TEAM_API_KEY },
    baseUrl: server.url,
  });
  platform = new Client({
    credential: { type: "teamApiKey", value: TEAM_API_KEY },
    baseUrl: server.url,
  });
});
afterAll(() => server.close());

const file = {
  directPath: "/v/file.enc",
  url: "https://mmg.whatsapp.net/v/file.enc",
  mediaKey: HASH,
  fileSha256: HASH,
  fileEncSha256: HASH,
  fileLength: 10,
};
const base64 = "AAAA";
const url = "https://example.com/file";
type Content = SendMessageRequest["content"];
const CONTENTS: Readonly<Record<string, Content>> = {
  "image with HD quality": { image: { url, caption: "Hi", quality: "hd" } },
  "video with a thumbnail": { video: { base64, thumbnail: base64 } },
  "video descriptor": {
    video: {
      descriptor: { ...file, mimeType: "video/mp4", thumbnail: base64 },
      caption: "Clip",
    },
  },
  "file with a thumbnail": {
    file: { url, filename: "a.pdf", thumbnail: base64 },
  },
  "voice note": { voice: { url, ptt: true } },
  "sticker from a URL": {
    sticker: { url, emojis: ["\u{1F44B}"], accessibilityLabel: "Waving hand" },
  },
  "sticker from base64": { sticker: { base64 } },
  "Lottie sticker descriptor": {
    sticker: {
      descriptor: {
        ...file,
        mimeType: "application/was",
        stickerType: "lottie",
      },
    },
  },
  "sticker pack built by the API": {
    stickerPack: {
      id: "pack-1",
      name: "Greetings",
      publisher: "Acme",
      items: [{ url, emojis: ["\u{1F44B}"] }, { base64 }],
      trayIcon: { url },
    },
  },
  "uploaded sticker pack": {
    stickerPack: {
      id: "pack-1",
      name: "Greetings",
      publisher: "Acme",
      items: [{ fileName: "1.webp", stickerType: "static" }],
      descriptor: { ...file, mimeType: "application/zip" },
    },
  },
  "forwarded sticker pack": { stickerPack: { forwardMedia: "AAAA" } },
};

describe("request bodies match the API description", () => {
  it.each(Object.entries(CONTENTS))("sends %s", async (_name, content) => {
    const body = {
      conversation: { phoneNumber: "+15551234567" },
      content,
    } as SendMessageRequest;
    await messaging.messages.send("support", body);
    const sent = JSON.parse(server.requests.at(-1)!.body) as unknown;
    expect(sent).toEqual(body);
    expect(
      requestProblems(
        "messaging",
        "post",
        "/messaging/{connection}/messages/send",
        sent,
      ),
    ).toEqual([]);
  });

  it("refuses sticker fields the API does not accept", async () => {
    for (const sticker of [
      { descriptor: { ...file, mimeType: "image/webp", isAnimated: true } },
      { url, base64 },
      {},
    ]) {
      const before = server.requests.length;
      await expect(
        (async () =>
          messaging.messages.send("support", {
            conversation: { phoneNumber: "+15551234567" },
            content: { sticker },
          } as never))(),
      ).rejects.toMatchObject({ code: "configuration_error" });
      expect(server.requests).toHaveLength(before);
    }
  });

  it("sends the project with every campaign action", async () => {
    const scope = { projectId: PROJECT };
    const { campaigns } = platform;
    const calls = {
      pause: () => campaigns.pause(ID, scope),
      resume: () => campaigns.resume(ID, scope),
      stop: () => campaigns.stop(ID, scope),
      archive: () => campaigns.archive(ID, scope),
      duplicate: () => campaigns.duplicate(ID, { ...scope, name: "Copy" }),
      requeue: () =>
        campaigns.requeue(ID, { ...scope, includeSkippedError: true }),
    };
    for (const [action, call] of Object.entries(calls)) {
      await call();
      const request = server.requests.at(-1)!;
      expect(request.path).toBe(`/platform/campaigns/${ID}/${action}`);
      expect(JSON.parse(request.body)).toMatchObject(scope);
    }
  });

  it("allows stickers in client tokens", async () => {
    await messaging.clientTokens.mint({
      connection: "support",
      ephemeralId: "browser-1",
      allow: ["stickers_manage"],
    });
    const sent = JSON.parse(server.requests.at(-1)!.body) as unknown;
    expect(sent).toMatchObject({ allow: ["stickers_manage"] });
    expect(
      requestProblems("platform", "post", "/platform/client-tokens", sent),
    ).toEqual([]);
  });
});

describe("response types match the API description", () => {
  it("contact devices", () => {
    const devices: readonly ContactDevice[] = [
      { id: "739182640518203", phoneNumber: "+15551234567", device: 0 },
      { device: 3 },
    ];
    expect(
      dataProblems(
        "messaging",
        "get",
        "/messaging/{connection}/contacts/{contactId}/devices",
        devices,
      ),
    ).toEqual([]);
  });

  it("Platform Connections", () => {
    const connection: PlatformConnection = {
      _id: ID,
      _creationTime: 1_790_000_000_000,
      projectId: PROJECT,
      connectionId: "support",
      name: null,
      phone: null,
      platform: null,
      isBusiness: false,
      testMode: false,
      homeRegion: null,
      tierOverride: null,
      status: "stopped",
      statusReason: null,
      messageCount: 0,
      lastActiveAt: null,
      paidUntil: null,
      customer: { id: ID, name: null, isDefault: true },
      claim: {
        kind: "claimed-elsewhere",
        displayName: "A teammate",
        avatarUrl: null,
        avatarSeed: "seed",
        claimedAt: 1_790_000_000_000,
      },
      inspector: {
        claim: { claimed: true, claimedAt: "2026-12-01T00:00:00Z" },
      },
    };
    const placed: readonly PlatformConnection[] = (["eu", "br"] as const).map(
      (homeRegion) => ({ ...connection, homeRegion }),
    );
    expect(
      dataProblems("platform", "get", "/platform/connections", [
        connection,
        ...placed,
      ]),
    ).toEqual([]);
    expect(
      dataProblems("platform", "get", "/platform/connections", [
        { ...connection, homeRegion: "us" },
      ]),
    ).toEqual(['$[0].homeRegion="us" is outside the enum']);
  });

  it("stopped and paused campaigns", () => {
    const base = { id: ID, status: "cancelled" } as const;
    const stopped: PlatformCampaignStopResult = { ...base, operationId: null };
    const paused: PlatformCampaignOperation = { ...base, operationId: ID };
    const path = "/platform/campaigns/{campaignId}/";
    expect(dataProblems("platform", "post", `${path}stop`, stopped)).toEqual(
      [],
    );
    expect(dataProblems("platform", "post", `${path}pause`, paused)).toEqual(
      [],
    );
  });
});
