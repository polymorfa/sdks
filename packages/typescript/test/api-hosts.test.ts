import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  Client,
  MessagingClient,
  PolymorfaConfigurationError,
  PolymorfaError,
  SystemClient,
  type ApiHostOptions,
  type MessagingRegion,
} from "../src/index.js";
import { HttpTransport } from "../src/transport/http.js";
import type { HttpMethod } from "../src/index.js";
import { TEAM_API_KEY } from "./support/credentials.js";

const fixture = JSON.parse(
  readFileSync(
    new URL(
      "../../../contracts/fixtures/regional-routing.v1.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as {
  hosts: { platform: string; messaging: Record<MessagingRegion, string> };
  cases: {
    method: HttpMethod;
    path: string;
    service: "platform" | "messaging";
  }[];
};

function recorder(response = () => new Response("{}", { status: 200 })) {
  const urls: string[] = [];
  const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
    urls.push(String(input));
    return response();
  });
  const transport = (options: ApiHostOptions = {}) =>
    new HttpTransport({
      timeoutMs: 1000,
      maxNetworkRetries: 0,
      authorization: "Bearer test",
      fetch,
      ...options,
    });
  return { urls, fetch, transport };
}

describe("API hosts", () => {
  it.each(["eu", "br"] as const)(
    "sends every documented route to its %s service",
    async (region) => {
      const { urls, transport } = recorder();
      const http = transport({ region });
      for (const { method, path } of fixture.cases)
        await http.request({ method, path });
      expect(urls).toEqual(
        fixture.cases.map(
          ({ path, service }) =>
            `${service === "platform" ? fixture.hosts.platform : fixture.hosts.messaging[region]}${path}`,
        ),
      );
    },
  );

  it("defaults to the EU region", async () => {
    const { urls, transport } = recorder();
    await transport().request({ method: "GET", path: "/messaging/a/groups" });
    expect(urls).toEqual([
      "https://eu.messaging.polymorfa.com/messaging/a/groups",
    ]);
  });

  it("uses one client for both services and keeps the region in project clients", async () => {
    const { urls, fetch } = recorder(
      () => new Response('{"data":[]}', { status: 200 }),
    );
    const client = new Client({
      credential: { type: "teamApiKey", value: TEAM_API_KEY },
      region: "br",
      fetch,
    });
    await client.projects.list();
    await client.connections.list();
    await client.project("p1").raw.request({ method: "GET", path: "/flows" });
    expect(urls).toEqual([
      "https://eu.platform.polymorfa.com/platform/projects",
      "https://br.messaging.polymorfa.com/platform/connections",
      "https://br.messaging.polymorfa.com/platform/projects/p1/flows",
    ]);
  });

  it("prefers the specific override, then baseUrl", async () => {
    const { urls, transport } = recorder();
    const http = transport({
      baseUrl: "http://localhost:8080/",
      messagingBaseUrl: "https://messaging.example",
    });
    await http.request({ method: "GET", path: "/platform/projects" });
    await http.request({ method: "GET", path: "/messaging/a/groups" });
    expect(urls).toEqual([
      "http://localhost:8080/platform/projects",
      "https://messaging.example/messaging/a/groups",
    ]);
  });

  it("classifies the path that is sent, not the path as written", async () => {
    const { urls, transport } = recorder();
    await transport().request({
      method: "GET",
      path: "/messaging/../platform/projects",
    });
    expect(urls).toEqual([
      "https://eu.platform.polymorfa.com/platform/projects",
    ]);
  });

  it("lets a raw request name the service of a newer route", async () => {
    const { urls, fetch } = recorder();
    const client = new MessagingClient({
      credential: { type: "apiKey", value: TEAM_API_KEY },
      fetch,
    });
    await client.raw.request({
      method: "GET",
      path: "/platform/new-route",
      service: "platform",
    });
    expect(urls).toEqual([
      "https://eu.platform.polymorfa.com/platform/new-route",
    ]);
  });

  it("checks liveness on the Platform host", async () => {
    const { urls, fetch } = recorder();
    await new SystemClient({ fetch }).ping();
    expect(urls).toEqual(["https://eu.platform.polymorfa.com/ping"]);
  });

  it("refuses an unknown region and names the invalid option", () => {
    const { transport } = recorder();
    expect(() => transport({ region: "us" as MessagingRegion })).toThrow(
      "region must be one of: eu, br.",
    );
    expect(() => transport({ platformBaseUrl: "http://example.com" })).toThrow(
      PolymorfaConfigurationError,
    );
    expect(() => transport({ messagingBaseUrl: "nope" })).toThrow(
      "messagingBaseUrl must be an absolute HTTP or HTTPS URL.",
    );
  });

  it("surfaces a misdirected request without retrying it elsewhere", async () => {
    const { urls, transport } = recorder(
      () =>
        new Response(
          JSON.stringify({
            error: {
              code: "misdirected_request",
              message:
                "This route belongs to the resource's Messaging service.",
            },
          }),
          { status: 421, headers: { "content-type": "application/json" } },
        ),
    );
    const error = await transport()
      .request({ method: "GET", path: "/platform/projects" })
      .catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(PolymorfaError);
    expect(error).toMatchObject({ status: 421, code: "misdirected_request" });
    expect(urls).toHaveLength(1);
  });
});
