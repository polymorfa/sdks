import { describe, expect, it } from "vitest";
import { Client } from "../src/index.js";

const TEAM_KEY = "pmfa_AAECAwQFBgcICQoLDA0ODxAREhM73f-k";

describe("ProjectsResource.delete", () => {
  it("requests self-serve project deletion", async () => {
    const seen: string[] = [];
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
        seen.push(`${init?.method ?? "GET"} ${new URL(url).pathname}`);
        return new Response(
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
        );
      },
    });

    const del = await client.projects.delete("proj-1");
    expect(del.data.data.status).toBe("deleting");
    expect(del.data.data.connectionsQueued).toBe(2);
    expect(seen).toEqual(["DELETE /platform/projects/proj-1"]);
  });
});
