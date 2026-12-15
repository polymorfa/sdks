import { describe, expect, it } from "vitest";
import { Client } from "../src/index.js";

const TEAM_KEY = "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k";

describe("DataRightsResource and ProjectsResource.delete", () => {
  it("covers all team data-rights endpoints and self-serve project deletion", async () => {
    const seen: Array<{ method: string; url: string; body: string }> = [];
    const responses: Array<Response> = [
      new Response(
        JSON.stringify({
          success: true,
          data: {
            scope: "team",
            locale: "pt-BR",
            activeRegions: ["platform", "br"],
            categories: [],
            rights: [],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
      new Response(JSON.stringify({ success: true, data: { items: [] } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
      new Response(
        JSON.stringify({
          success: true,
          data: { id: "exp-1", scope: "team", status: "queued", parts: [] },
        }),
        { status: 202, headers: { "content-type": "application/json" } },
      ),
      new Response(
        JSON.stringify({
          success: true,
          data: { id: "exp-1", scope: "team", status: "ready", parts: [] },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
      new Response(
        JSON.stringify({
          success: true,
          data: {
            downloadUrl:
              "/platform/data/exports/exp-1/parts/part-1/download?token=tok",
            expiresAt: "2026-12-15T00:00:00Z",
            region: "platform",
            byteSize: 4,
            sha256: "abc",
            singleUse: true,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
      new Response(new Uint8Array([80, 75, 3, 4]), {
        status: 200,
        headers: { "content-type": "application/zip" },
      }),
      new Response(JSON.stringify({ success: true, data: { items: [] } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
      new Response(
        JSON.stringify({
          success: true,
          data: {
            id: "req-1",
            requestType: "rectification",
            jurisdiction: "gdpr",
            status: "open",
          },
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
      new Response(
        JSON.stringify({
          success: true,
          data: {
            commandId: "cmd-1",
            operationId: "op-1",
            status: "deleting",
            connectionsQueued: 2,
          },
        }),
        { status: 202, headers: { "content-type": "application/json" } },
      ),
    ];

    const client = new Client({
      credential: { type: "teamApiKey", value: TEAM_KEY },
      baseUrl: "https://api.polymorfa.test",
      fetch: async (input, init) => {
        const url =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        seen.push({
          method: init?.method ?? "GET",
          url,
          body: typeof init?.body === "string" ? init.body : "",
        });
        return responses.shift()!;
      },
    });

    const inv = await client.data.getInventory({ locale: "pt-BR" });
    expect(inv.data.activeRegions).toEqual(["platform", "br"]);

    expect((await client.data.listExports()).data.items).toEqual([]);
    expect((await client.data.createExport({ locale: "en" })).data.id).toBe(
      "exp-1",
    );
    expect((await client.data.getExport("exp-1")).data.status).toBe("ready");
    expect(
      (await client.data.issueDownloadLink("exp-1", "part-1")).data.singleUse,
    ).toBe(true);

    const zip = await client.data.downloadPart("exp-1", "part-1", "tok");
    expect(new Uint8Array(zip.data)).toEqual(new Uint8Array([80, 75, 3, 4]));

    expect((await client.data.listRequests()).data.items).toEqual([]);
    expect(
      (
        await client.data.createRequest({
          requestType: "rectification",
          jurisdiction: "gdpr",
          details: "Fix name",
        })
      ).data.id,
    ).toBe("req-1");

    const del = await client.projects.delete("proj-1");
    expect(del.data.data.status).toBe("deleting");
    expect(
      seen.map(
        (s) => `${s.method} ${new URL(s.url).pathname}${new URL(s.url).search}`,
      ),
    ).toEqual([
      "GET /platform/data/inventory?locale=pt-BR",
      "GET /platform/data/exports",
      "POST /platform/data/exports",
      "GET /platform/data/exports/exp-1",
      "POST /platform/data/exports/exp-1/parts/part-1/download-link",
      "GET /platform/data/exports/exp-1/parts/part-1/download?token=tok",
      "GET /platform/data/requests",
      "POST /platform/data/requests",
      "DELETE /platform/projects/proj-1",
    ]);
  });
});
