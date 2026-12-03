import { describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  Client,
  PolymorfaConfigurationError,
  PolymorfaConflictError,
  PolymorfaNotFoundError,
  type SipEndpoint,
  type SipEndpointHosted,
  type SipEndpointNotHosted,
  type SipEndpointRegion,
  type SipEndpointRtp,
  type SipEndpointTransport,
  type SipRegionalEndpoints,
  type SipTrunk,
} from "../src/index.js";
import { TEAM_API_KEY, PROJECT_TOKEN } from "./support/credentials.js";

const TRUNK_ID = "6f1c2f0e-1d5b-4d8e-9a55-0d4b8a6c1f10";

function trunk(projectId = "project-a"): SipTrunk {
  return {
    id: TRUNK_ID,
    projectId,
    name: "Head office PBX",
    enabled: true,
    direction: "both",
    outbound: {
      targetUri: "sip:pbx.example.com",
      transport: "udp",
      authUsername: null,
      hasPassword: false,
      fromUser: null,
    },
    inbound: {
      username: "pmfa_abc",
      realm: "sip.example.test",
      connection: "support",
      allowedAddresses: ["203.0.113.10/32"],
      allowedDestinations: [],
    },
    codecs: ["PCMU"],
    maxConcurrentCalls: 30,
    revision: 1,
    createdAt: "2026-09-17T10:00:00.000Z",
    updatedAt: "2026-09-17T10:00:00.000Z",
  };
}

function request(fetch: ReturnType<typeof vi.fn>, index: number) {
  const [url, init] = fetch.mock.calls[index] as [string | URL, RequestInit];
  return {
    method: init.method,
    url: new URL(String(url)),
    body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
  };
}

function teamClient(fetch: typeof globalThis.fetch) {
  return new Client({
    credential: { type: "teamApiKey", value: TEAM_API_KEY },
    fetch,
    maxNetworkRetries: 0,
  });
}

