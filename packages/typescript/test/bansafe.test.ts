import { afterEach, describe, expect, expectTypeOf, it } from "vitest";

import {
  BanSafeResource,
  Client,
  type ApiResponse,
  type BanSafeCollectionEnvelope,
  type BanSafeHealthActionsEnvelope,
  type BanSafeHealthBand,
  type BanSafeHealthEnvelope,
  type BanSafeHealthHistory,
  type BanSafeHealthPoint,
  type BanSafeSignalDefinition,
  type BanSafeTelemetryDetail,
  type BanSafeTelemetryHistoryEnvelope,
  type DataEnvelope,
  type ProjectHealthPolicy,
  type ConnectionSafeMode,
  type SuccessEnvelope,
  MessagingBanSafeResource,
  MessagingClient,
  PolymorfaConfigurationError,
} from "../src/index.js";
import { TEAM_API_KEY, PROJECT_TOKEN } from "./support/credentials.js";
import {
  startTestServer,
  type RecordedRequest,
  type TestServer,
} from "./support/http-server.js";

const servers: TestServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function testClient(): Promise<{
  client: Client;
  requests: RecordedRequest[];
}> {
  const server = await startTestServer(() => ({
    headers: { "content-type": "application/json" },
    body: '{"data":[],"page":{"nextCursor":null,"hasMore":false}}',
  }));
  servers.push(server);
  return {
    client: new Client({
      credential: {
        type: "teamApiKey",
        value: TEAM_API_KEY,
      },
      baseUrl: server.url,
      maxNetworkRetries: 0,
    }),
    requests: server.requests,
  };
}

