import { TEAM_API_KEY } from "./support/credentials.js";
import { afterEach, describe, expect, expectTypeOf, it } from "vitest";

import {
  AuditLogsResource,
  MembersResource,
  Client,
  SecurityIncidentsResource,
  ConnectionBansResource,
  type ApiResponse,
  type AuditLog,
  type DataEnvelope,
  type ManagementOperation,
  type TeamMember,
  type SecurityIncident,
  type ConnectionBan,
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

async function platformAccessServer(): Promise<{
  client: Client;
  requests: RecordedRequest[];
}> {
  const server = await startTestServer(() => ({
    headers: {
      "content-type": "application/json",
      "x-request-id": "req_platform_access",
    },
    body: '{"data":[]}',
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

describe("Client team access and operations", () => {
  it("exports the complete resource and response contracts", () => {
    expectTypeOf<Client["members"]>().toEqualTypeOf<MembersResource>();
    expectTypeOf<Client["auditLogs"]>().toEqualTypeOf<AuditLogsResource>();
    expectTypeOf<
      Client["connectionBans"]
    >().toEqualTypeOf<ConnectionBansResource>();
    expectTypeOf<
      Client["securityIncidents"]
    >().toEqualTypeOf<SecurityIncidentsResource>();
    expectTypeOf<Client>().toHaveProperty("operations");

    expectTypeOf<TeamMember>().toHaveProperty("joinedAt");
    expectTypeOf<AuditLog>().toHaveProperty("metadata");
    expectTypeOf<ConnectionBan>().toHaveProperty("banExpiresAt");
    expectTypeOf<SecurityIncident>().toHaveProperty("acknowledgedAt");
    expectTypeOf<ManagementOperation>().toHaveProperty("capabilities");
  });

  it("does not expose key and token management that needs a Console session", () => {
    const client = new Client({
      credential: { type: "teamApiKey", value: TEAM_API_KEY },
    });
    expect(client).not.toHaveProperty("apiKeys");
    expect(client).not.toHaveProperty("projectTokens");
  });

  it("lists members but excludes dashboard-only invitations and mutations", async () => {
    const { client, requests } = await platformAccessServer();
    const listed = await client.members.list();

    expectTypeOf(listed).toEqualTypeOf<
      ApiResponse<DataEnvelope<readonly TeamMember[]>>
    >();
    expect(client.members).not.toHaveProperty("invite");
    expect(client.members).not.toHaveProperty("updateRole");
    expect(client.members).not.toHaveProperty("delete");
    expect(requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /platform/members",
    ]);
  });

  it("maps live audit filters without claiming cursor pagination", async () => {
    const { client, requests } = await platformAccessServer();
    const listed = await client.auditLogs.list(
      { action: "connection.stop", resource: "connection/a", limit: 250 },
      { apiVersion: "next" },
    );

    expectTypeOf(listed).toEqualTypeOf<
      ApiResponse<DataEnvelope<readonly AuditLog[]>>
    >();
    expect(requests[0]).toMatchObject({
      method: "GET",
      path: "/platform/audit?action=connection.stop&resource=connection%2Fa&limit=250",
    });
    expect(requests[0]?.headers["polymorfa-version"]).toBe("next");
  });

  it("lists all and active-only connection bans", async () => {
    const { client, requests } = await platformAccessServer();
    const all = await client.connectionBans.list();
    const active = await client.connectionBans.listActive();

    expectTypeOf(all).toEqualTypeOf<
      ApiResponse<DataEnvelope<readonly ConnectionBan[]>>
    >();
    expectTypeOf(active).toEqualTypeOf<
      ApiResponse<DataEnvelope<readonly ConnectionBan[]>>
    >();
    expect(requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /platform/bans",
      "GET /platform/bans/active",
    ]);
  });

  it("lists and acknowledges team security incidents", async () => {
    const { client, requests } = await platformAccessServer();
    const listed = await client.securityIncidents.list();
    const acknowledged = await client.securityIncidents.acknowledge(
      "incident/a",
      { idempotencyKey: "ack-incident-a" },
    );

    expectTypeOf(listed).toEqualTypeOf<
      ApiResponse<DataEnvelope<readonly SecurityIncident[]>>
    >();
    expectTypeOf(acknowledged.data.data).toEqualTypeOf<{
      readonly acknowledged: true;
    }>();
    expect(
      requests.map(({ method, path, body }) => ({ method, path, body })),
    ).toEqual([
      { method: "GET", path: "/platform/incidents", body: "" },
      {
        method: "POST",
        path: "/platform/incidents/incident%2Fa/acknowledge",
        body: "",
      },
    ]);
    expect(requests[1]?.headers["idempotency-key"]).toBe("ack-incident-a");
  });
});