describe("SIP trunks", () => {
  it("names the project for team clients and unwraps responses", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ success: true, data: [trunk()] }),
    );
    const client = teamClient(fetch);
    const listed = await client.sipTrunks.list("project-a");
    expect(listed.data).toEqual([trunk()]);
    const first = request(fetch, 0);
    expect(first.method).toBe("GET");
    expect(first.url.pathname).toBe("/platform/sip-trunks");
    expect(first.url.searchParams.get("projectId")).toBe("project-a");

    fetch.mockImplementationOnce(async () =>
      Response.json(
        {
          success: true,
          data: {
            trunk: trunk(),
            inboundCredentials: {
              username: "pmfa_abc",
              password: "secret",
              realm: "sip.example.test",
            },
          },
        },
        { status: 201 },
      ),
    );
    const created = await client.sipTrunks.create("project-a", {
      name: "Head office PBX",
      direction: "inbound",
      inbound: { allowedAddresses: ["203.0.113.10"] },
    });
    expect(created.data.inboundCredentials?.password).toBe("secret");
    expect(request(fetch, 1).body).toEqual({
      projectId: "project-a",
      name: "Head office PBX",
      direction: "inbound",
      inbound: { allowedAddresses: ["203.0.113.10"] },
    });
  });

  it("requires a project for team clients", async () => {
    const client = teamClient(vi.fn());
    // @ts-expect-error team clients must name the project
    expect(() => client.sipTrunks.list()).toThrow(PolymorfaConfigurationError);
  });

  it("uses the project of a project token without extra reads", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ success: true, data: trunk() }),
    );
    const client = new Client({
      credential: { type: "projectToken", value: PROJECT_TOKEN },
      projectId: "project-a",
      fetch,
      maxNetworkRetries: 0,
    });
    await client.sipTrunks.update(TRUNK_ID, {
      enabled: false,
      expectedRevision: 1,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    const sent = request(fetch, 0);
    expect(sent.method).toBe("PATCH");
    expect(sent.url.pathname).toBe(`/platform/sip-trunks/${TRUNK_ID}`);
    expect(sent.body).toEqual({ enabled: false, expectedRevision: 1 });

    await client.sipTrunks.list();
    expect(request(fetch, 1).url.searchParams.get("projectId")).toBe(
      "project-a",
    );
  });

  it("confines team-key project clients to their project's trunks", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ success: true, data: trunk("project-b") }),
    );
    const scoped = teamClient(fetch).project("project-a");
    await expect(scoped.sipTrunks.delete(TRUNK_ID)).rejects.toBeInstanceOf(
      PolymorfaNotFoundError,
    );
    await expect(scoped.sipTrunks.retrieve(TRUNK_ID)).rejects.toBeInstanceOf(
      PolymorfaNotFoundError,
    );
    expect(
      fetch.mock.calls.every(
        (_, index) => request(fetch, index).method === "GET",
      ),
    ).toBe(true);

    fetch.mockImplementation(async (input, init) =>
      init?.method === "POST"
        ? Response.json({
            success: true,
            data: { username: "pmfa_abc", password: "new", realm: "r" },
          })
        : Response.json({ success: true, data: trunk("project-a") }),
    );
    const rotated = await scoped.sipTrunks.rotateCredentials(TRUNK_ID);
    expect(rotated.data.password).toBe("new");
    const last = request(fetch, fetch.mock.calls.length - 1);
    expect(last.method).toBe("POST");
    expect(last.url.pathname).toBe(
      `/platform/sip-trunks/${TRUNK_ID}/credentials`,
    );
  });

  it("checks the trunk with the caller's options but not its idempotency key", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) =>
      init?.method === "DELETE"
        ? Response.json({
            success: true,
            data: { id: TRUNK_ID, deleted: true },
          })
        : Response.json({ success: true, data: trunk("project-a") }),
    );
    const scoped = teamClient(fetch).project("project-a");
    await scoped.sipTrunks.delete(TRUNK_ID, {
      apiVersion: "2026-09-01",
      headers: { "x-trace": "abc" },
      idempotencyKey: "delete-1",
    });
    const [read, change] = fetch.mock.calls.map(
      ([, init]) => new Headers(init?.headers),
    );
    expect(read?.get("x-trace")).toBe("abc");
    expect(read?.get("idempotency-key")).toBeNull();
    expect(change?.get("idempotency-key")).toBe("delete-1");
    expect(read?.get("polymorfa-version")).toBe("2026-09-01");
  });

  it("matches the project regardless of letter case", async () => {
    const projectId = "018F0000-0000-7000-8000-00000000000A";
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ success: true, data: trunk(projectId.toLowerCase()) }),
    );
    const scoped = teamClient(fetch).project(projectId);
    await expect(scoped.sipTrunks.retrieve(TRUNK_ID)).resolves.toBeDefined();
  });

  it("surfaces conflicts with their stable code", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json(
        {
          success: false,
          error: {
            code: "sip_trunk_in_use",
            message: "A connection routes calls to this trunk.",
          },
        },
        { status: 409 },
      ),
    );
    const error = await teamClient(fetch)
      .sipTrunks.delete(TRUNK_ID)
      .catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(PolymorfaConflictError);
    expect((error as PolymorfaConflictError).code).toBe("sip_trunk_in_use");
  });
});