describe("Client BanSafe resources", () => {
  it("exposes typed Health and telemetry reads without dashboard-only mutations", async () => {
    const { client, requests } = await testClient();
    expectTypeOf(client.banSafe).toEqualTypeOf<BanSafeResource>();
    expect(client.banSafe).not.toHaveProperty("acknowledgeFinding");
    expect(client.banSafe).not.toHaveProperty("appealEnforcement");

    const health = await client.banSafe.listHealth({
      projectId: "project/a",
      cursor: "cursor/a",
      limit: 25,
    });
    const detail = await client.banSafe.getHealth("connection/a");
    const history = await client.banSafe.listHealthHistory("connection/a", {
      since: "2026-09-07T00:00:00.000Z",
      limit: 12,
    });
    const signals = await client.banSafe.listSignals();
    const telemetry = await client.banSafe.getTelemetry("connection/a");
    const telemetryHistory = await client.banSafe.listTelemetryHistory(
      "connection/a",
      {
        since: "2026-09-07T00:00:00.000Z",
        until: "2026-09-08T00:00:00.000Z",
        cursor: "cursor/b",
        limit: 10,
      },
    );
    const collection = await client.banSafe.listCollection({
      projectId: "project/a",
      cursor: "cursor/c",
      limit: 25,
    });
    const actions = await client.banSafe.listHealthActions({
      projectId: "project/a",
      connection: "connection/a",
      status: "succeeded",
      cursor: "cursor/d",
      limit: 25,
    });

    expectTypeOf(health).toEqualTypeOf<ApiResponse<BanSafeHealthEnvelope>>();
    expectTypeOf(detail.data.data).toHaveProperty("healthEstimatorVersion");
    expectTypeOf(detail.data.data).not.toHaveProperty("healthModelVersion");
    expectTypeOf(detail.data.data).not.toHaveProperty("healthProbabilities");
    expectTypeOf(detail.data.data).not.toHaveProperty("mostLikelyHealthState");
    expectTypeOf<BanSafeHealthPoint["healthSource"]>().toEqualTypeOf<
      "rules_v1" | "unavailable"
    >();
    expectTypeOf<BanSafeHealthPoint["healthReliability"]>().toEqualTypeOf<
      "rules_based" | "unavailable"
    >();
    expectTypeOf<BanSafeHealthPoint["healthUnavailableReason"]>().toEqualTypeOf<
      "insufficient_fresh_features" | null
    >();
    expectTypeOf<
      BanSafeHealthActionsEnvelope["data"][number]
    >().not.toHaveProperty("modelVersion");
    expectTypeOf<
      BanSafeHealthActionsEnvelope["data"][number]["healthSource"]
    >().toEqualTypeOf<"rules_v1">();
    expectTypeOf(history).toEqualTypeOf<
      ApiResponse<DataEnvelope<BanSafeHealthHistory>>
    >();
    expectTypeOf<
      BanSafeHealthPoint["band"]
    >().toEqualTypeOf<BanSafeHealthBand | null>();
    expectTypeOf(signals).toEqualTypeOf<
      ApiResponse<DataEnvelope<readonly BanSafeSignalDefinition[]>>
    >();
    expectTypeOf(telemetry).toEqualTypeOf<
      ApiResponse<DataEnvelope<BanSafeTelemetryDetail>>
    >();
    expectTypeOf(telemetryHistory).toEqualTypeOf<
      ApiResponse<BanSafeTelemetryHistoryEnvelope>
    >();
    expectTypeOf(collection).toEqualTypeOf<
      ApiResponse<BanSafeCollectionEnvelope>
    >();
    expectTypeOf(actions).toEqualTypeOf<
      ApiResponse<BanSafeHealthActionsEnvelope>
    >();
    expect(requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /platform/bansafe/health?projectId=project%2Fa&cursor=cursor%2Fa&limit=25",
      "GET /platform/bansafe/health/connection%2Fa",
      "GET /platform/bansafe/health/connection%2Fa/history?since=2026-09-07T00%3A00%3A00.000Z&limit=12",
      "GET /platform/bansafe/signals",
      "GET /platform/bansafe/telemetry/connection%2Fa",
      "GET /platform/bansafe/telemetry/connection%2Fa/history?since=2026-09-07T00%3A00%3A00.000Z&until=2026-09-08T00%3A00%3A00.000Z&cursor=cursor%2Fb&limit=10",
      "GET /platform/bansafe/collection?projectId=project%2Fa&cursor=cursor%2Fc&limit=25",
      "GET /platform/bansafe/health-actions?projectId=project%2Fa&connection=connection%2Fa&status=succeeded&cursor=cursor%2Fd&limit=25",
    ]);
  });

  it("maps API-key-authorized findings, enforcement, incidents, and claims", async () => {
    const { client, requests } = await testClient();
    await client.banSafe.listFindings({
      projectId: "project/a",
      connection: "connection/a",
      status: "open",
      severity: "critical",
      limit: 5,
    });
    await client.banSafe.listEnforcement({
      projectId: "project/a",
      rung: "throttle",
    });
    await client.banSafe.listIncidents({
      projectId: "project/a",
      connection: "connection/a",
    });
    await client.banSafe.createIncident(
      {
        connection: "connection/a",
        occurredAt: "2026-09-08T00:00:00.000Z",
        note: "WhatsApp restricted sending",
      },
      { idempotencyKey: "incident/a" },
    );
    await client.banSafe.retractIncident("incident/a");
    await client.banSafe.listClaims({
      projectId: "project/a",
      connection: "connection/a",
      status: "under_review",
    });
    await client.banSafe.getClaim("claim/a");

    expect(requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /platform/bansafe/findings?projectId=project%2Fa&connection=connection%2Fa&status=open&severity=critical&limit=5",
      "GET /platform/bansafe/enforcement?projectId=project%2Fa&rung=throttle",
      "GET /platform/bansafe/incidents?projectId=project%2Fa&connection=connection%2Fa",
      "POST /platform/bansafe/incidents",
      "POST /platform/bansafe/incidents/incident%2Fa/retract",
      "GET /platform/bansafe/claims?projectId=project%2Fa&connection=connection%2Fa&status=under_review",
      "GET /platform/bansafe/claims/claim%2Fa",
    ]);
    expect(requests[3]?.headers["idempotency-key"]).toBe("incident/a");
    expect(JSON.parse(requests[3]!.body)).toEqual({
      connection: "connection/a",
      occurredAt: "2026-09-08T00:00:00.000Z",
      note: "WhatsApp restricted sending",
    });
  });

  it("maps project and connection safety settings to their typed owners", async () => {
    const { client, requests } = await testClient();
    await client.projects.getSafeMode("project/a");
    await client.projects.updateSafeMode("project/a", { pacing: "jittered" });
    await client.projects.getWarmupPlan("project/a");
    await client.projects.updateWarmupPlan("project/a", {
      enabled: true,
      warmupDays: 30,
      dailyStart: 20,
    });
    await client.projects.getInsuranceEvidence("project/a");
    await client.projects.updateInsuranceEvidence("project/a", {
      enabled: true,
    });
    const policy = await client.projects.getHealthPolicy("project/a");
    await client.projects.updateHealthPolicy("project/a", {
      version: 4,
      enabled: true,
      threshold: 50,
      connectionAction: "slow_down",
      slowDownMps: 0.5,
      emailNotification: true,
      webhookNotification: true,
    });
    await client.connections.getSafeMode("connection/a");
    await client.connections.updateSafeMode("connection/a", {
      typing: "inherit",
    });

    expectTypeOf(policy).toEqualTypeOf<
      ApiResponse<DataEnvelope<ProjectHealthPolicy>>
    >();
    expect(requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /platform/projects/project%2Fa/safe-mode",
      "PUT /platform/projects/project%2Fa/safe-mode",
      "GET /platform/projects/project%2Fa/warmup-plan",
      "PUT /platform/projects/project%2Fa/warmup-plan",
      "GET /platform/projects/project%2Fa/insurance-evidence",
      "PUT /platform/projects/project%2Fa/insurance-evidence",
      "GET /platform/projects/project%2Fa/health-policy",
      "PUT /platform/projects/project%2Fa/health-policy",
      "GET /platform/connections/connection%2Fa/safe-mode",
      "PUT /platform/connections/connection%2Fa/safe-mode",
    ]);
  });
});

