import { afterEach, describe, expect, it, vi } from "vitest";

import {
  PolymorfaAuthenticationError,
  PolymorfaCancelledError,
  PolymorfaConfigurationError,
  PolymorfaConflictError,
  PolymorfaConnectionError,
  PolymorfaRateLimitError,
  PolymorfaServerError,
  PolymorfaTimeoutError,
  PolymorfaValidationError,
} from "../src/errors.js";
import { HttpTransport } from "../src/transport/http.js";
import { startTestServer, type TestServer } from "./support/http-server.js";

const servers: TestServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function serverFor(
  respond: Parameters<typeof startTestServer>[0],
): Promise<TestServer> {
  const server = await startTestServer(respond);
  servers.push(server);
  return server;
}

function makeTransport(
  baseUrl: string,
  options: Partial<ConstructorParameters<typeof HttpTransport>[0]> = {},
): HttpTransport {
  return new HttpTransport({
    baseUrl,
    authorization: "Bearer pmfa_example",
    timeoutMs: 500,
    maxNetworkRetries: 0,
    sleep: async () => undefined,
    random: () => 0,
    ...options,
  });
}

describe("HttpTransport", () => {
  it.each([undefined, "false", "true"])(
    "exposes only the received replay marker %s in safe response metadata",
    async (marker) => {
      const fetch = vi.fn<typeof globalThis.fetch>(async () =>
        Response.json(
          { ok: true },
          {
            headers: {
              ...(marker === undefined
                ? {}
                : { "Idempotent-Replayed": marker }),
              "set-cookie": "connection=private",
              "x-internal-debug": "private",
            },
          },
        ),
      );
      const response = await makeTransport("https://api.example.com", {
        fetch,
      }).request({
        method: "POST",
        path: "/messaging/test",
        idempotencyKey: "same-key",
      });

      expect(response.metadata.headers["idempotent-replayed"]).toBe(marker);
      expect(response.metadata.headers).not.toHaveProperty("set-cookie");
      expect(response.metadata.headers).not.toHaveProperty("x-internal-debug");
      expect(Object.isFrozen(response.metadata.headers)).toBe(true);
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it("exposes a replayed server error without another attempt", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json(
        {
          error: { code: "service_unavailable", message: "Recorded failure." },
        },
        {
          status: 503,
          headers: { "Idempotent-Replayed": "true", "Retry-After": "1" },
        },
      ),
    );
    const sleep = vi.fn(async () => undefined);
    const error = await makeTransport("https://api.example.com", {
      fetch,
      sleep,
      maxNetworkRetries: 2,
    })
      .request({
        method: "POST",
        path: "/messaging/test",
        idempotencyKey: "same-key",
      })
      .catch((caught) => caught);

    expect(error).toBeInstanceOf(PolymorfaServerError);
    expect(error.metadata).toMatchObject({
      status: 503,
      attempts: 1,
      headers: { "idempotent-replayed": "true" },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("rejects cleartext credential transport outside loopback", () => {
    expect(() => makeTransport("http://api.example.com")).toThrow(
      PolymorfaConfigurationError,
    );
  });

  it("disables automatic redirects for credentialed requests", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ ok: true }),
    );
    const transport = makeTransport("https://api.example.com", { fetch });

    await transport.request({ method: "GET", path: "/platform/check" });

    expect(fetch.mock.calls[0]?.[1]?.redirect).toBe("error");
  });

  it("sends protected headers and returns immutable response metadata", async () => {
    const server = await serverFor(() => ({
      headers: {
        "content-type": "application/json",
        "x-request-id": "req_123",
        "polymorfa-version": "2026-08-19",
        "x-ratelimit-remaining": "41",
        "x-ratelimit-reset": "1700000060",
        "set-cookie": "connection=secret",
        "x-internal-debug": "database-host",
      },
      body: '{"ok":true}',
    }));

    const response = await makeTransport(server.url, {
      apiVersion: "2026-08-19",
    }).request<{ ok: true }>({
      method: "GET",
      path: "/platform/check",
      headers: { authorization: "Bearer attacker", "x-client-context": "cli" },
    });

    expect(response.data).toEqual({ ok: true });
    expect(response.metadata).toMatchObject({
      status: 200,
      requestId: "req_123",
      apiVersion: "2026-08-19",
      attempts: 1,
    });
    expect(response.metadata.headers["x-ratelimit-remaining"]).toBe("41");
    expect(response.metadata.headers["x-ratelimit-reset"]).toBe("1700000060");
    expect(response.metadata.headers).not.toHaveProperty("set-cookie");
    expect(response.metadata.headers).not.toHaveProperty("x-internal-debug");
    expect(Object.isFrozen(response.metadata)).toBe(true);
    expect(server.requests[0]?.headers.authorization).toBe(
      "Bearer pmfa_example",
    );
    expect(server.requests[0]?.headers["polymorfa-version"]).toBe("2026-08-19");
    expect(server.requests[0]?.headers["x-client-context"]).toBe("cli");
    expect(server.requests[0]?.headers["user-agent"]).toMatch(
      /^polymorfa-node\//,
    );
  });

  it("pins native JSON, binary and streaming requests to the supported contract", async () => {
    const server = await serverFor(() => ({ body: '{"ok":true}' }));
    const transport = makeTransport(server.url);
    await transport.request({
      method: "GET",
      path: "/messaging/connection/hybrid-link",
    });
    await transport.requestBinary({
      method: "GET",
      path: "/messaging/connection/media/id",
    });
    const stream = await transport.requestStream({
      method: "GET",
      path: "/messaging/connection/media/id",
    });
    await stream.body.cancel();
    await transport.request({ method: "GET", path: "/platform/projects" });
    expect(
      server.requests.map((request) => request.headers["polymorfa-version"]),
    ).toEqual(Array(4).fill("2026-09-22"));
  });

  it("does not inject the native contract version into raw Graph requests", async () => {
    const server = await serverFor(() => ({ body: '{"ok":true}' }));
    const transport = makeTransport(server.url);
    await transport.request({
      method: "POST",
      path: "/graph/whatsapp/v26.0/123/messages",
      body: {},
    });
    const stream = await transport.requestStream({
      method: "GET",
      path: "/graph/whatsapp/v26.0/media",
    });
    await stream.body.cancel();
    expect(
      server.requests.map((request) => request.headers["polymorfa-version"]),
    ).toEqual([undefined, undefined]);
  });

  it("propagates an explicit retired revision rejection without upgrading or resending", async () => {
    const server = await serverFor(() => ({
      status: 400,
      headers: {
        "content-type": "application/json",
        "polymorfa-version": "2026-08-19",
      },
      body: JSON.stringify({
        error: {
          code: "invalid_parameter",
          message: "This API version is no longer supported.",
          param: "Polymorfa-Version",
        },
      }),
    }));
    await expect(
      makeTransport(server.url, {
        apiVersion: "2026-08-19",
        maxNetworkRetries: 2,
      }).request({ method: "GET", path: "/messaging/connection/hybrid-link" }),
    ).rejects.toMatchObject({ code: "invalid_parameter", status: 400 });
    expect(server.requests).toHaveLength(1);
    expect(server.requests[0]?.headers["polymorfa-version"]).toBe("2026-08-19");
  });

  it("preserves a retired explicit raw header and surfaces rejection without resend", async () => {
    const server = await serverFor(() => ({
      status: 400,
      headers: {
        "content-type": "application/json",
        "polymorfa-version": "2026-03-20",
      },
      body: JSON.stringify({
        error: {
          code: "invalid_parameter",
          message:
            "API version 2026-03-20 is no longer supported. Minimum: 2026-09-22",
          param: "Polymorfa-Version",
        },
      }),
    }));
    await expect(
      makeTransport(server.url, { maxNetworkRetries: 2 }).request({
        method: "GET",
        path: "/messaging/connection/hybrid-link",
        headers: { "Polymorfa-Version": "2026-03-20" },
      }),
    ).rejects.toMatchObject({ code: "invalid_parameter", status: 400 });
    expect(server.requests).toHaveLength(1);
    expect(server.requests[0]?.headers["polymorfa-version"]).toBe("2026-03-20");
  });

  it("keeps API version options ahead of raw headers for JSON and streaming calls", async () => {
    const server = await serverFor(() => ({ body: '{"ok":true}' }));
    const transport = makeTransport(server.url, { apiVersion: "2026-09-22" });
    await transport.request({
      method: "GET",
      path: "/messaging/connection/hybrid-link",
      headers: { "Polymorfa-Version": "2026-08-19" },
    });
    const stream = await transport.requestStream({
      method: "GET",
      path: "/messaging/connection/media/id",
      headers: { "Polymorfa-Version": "2026-08-19" },
      apiVersion: "2026-09-23",
    });
    await stream.body.cancel();
    expect(
      server.requests.map((request) => request.headers["polymorfa-version"]),
    ).toEqual(["2026-09-22", "2026-09-23"]);
  });

  it("encodes query arrays, JSON bodies, and per-request API versions", async () => {
    const server = await serverFor(() => ({
      status: 201,
      body: '{"created":true}',
    }));
    await makeTransport(server.url, { apiVersion: "2026-01-01" }).request({
      method: "POST",
      path: "/platform/projects",
      query: {
        include: ["members", "keys"],
        archived: false,
        omitted: undefined,
      },
      body: { name: "Support" },
      apiVersion: "2026-08-19",
      idempotencyKey: "project-support",
    });

    expect(server.requests[0]).toMatchObject({
      method: "POST",
      path: "/platform/projects?include=members&include=keys&archived=false",
      body: '{"name":"Support"}',
    });
    expect(server.requests[0]?.headers["content-type"]).toBe(
      "application/json",
    );
    expect(server.requests[0]?.headers["idempotency-key"]).toBe(
      "project-support",
    );
    expect(server.requests[0]?.headers["polymorfa-version"]).toBe("2026-08-19");
  });

  it("decodes text and empty successful responses", async () => {
    const server = await serverFor((_request, index) =>
      index === 0
        ? { headers: { "content-type": "text/plain" }, body: "ready" }
        : { status: 204 },
    );

    const transport = makeTransport(server.url);
    await expect(
      transport.request<string>({ method: "GET", path: "/text" }),
    ).resolves.toMatchObject({
      data: "ready",
    });
    await expect(
      transport.request<void>({ method: "GET", path: "/empty" }),
    ).resolves.toMatchObject({
      data: undefined,
    });
  });

  it("maps API failures to typed errors with request metadata", async () => {
    const server = await serverFor((request) => {
      if (request.path === "/unauthorized") {
        return {
          status: 401,
          headers: {
            "content-type": "application/json",
            "x-request-id": "req_auth",
          },
          body: '{"error":{"type":"authentication_error","code":"invalid_credential","message":"Supply a valid credential.","param":null},"data":null,"docs":"https://docs.polymorfa.com/api/errors#invalid-credential"}',
        };
      }
      return {
        status: 400,
        headers: {
          "content-type": "application/json",
          "x-request-id": "req_validation",
        },
        body: '{"error":{"type":"invalid_request_error","code":"invalid_parameter","message":"Correct the invalid project field.","param":"projectId"},"data":null,"docs":"https://docs.polymorfa.com/api/errors#invalid-parameter"}',
      };
    });
    const transport = makeTransport(server.url);

    const authError = await transport
      .request({ method: "GET", path: "/unauthorized" })
      .catch((error) => error);
    expect(authError).toBeInstanceOf(PolymorfaAuthenticationError);
    expect(authError).toMatchObject({
      status: 401,
      requestId: "req_auth",
      code: "invalid_credential",
      message: "Supply a valid credential.",
      details: {
        error: {
          type: "authentication_error",
          code: "invalid_credential",
          message: "Supply a valid credential.",
          param: null,
        },
        data: null,
        docs: "https://docs.polymorfa.com/api/errors#invalid-credential",
      },
    });

    const validationError = await transport
      .request({ method: "GET", path: "/invalid" })
      .catch((error) => error);
    expect(validationError).toBeInstanceOf(PolymorfaValidationError);
    expect(validationError).toMatchObject({
      status: 400,
      requestId: "req_validation",
      code: "invalid_parameter",
      message: "Correct the invalid project field.",
    });
  });

  it("distinguishes SDK timeouts from caller cancellation", async () => {
    const server = await serverFor(() => ({
      delayMs: 100,
      body: '{"ok":true}',
    }));

    await expect(
      makeTransport(server.url, { timeoutMs: 10 }).request({
        method: "GET",
        path: "/slow",
      }),
    ).rejects.toBeInstanceOf(PolymorfaTimeoutError);

    const controller = new AbortController();
    const pending = makeTransport(server.url, { timeoutMs: 500 }).request({
      method: "GET",
      path: "/cancel",
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 10);
    await expect(pending).rejects.toBeInstanceOf(PolymorfaCancelledError);
  });

  it("retries a safe request and reports the attempt count", async () => {
    const server = await serverFor((_request, index) =>
      index === 0
        ? { status: 503, body: '{"error":"busy"}' }
        : { body: '{"ok":true}' },
    );

    const response = await makeTransport(server.url, {
      maxNetworkRetries: 2,
    }).request<{ ok: true }>({
      method: "GET",
      path: "/retry",
    });
    expect(response.data.ok).toBe(true);
    expect(response.metadata.attempts).toBe(2);
    expect(server.requests).toHaveLength(2);
  });

  it("does not retry an unsafe request without an idempotency key", async () => {
    const server = await serverFor((_request, index) =>
      index === 0
        ? { status: 503, body: '{"error":"busy"}' }
        : { body: '{"ok":true}' },
    );

    await expect(
      makeTransport(server.url, { maxNetworkRetries: 2 }).request({
        method: "POST",
        path: "/messages",
        body: { text: "hello" },
      }),
    ).rejects.toBeInstanceOf(PolymorfaServerError);
    expect(server.requests).toHaveLength(1);
  });

  it("retries an unsafe request carrying an idempotency key", async () => {
    const server = await serverFor((_request, index) =>
      index === 0
        ? { status: 503, body: '{"error":"busy"}' }
        : { body: '{"ok":true}' },
    );

    const response = await makeTransport(server.url, {
      maxNetworkRetries: 2,
    }).request({
      method: "POST",
      path: "/messages",
      body: { text: "hello" },
      idempotencyKey: "send-42",
    });
    expect(response.metadata.attempts).toBe(2);
    expect(server.requests[1]?.headers["idempotency-key"]).toBe("send-42");
  });

  it("preserves an operation receipt and does not retry after response body failure", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new Error("body disconnected"));
            },
          }),
          {
            status: 202,
            headers: {
              "content-type": "application/json",
              "x-polymorfa-operation-id": "op_accepted",
              "x-request-id": "req_accepted",
            },
          },
        ),
    );
    const transport = makeTransport("https://api.example.com", {
      fetch,
      maxNetworkRetries: 2,
    });

    await expect(
      transport.request({
        method: "POST",
        path: "/messaging/connection/messages",
        body: { text: "hello" },
        idempotencyKey: "send-accepted",
      }),
    ).rejects.toMatchObject({
      code: "connection_error",
      requestId: "req_accepted",
      metadata: { operationId: "op_accepted", status: 202, attempts: 1 },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("honors Retry-After for rate limits", async () => {
    const delays: number[] = [];
    const server = await serverFor((_request, index) =>
      index === 0
        ? { status: 429, headers: { "retry-after": "2" }, body: "rate limited" }
        : { body: '{"ok":true}' },
    );

    await makeTransport(server.url, {
      maxNetworkRetries: 1,
      sleep: async (milliseconds) => {
        delays.push(milliseconds);
      },
    }).request({ method: "GET", path: "/limited" });
    expect(delays).toEqual([2_000]);
  });

  it("surfaces a terminal rate limit when retries are disabled", async () => {
    const server = await serverFor(() => ({
      status: 429,
      headers: { "retry-after": "60", "x-ratelimit-reset": "1700000060" },
      body: '{"error":"slow down"}',
    }));
    const error = await makeTransport(server.url)
      .request({ method: "GET", path: "/limited" })
      .catch((caught) => caught);
    expect(error).toBeInstanceOf(PolymorfaRateLimitError);
    expect(error.metadata.headers["retry-after"]).toBe("60");
    expect(error.metadata.headers["x-ratelimit-reset"]).toBe("1700000060");
  });

  it("rejects absolute raw URLs before credentials can leave the configured host", async () => {
    const transport = makeTransport("http://127.0.0.1:1");
    await expect(
      transport.request({ method: "GET", path: "https://example.com/steal" }),
    ).rejects.toBeInstanceOf(PolymorfaValidationError);
  });

  it("retries 409 only when the response carries Retry-After", async () => {
    const withHeader = await serverFor((_request, index) =>
      index === 0
        ? {
            status: 409,
            headers: { "retry-after": "0" },
            body: '{"error":{"code":"idempotency_in_progress","message":"in progress"}}',
          }
        : { body: '{"ok":true}' },
    );
    const ok = await makeTransport(withHeader.url, {
      maxNetworkRetries: 1,
      sleep: async () => undefined,
    }).request<{ ok: boolean }>({
      method: "POST",
      path: "/messaging/s/messages/send",
      body: { text: "hi" },
      idempotencyKey: "k-409-retry",
    });
    expect(ok.data).toEqual({ ok: true });
    expect(ok.metadata.attempts).toBe(2);
    expect(withHeader.requests).toHaveLength(2);

    const withoutHeader = await serverFor(() => ({
      status: 409,
      body: '{"error":{"code":"idempotency_replay_unavailable","message":"not available"}}',
    }));
    const error = await makeTransport(withoutHeader.url, {
      maxNetworkRetries: 2,
      sleep: async () => undefined,
    })
      .request({
        method: "POST",
        path: "/messaging/s/messages/send",
        body: { text: "hi" },
        idempotencyKey: "k-409-terminal",
      })
      .catch((caught) => caught);
    expect(error).toBeInstanceOf(PolymorfaConflictError);
    expect(error.metadata.attempts).toBe(1);
    expect(withoutHeader.requests).toHaveLength(1);
  });

  it("maps unreachable hosts to a connection error", async () => {
    await expect(
      makeTransport("http://127.0.0.1:1", { timeoutMs: 100 }).request({
        method: "GET",
        path: "/unreachable",
      }),
    ).rejects.toBeInstanceOf(PolymorfaConnectionError);
  });
});
