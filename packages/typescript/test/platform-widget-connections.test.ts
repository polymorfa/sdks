import { TEAM_API_KEY } from "./support/credentials.js";
import { afterEach, describe, expect, expectTypeOf, it } from "vitest";

import {
  Client,
  type ApiResponse,
  type DataEnvelope,
  type ConnectionBatchRemoveResult,
  type ConnectionBatchStopResult,
} from "../src/index.js";
import {
  startTestServer,
  type RecordedRequest,
  type TestServer,
} from "./support/http-server.js";

const servers: TestServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function platformServer(): Promise<{
  client: Client;
  requests: RecordedRequest[];
}> {
  const server = await startTestServer(() => ({
    headers: {
      "content-type": "application/json",
      "x-request-id": "req_platform_widget_connections",
    },
    body: '{"data":{"id":"fixture"}}',
  }));
  servers.push(server);
  return {
    requests: server.requests,
    client: new Client({
      credential: {
        type: "teamApiKey",
        value: TEAM_API_KEY,
      },
      baseUrl: server.url,
      maxNetworkRetries: 0,
    }),
  };
}

describe("Client batch connection lifecycle", () => {
  it("requests bounded asynchronous stops without inventing per-item results", async () => {
    const { client, requests } = await platformServer();

    const stopped = await client.connections.stopMany(
      {
        projectId: "project/a",
        connectionIds: ["support", "connection/a"],
      },
      { idempotencyKey: "stop-connections-1" },
    );

    expectTypeOf(stopped).toEqualTypeOf<
      ApiResponse<DataEnvelope<ConnectionBatchStopResult>>
    >();
    expect(requests[0]).toMatchObject({
      method: "POST",
      path: "/platform/connections/stop",
      body: '{"projectId":"project/a","connectionIds":["support","connection/a"]}',
    });
    expect(requests[0]?.headers["idempotency-key"]).toBe("stop-connections-1");
  });

  it("permanently removes a bounded connection set", async () => {
    const { client, requests } = await platformServer();

    const removed = await client.connections.deleteMany(
      { connectionIds: ["support", "sales"] },
      { idempotencyKey: "delete-connections-1" },
    );

    expectTypeOf(removed).toEqualTypeOf<
      ApiResponse<DataEnvelope<ConnectionBatchRemoveResult>>
    >();
    expect(requests[0]).toMatchObject({
      method: "POST",
      path: "/platform/connections/delete",
      body: '{"connectionIds":["support","sales"]}',
    });
    expect(requests[0]?.headers["idempotency-key"]).toBe(
      "delete-connections-1",
    );
    expect(removed.metadata.requestId).toBe("req_platform_widget_connections");
  });

  it("types async connection deletion responses for single and batch delete", async () => {
    const requests: RecordedRequest[] = [];
    const responses = [
      {
        data: {
          removed: false,
          deleting: true,
          immediate: false,
          operationId: "550e8400-e29b-41d4-a716-446655440001",
          connectionId: "550e8400-e29b-41d4-a716-446655440000",
        },
      },
      {
        data: {
          removed: 1,
          deleting: 1,
          results: [
            {
              connectionId: "550e8400-e29b-41d4-a716-446655440000",
              status: "removed",
            },
            {
              connectionId: "550e8400-e29b-41d4-a716-446655440002",
              status: "deleting",
              operationId: "550e8400-e29b-41d4-a716-446655440003",
            },
          ],
        },
      },
    ];
    const server = await startTestServer((request) => {
      requests.push(request);
      return {
        status: 200,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(responses.shift() ?? { data: {} }),
      };
    });
    servers.push(server);
    const client = new Client({
      credential: { type: "teamApiKey", value: TEAM_API_KEY },
      baseUrl: server.url,
      maxNetworkRetries: 0,
    });

    const single = await client.connections.delete(
      "550e8400-e29b-41d4-a716-446655440000",
    );
    expect(single.data.data).toMatchObject({
      removed: false,
      deleting: true,
      immediate: false,
      operationId: "550e8400-e29b-41d4-a716-446655440001",
    });

    const batch = await client.connections.deleteMany({
      connectionIds: [
        "550e8400-e29b-41d4-a716-446655440000",
        "550e8400-e29b-41d4-a716-446655440002",
      ],
    });
    expect(batch.data.data).toMatchObject({
      removed: 1,
      deleting: 1,
      results: [
        {
          connectionId: "550e8400-e29b-41d4-a716-446655440000",
          status: "removed",
        },
        {
          connectionId: "550e8400-e29b-41d4-a716-446655440002",
          status: "deleting",
          operationId: "550e8400-e29b-41d4-a716-446655440003",
        },
      ],
    });
  });
});
