import { afterEach, expect, it } from "vitest";
import { Client } from "../src/index.js";
import { TEAM_API_KEY } from "./support/credentials.js";
import { startTestServer, type TestServer } from "./support/http-server.js";

const servers: TestServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

it("sends only the allowed team webhook test body", async () => {
  const server = await startTestServer(() => ({
    status: 200,
    body: JSON.stringify({ data: { operationId: "operation-1" } }),
  }));
  servers.push(server);
  const client = new Client({
    credential: { type: "teamApiKey", value: TEAM_API_KEY },
    baseUrl: server.url,
  });
  await client.webhooks.test("hook-1", { eventType: "polymorfa.test" });
  expect(server.requests[0]).toMatchObject({
    method: "POST",
    path: "/platform/webhooks/hook-1/tests",
    body: '{"eventType":"polymorfa.test"}',
  });
});

it("rejects removed fields on team and project webhook test inputs", () => {
  const client = new Client({
    credential: { type: "teamApiKey", value: TEAM_API_KEY },
  });
  const invalidTests = () => {
    // @ts-expect-error webhook tests reject supplied bodies
    client.webhooks.test("hook-1", { body: { event: "x" } });
    // @ts-expect-error webhook tests reject Connection IDs
    client.project("project").webhooks.test("hook-1", { connectionId: "c" });
  };
  expect(invalidTests).toBeTypeOf("function");
});