describe("SIP address", () => {
  const hosted: SipEndpointHosted = {
    status: "hosted",
    host: "sip.example.test",
    transports: [
      { transport: "udp", port: 5060, srtp: "not_supported" },
      { transport: "tcp", port: 5060, srtp: "not_supported" },
      { transport: "tls", port: 5061, srtp: "required" },
    ],
    rtp: { protocol: "udp", portMin: 20000, portMax: 20999 },
  };

  const notHosted: SipEndpointNotHosted = {
    status: "sip_not_hosted",
    host: null,
    transports: [],
    rtp: null,
  };

  it("splits the address by status", () => {
    expectTypeOf<SipEndpoint>().toEqualTypeOf<
      SipEndpointHosted | SipEndpointNotHosted
    >();
    expectTypeOf<
      Extract<SipEndpoint, { status: "hosted" }>
    >().toEqualTypeOf<SipEndpointHosted>();
    expectTypeOf<
      Extract<SipEndpoint, { status: "sip_not_hosted" }>
    >().toEqualTypeOf<SipEndpointNotHosted>();
    expectTypeOf<SipEndpointHosted["host"]>().toEqualTypeOf<string>();
    expectTypeOf<SipEndpointHosted["rtp"]>().toEqualTypeOf<SipEndpointRtp>();
    expectTypeOf<SipEndpointHosted["transports"]>().toEqualTypeOf<
      readonly SipEndpointTransport[]
    >();
    expectTypeOf<SipEndpointNotHosted["host"]>().toEqualTypeOf<null>();
    expectTypeOf<SipEndpointNotHosted["rtp"]>().toEqualTypeOf<null>();
    expectTypeOf<SipEndpointNotHosted["transports"]>().toEqualTypeOf<
      readonly []
    >();

    // @ts-expect-error the union has no host until `status` is narrowed
    const unnarrowed: string = (hosted as SipEndpoint).host;
    expect(unnarrowed).toBe("sip.example.test");
  });

  it("keys one address per Connection region", () => {
    expectTypeOf<SipRegionalEndpoints>().toEqualTypeOf<{
      readonly eu: SipEndpoint;
      readonly br: SipEndpoint;
    }>();
    expectTypeOf<SipEndpointRegion>().toEqualTypeOf<
      keyof SipRegionalEndpoints
    >();
    expectTypeOf<
      SipRegionalEndpoints[SipEndpointRegion]
    >().toEqualTypeOf<SipEndpoint>();
    // @ts-expect-error both regions are required
    const missing: SipRegionalEndpoints = { eu: hosted };
    expect(missing.eu).toBe(hosted);
  });

  it("reads EU hosted and Brazil not hosted without a project", async () => {
    const regions: SipRegionalEndpoints = { eu: hosted, br: notHosted };
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ success: true, data: regions }),
    );
    const response = await teamClient(fetch).sipTrunks.endpoint();
    expect(response.data).toEqual(regions);
    expect(fetch).toHaveBeenCalledTimes(1);
    const sent = request(fetch, 0);
    expect(sent.method).toBe("GET");
    expect(sent.url.pathname).toBe("/platform/sip/endpoint");
    expect([...sent.url.searchParams.keys()]).toEqual([]);
    expect(sent.body).toBeUndefined();
    expectTypeOf(response.data).toEqualTypeOf<SipRegionalEndpoints>();

    const eu = response.data.eu;
    if (eu.status !== "hosted") throw new Error("expected an EU address");
    // Narrowing alone, with no cast, gives a host and an RTP range.
    expectTypeOf(eu).toEqualTypeOf<SipEndpointHosted>();
    expectTypeOf(eu.host).toEqualTypeOf<string>();
    expectTypeOf(eu.rtp).toEqualTypeOf<SipEndpointRtp>();
    expect(eu.host.endsWith("example.test")).toBe(true);
    expect(eu.rtp.portMax - eu.rtp.portMin).toBe(999);
    expect(eu.transports.map(({ port }) => port)).toEqual([5060, 5060, 5061]);

    const br = response.data.br;
    if (br.status !== "sip_not_hosted") throw new Error("expected none");
    expectTypeOf(br).toEqualTypeOf<SipEndpointNotHosted>();
    expectTypeOf(br.host).toEqualTypeOf<null>();
    expect(br.host).toBeNull();
    expect(br.rtp).toBeNull();
    expect(br.transports).toEqual([]);
  });

  it("reads both regions hosted on project clients", async () => {
    const brazil: SipEndpointHosted = {
      ...hosted,
      host: "sip-br.example.test",
      transports: [{ transport: "tls", port: 5061, srtp: "required" }],
      rtp: { protocol: "udp", portMin: 30000, portMax: 30999 },
    };
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ success: true, data: { eu: hosted, br: brazil } }),
    );
    const client = new Client({
      credential: { type: "projectToken", value: PROJECT_TOKEN },
      projectId: "project-a",
      fetch,
      maxNetworkRetries: 0,
    });
    const response = await client.sipTrunks.endpoint();
    expect(response.data).toEqual({ eu: hosted, br: brazil });
    const sent = request(fetch, 0);
    expect(sent.method).toBe("GET");
    expect(sent.url.pathname).toBe("/platform/sip/endpoint");
    expect([...sent.url.searchParams.keys()]).toEqual([]);

    const pick = (region: SipEndpointRegion) => response.data[region];
    const hosts = (["eu", "br"] as const).map((region) => {
      const address = pick(region);
      return address.status === "hosted" ? address.host : null;
    });
    expect(hosts).toEqual(["sip.example.test", "sip-br.example.test"]);
  });

  it("is the same call on a project view of a team client", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ success: true, data: { eu: notHosted, br: hosted } }),
    );
    const project = teamClient(fetch).project("project-a");
    const response = await project.sipTrunks.endpoint();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(request(fetch, 0).url.pathname).toBe("/platform/sip/endpoint");
    expect(response.data.eu.status).toBe("sip_not_hosted");
    expect(response.data.br.status).toBe("hosted");
  });
});