describe("MessagingClient BanSafe settings", () => {
  async function messagingClient(
    type: "apiKey" | "projectToken" | "clientToken",
    value: string,
  ): Promise<{ client: MessagingClient; requests: RecordedRequest[] }> {
    const server = await startTestServer(() => ({
      headers: { "content-type": "application/json" },
      body: '{"success":true,"data":{}}',
    }));
    servers.push(server);
    return {
      client: new MessagingClient({
        credential: { type, value } as never,
        baseUrl: server.url,
        maxNetworkRetries: 0,
      }),
      requests: server.requests,
    };
  }

  it("maps project settings and number Safe Mode to Messaging routes", async () => {
    const { client, requests } = await messagingClient("apiKey", TEAM_API_KEY);
    expectTypeOf(client.banSafe).toEqualTypeOf<MessagingBanSafeResource>();
    await client.banSafe.getProjectSafeMode("project/a");
    await client.banSafe.updateProjectSafeMode("project/a", {
      presence: "dark",
      onlineStart: 8,
      onlineEnd: 18,
    });
    await client.banSafe.getProjectWarmupPlan("project/a");
    await client.banSafe.updateProjectWarmupPlan("project/a", {
      warmupDays: 14,
    });
    await client.banSafe.getProjectInsuranceEvidence("project/a");
    await client.banSafe.updateProjectInsuranceEvidence("project/a", {
      enabled: false,
    });
    await client.banSafe.getProjectHealthPolicy("project/a");
    await client.banSafe.updateProjectHealthPolicy("project/a", {
      version: 2,
      enabled: true,
      threshold: 40,
      connectionAction: "stop",
      slowDownMps: null,
      emailNotification: false,
      webhookNotification: true,
    });
    const connection = await client.banSafe.getConnectionSafeMode("support/eu");
    await client.banSafe.updateConnectionSafeMode("support/eu", {
      reads: "off",
    });

    expectTypeOf(connection).toEqualTypeOf<
      ApiResponse<SuccessEnvelope<ConnectionSafeMode>>
    >();
    expect(requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /messaging/projects/project%2Fa/safe-mode",
      "PUT /messaging/projects/project%2Fa/safe-mode",
      "GET /messaging/projects/project%2Fa/warmup-plan",
      "PUT /messaging/projects/project%2Fa/warmup-plan",
      "GET /messaging/projects/project%2Fa/insurance-evidence",
      "PUT /messaging/projects/project%2Fa/insurance-evidence",
      "GET /messaging/projects/project%2Fa/health-policy",
      "PUT /messaging/projects/project%2Fa/health-policy",
      "GET /messaging/support%2Feu/safe-mode",
      "PUT /messaging/support%2Feu/safe-mode",
    ]);
    expect(JSON.parse(requests[1]!.body)).toEqual({
      presence: "dark",
      onlineStart: 8,
      onlineEnd: 18,
    });
    expect(JSON.parse(requests[9]!.body)).toEqual({ reads: "off" });
    expect(requests[0]?.headers.authorization).toBe(`Bearer ${TEAM_API_KEY}`);
  });

  it("rejects browser client tokens before transport", async () => {
    const { client, requests } = await messagingClient(
      "clientToken",
      "pmfa_ct_YmFuc2FmZQ",
    );
    expect(() => client.banSafe.getProjectSafeMode("project_a")).toThrow(
      PolymorfaConfigurationError,
    );
    expect(() =>
      client.banSafe.updateConnectionSafeMode("support", { pacing: "off" }),
    ).toThrow(PolymorfaConfigurationError);
    expect(requests).toEqual([]);

    const project = await messagingClient("projectToken", PROJECT_TOKEN);
    await project.client.banSafe.getProjectWarmupPlan("project_a");
    expect(project.requests.map(({ path }) => path)).toEqual([
      "/messaging/projects/project_a/warmup-plan",
    ]);
  });
});
