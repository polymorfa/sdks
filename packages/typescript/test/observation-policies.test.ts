import { TEAM_API_KEY } from "./support/credentials.js";
import { afterEach, describe, expect, expectTypeOf, it } from "vitest";

import {
  MessagingClient,
  ObservationPoliciesResource,
  type ApiResponse,
  type ProjectObservationPolicy,
  type ConnectionObservationPolicy,
  type UpdateProjectObservationPolicyRequest,
  type UpdateConnectionObservationPolicyRequest,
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

const projectPolicy: ProjectObservationPolicy = {
  projectId: "00000000-0000-4000-8000-000000000001",
  presenceMode: "events",
  typingMode: "cache",
  labelMode: "project",
  quickReplyMode: "off",
};

const connectionPolicy: ConnectionObservationPolicy = {
  connectionName: "support",
  projectId: projectPolicy.projectId,
  project: {
    presenceMode: "events",
    typingMode: "cache",
    labelMode: "project",
    quickReplyMode: "off",
  },
  override: {
    presenceMode: "inherit",
    typingMode: "off",
    labelMode: "cache",
    quickReplyMode: "off",
  },
  effective: {
    presenceMode: "events",
    typingMode: "off",
    labelMode: "cache",
    quickReplyMode: "off",
  },
};

async function policiesServer(): Promise<{
  client: MessagingClient;
  requests: RecordedRequest[];
}> {
  const server = await startTestServer((request) => ({
    status: 200,
    headers: {
      "content-type": "application/json",
      "x-request-id": "req_policy",
    },
    body: JSON.stringify({
      success: true,
      data: request.path.includes("/projects/")
        ? projectPolicy
        : connectionPolicy,
    }),
  }));
  servers.push(server);
  return {
    requests: server.requests,
    client: new MessagingClient({
      credential: {
        type: "apiKey",
        value: TEAM_API_KEY,
      },
      baseUrl: server.url,
      maxNetworkRetries: 0,
    }),
  };
}

describe("MessagingClient observation policies", () => {
  it("exports exact project, connection, and update shapes", () => {
    expectTypeOf<ProjectObservationPolicy>().toEqualTypeOf<{
      readonly projectId: string;
      readonly presenceMode: "off" | "events" | "cache";
      readonly typingMode: "off" | "events" | "cache";
      readonly labelMode: "off" | "events" | "cache" | "project";
      readonly quickReplyMode: "off" | "events" | "cache";
    }>();
    expectTypeOf<ConnectionObservationPolicy["override"]>().toEqualTypeOf<{
      readonly presenceMode: "inherit" | "off" | "events" | "cache";
      readonly typingMode: "inherit" | "off" | "events" | "cache";
      readonly labelMode: "inherit" | "off" | "events" | "cache" | "project";
      readonly quickReplyMode: "inherit" | "off" | "events" | "cache";
    }>();
    expectTypeOf<UpdateProjectObservationPolicyRequest>().toEqualTypeOf<{
      readonly presenceMode: "off" | "events" | "cache";
      readonly typingMode: "off" | "events" | "cache";
      readonly labelMode?: "off" | "events" | "cache" | "project";
    }>();
    expectTypeOf<UpdateConnectionObservationPolicyRequest>().toEqualTypeOf<{
      readonly presenceMode: "inherit" | "off" | "events" | "cache";
      readonly typingMode: "inherit" | "off" | "events" | "cache";
      readonly labelMode?: "inherit" | "off" | "events" | "cache" | "project";
    }>();
    expectTypeOf<
      MessagingClient["observationPolicies"]
    >().toEqualTypeOf<ObservationPoliciesResource>();
  });

  it("maps project and connection reads with encoded identifiers and metadata", async () => {
    const { client, requests } = await policiesServer();

    const project = await client.observationPolicies.retrieveForProject(
      "00000000-0000-4000-8000-000000000001",
      { apiVersion: "next" },
    );
    const connection =
      await client.observationPolicies.retrieveForConnection("support/eu");

    expectTypeOf(project).toEqualTypeOf<
      ApiResponse<{
        readonly success: true;
        readonly data: ProjectObservationPolicy;
      }>
    >();
    expect(project.metadata.requestId).toBe("req_policy");
    expect(connection.data.data.connectionName).toBe("support");
    expect(requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /messaging/projects/00000000-0000-4000-8000-000000000001/observation-policy",
      "GET /messaging/support%2Feu/observation-policy",
    ]);
    expect(requests[0]?.headers["polymorfa-version"]).toBe("next");
  });

  it("replaces policy writes with unified configuration", async () => {
    const { client, requests } = await policiesServer();
    expect(client.observationPolicies).not.toHaveProperty(
      "updateForConnection",
    );
    expect(client.observationPolicies).not.toHaveProperty("updateForProject");
    await client.connections.update("support", {
      revision: 2,
      configuration: { set: { observation: { presenceMode: "events" } } },
    });
    expect(JSON.parse(requests[0]!.body)).toEqual({
      revision: 2,
      configuration: { set: { observation: { presenceMode: "events" } } },
    });
  });
});
