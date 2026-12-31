import { afterEach, describe, expect, it, vi } from "vitest";

import {
  BrowserCancelledError,
  BrowserConfigurationError,
  BrowserMessagingClient,
  BrowserHttpError,
  BrowserTimeoutError,
  BrowserTransport,
  BrowserValidationError,
  PolymorfaClient,
  type BrowserDiagnosticEvent,
} from "../../src/browser/index.js";

describe("Messaging region", () => {
  const getClientToken = async () => "pmfa_ct_Zml4dHVyZQ";
  it.each([
    [{}, "https://eu.messaging.polymorfa.com"],
    [{ region: "br" as const }, "https://br.messaging.polymorfa.com"],
    [
      { region: "br" as const, baseUrl: "https://proxy.example/" },
      "https://proxy.example",
    ],
  ])("resolves %j to %s", (options, origin) => {
    expect(new BrowserTransport({ getClientToken, ...options }).baseUrl).toBe(
      origin,
    );
  });

  it("gives the drop-in client's region to its requests and rejects others", () => {
    expect(new PolymorfaClient({ region: "br" }).baseUrl).toBe(
      "https://br.messaging.polymorfa.com",
    );
    expect(
      () => new PolymorfaClient({ region: "us" as unknown as "eu" }),
    ).toThrow(BrowserConfigurationError);
  });
});

describe("BrowserTransport", () => {
  it("protects authorization, returns metadata, and emits redacted diagnostics", async () => {
    const diagnostics: BrowserDiagnosticEvent[] = [];
    let receivedAuthorization = "";
    const transport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch: async (_url, init) => {
        receivedAuthorization =
          new Headers(init?.headers).get("authorization") ?? "";
        return new Response('{"data":{"ok":true}}', {
          status: 200,
          headers: {
            "content-type": "application/json",
            "x-request-id": "req_browser",
          },
        });
      },
      onDiagnostic: (event) => diagnostics.push(event),
    });

    const response = await transport.request<{ data: { ok: true } }>({
      method: "GET",
      path: "/client/state",
      headers: { authorization: "Bearer attacker", "x-trace": "fixture" },
    });

    expect(receivedAuthorization).toBe("Bearer pmfa_ct_Zml4dHVyZQ");
    expect(response.metadata).toMatchObject({
      status: 200,
      requestId: "req_browser",
      attempts: 1,
    });
    expect(JSON.stringify(diagnostics)).not.toContain("pmfa_ct_Zml4dHVyZQ");
    expect(diagnostics.map(({ type }) => type)).toEqual([
      "request.started",
      "request.completed",
    ]);
  });

  it("pins browser message receipts to the native whatsapp_ids contract", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({
        success: true,
        data: {
          id: "pmfa_msg_1",
          whatsapp_ids: { linked_devices: "provider-1" },
          whatsapp_id: "provider-1",
          timestamp: 123,
        },
      }),
    );
    const client = new BrowserMessagingClient({
      connection: "number/1",
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch,
    });
    const response = await client.messages.send({
      conversation: { phoneNumber: "+15551234567" },
      content: { text: "Hello" },
    });
    expect(new URL(String(fetch.mock.calls[0]?.[0])).pathname).toBe(
      "/messaging/number%2F1/messages/send",
    );
    const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers);
    expect(headers.get("polymorfa-version")).toBe("2026-09-22");
    expect(headers.get("authorization")).toBe("Bearer pmfa_ct_Zml4dHVyZQ");
    expect(response.data.data).toMatchObject({
      whatsapp_ids: { linked_devices: "provider-1" },
      whatsapp_id: "provider-1",
    });
  });

  it("preserves an explicit retired version header and reports rejection without upgrading or retrying", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json(
        {
          error: {
            code: "invalid_parameter",
            message:
              "API version 2026-03-20 is no longer supported. Minimum: 2026-09-22",
            param: "Polymorfa-Version",
          },
        },
        { status: 400 },
      ),
    );
    const client = new BrowserMessagingClient({
      connection: "number",
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch,
      maxNetworkRetries: 2,
    });
    await expect(
      client.messages.send(
        {
          conversation: { phoneNumber: "+15551234567" },
          content: { text: "Hello" },
        },
        { headers: { "Polymorfa-Version": "2026-03-20" } },
      ),
    ).rejects.toMatchObject({ code: "invalid_parameter", status: 400 });
    expect(fetch).toHaveBeenCalledOnce();
    expect(
      new Headers(fetch.mock.calls[0]?.[1]?.headers).get("polymorfa-version"),
    ).toBe("2026-03-20");
  });

  it("excludes raw Graph and application routes from the native default", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({}));
    const transport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch,
    });
    await transport.request({
      method: "GET",
      path: "/graph/whatsapp/v26.0/123",
    });
    await transport.request({
      method: "GET",
      path: "/api/application-adapter",
    });
    expect(
      fetch.mock.calls.map(([, init]) =>
        new Headers(init?.headers).get("polymorfa-version"),
      ),
    ).toEqual([null, null]);
  });

  it.each([`pmfa_${"A".repeat(72)}`, `pmfa_pt_${"A".repeat(94)}`])(
    "continues rejecting server credentials before native requests: %s",
    async (credential) => {
      const fetch = vi.fn<typeof globalThis.fetch>();
      const transport = new BrowserTransport({
        getClientToken: async () => credential,
        fetch,
      });
      await expect(
        transport.request({
          method: "GET",
          path: "/messaging/connection/contacts",
        }),
      ).rejects.toBeInstanceOf(BrowserConfigurationError);
      expect(fetch).not.toHaveBeenCalled();
    },
  );

  it("retries safe requests but requires an idempotency key for mutations", async () => {
    const getFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('{"error":"busy"}', { status: 503 }))
      .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }));
    const getTransport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch: getFetch,
      maxNetworkRetries: 1,
      sleep: async () => undefined,
    });
    await expect(
      getTransport.request({ method: "GET", path: "/client/state" }),
    ).resolves.toMatchObject({
      metadata: { attempts: 2 },
    });

    const postFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('{"error":"busy"}', { status: 503 }));
    const postTransport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch: postFetch,
      maxNetworkRetries: 2,
      sleep: async () => undefined,
    });
    await expect(
      postTransport.request({ method: "POST", path: "/client/send", body: {} }),
    ).rejects.toBeInstanceOf(BrowserHttpError);
    expect(postFetch).toHaveBeenCalledTimes(1);
  });

  it("surfaces a replayed idempotent failure without retrying", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response(
          '{"error":{"code":"result_unknown","message":"unknown"}}',
          {
            status: 503,
            headers: {
              "content-type": "application/json",
              "idempotent-replayed": "true",
            },
          },
        ),
    );
    const transport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch: fetcher,
      maxNetworkRetries: 2,
      sleep: async () => undefined,
    });
    await expect(
      transport.request({
        method: "POST",
        path: "/client/send",
        body: {},
        idempotencyKey: "send-1",
      }),
    ).rejects.toBeInstanceOf(BrowserHttpError);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("does not retry a conflict carrying an operation receipt", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json(
        { error: { code: "operation_in_progress", message: "In progress" } },
        {
          status: 409,
          headers: { "x-polymorfa-operation-id": "op_in_progress" },
        },
      ),
    );
    const transport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch: fetcher,
      maxNetworkRetries: 2,
      sleep: async () => undefined,
    });

    await expect(
      transport.request({
        method: "POST",
        path: "/messaging/connection/messages/send",
        body: { text: "hello" },
        idempotencyKey: "send-accepted",
      }),
    ).rejects.toMatchObject({
      status: 409,
      metadata: { operationId: "op_in_progress", attempts: 1 },
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("preserves an operation receipt when response body reading fails", async () => {
    const diagnostics: BrowserDiagnosticEvent[] = [];
    const fetcher = vi.fn<typeof fetch>(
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
    const transport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch: fetcher,
      maxNetworkRetries: 2,
      sleep: async () => undefined,
      onDiagnostic: (event) => diagnostics.push(event),
    });

    await expect(
      transport.request({
        method: "POST",
        path: "/messaging/connection/messages/send",
        body: { text: "hello" },
        idempotencyKey: "send-accepted",
      }),
    ).rejects.toMatchObject({
      category: "connection",
      code: "connection_error",
      status: 202,
      requestId: "req_accepted",
      metadata: { operationId: "op_accepted", attempts: 1 },
    });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(diagnostics.map(({ type }) => type)).toEqual([
      "request.started",
      "request.failed",
    ]);
  });

  it("times out a stalled operation-bearing body and retains its receipt", async () => {
    const fetcher = vi.fn<typeof fetch>(
      async (_url, init) =>
        new Response(
          new ReadableStream({
            start(controller) {
              init?.signal?.addEventListener(
                "abort",
                () =>
                  controller.error(new DOMException("Aborted", "AbortError")),
                { once: true },
              );
            },
          }),
          {
            status: 202,
            headers: {
              "content-type": "application/json",
              "x-polymorfa-operation-id": "op_stalled",
            },
          },
        ),
    );
    const transport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch: fetcher,
      maxNetworkRetries: 2,
      sleep: async () => undefined,
    });

    await expect(
      transport.request({
        method: "POST",
        path: "/messaging/connection/messages/send",
        body: { text: "hello" },
        idempotencyKey: "send-stalled",
        timeoutMs: 10,
      }),
    ).rejects.toMatchObject({
      category: "timeout",
      status: 202,
      metadata: { operationId: "op_stalled", attempts: 1 },
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("distinguishes caller cancellation from timeout", async () => {
    const pendingFetch: typeof fetch = async (_url, init) =>
      new Promise((_resolve, reject) =>
        init?.signal?.addEventListener("abort", () =>
          reject(init.signal?.reason),
        ),
      );
    const transport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch: pendingFetch,
    });
    const controller = new AbortController();
    const cancelled = transport.request({
      method: "GET",
      path: "/client/state",
      signal: controller.signal,
    });
    controller.abort();
    await expect(cancelled).rejects.toBeInstanceOf(BrowserCancelledError);
    await expect(
      transport.request({
        method: "GET",
        path: "/client/state",
        timeoutMs: 1,
        maxNetworkRetries: 0,
      }),
    ).rejects.toBeInstanceOf(BrowserTimeoutError);
  });

  it("rejects absolute and backslash network paths before fetching", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const transport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch,
    });
    for (const path of [
      "https://evil.example/path",
      "//evil.example/path",
      "/\\evil.example/path",
    ]) {
      await expect(
        transport.request({ method: "GET", path }),
      ).rejects.toBeInstanceOf(BrowserValidationError);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not retry invalid local request options", async () => {
    const getClientToken = vi.fn(async () => "pmfa_ct_Zml4dHVyZQ");
    const fetch = vi.fn<typeof globalThis.fetch>();
    const transport = new BrowserTransport({
      getClientToken,
      fetch,
      maxNetworkRetries: 2,
    });
    await expect(
      transport.request({ method: "GET", path: "/client/state", timeoutMs: 0 }),
    ).rejects.toBeInstanceOf(BrowserValidationError);
    expect(getClientToken).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reads the code, request ID, and doc link from an error body without the header", async () => {
    const transport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch: async () =>
        new Response(
          JSON.stringify({
            error: {
              type: "rate_limit_error",
              code: "whatsapp_rate_limited",
              message: "WhatsApp is limiting requests from this number.",
              param: null,
              request_id: "req_body_only",
            },
            data: null,
            docs: "https://docs.polymorfa.com/api/errors#whatsapp-rate-limited",
          }),
          { status: 429, headers: { "content-type": "application/json" } },
        ),
      maxNetworkRetries: 0,
      sleep: async () => undefined,
    });
    const failure = await transport
      .request({ method: "GET", path: "/client/state" })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(BrowserHttpError);
    expect(failure).toMatchObject({
      category: "rate_limit",
      code: "whatsapp_rate_limited",
      requestId: "req_body_only",
      docUrl: "https://docs.polymorfa.com/api/errors#whatsapp-rate-limited",
      message: "WhatsApp is limiting requests from this number.",
    });
  });

  it("retries 409 only when the response carries Retry-After", async () => {
    let withAttempts = 0;
    const withTransport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch: async () => {
        withAttempts += 1;
        if (withAttempts === 1) {
          return Response.json(
            { error: { code: "idempotency_in_progress", message: "busy" } },
            { status: 409, headers: { "retry-after": "0" } },
          );
        }
        return Response.json({ ok: true });
      },
      maxNetworkRetries: 1,
      sleep: async () => undefined,
    });
    const ok = await withTransport.request<{ ok: boolean }>({
      method: "POST",
      path: "/messaging/s/messages/send",
      body: { text: "hi" },
      idempotencyKey: "k-browser-409-retry",
    });
    expect(ok.data).toEqual({ ok: true });
    expect(ok.metadata.attempts).toBe(2);
    expect(withAttempts).toBe(2);

    let withoutAttempts = 0;
    const withoutTransport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      fetch: async () => {
        withoutAttempts += 1;
        return Response.json(
          {
            error: {
              code: "idempotency_replay_unavailable",
              message: "not available",
            },
          },
          { status: 409 },
        );
      },
      maxNetworkRetries: 2,
      sleep: async () => undefined,
    });
    const failure = await withoutTransport
      .request({
        method: "POST",
        path: "/messaging/s/messages/send",
        body: { text: "hi" },
        idempotencyKey: "k-browser-409-terminal",
      })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(BrowserHttpError);
    expect(failure).toMatchObject({ category: "conflict", status: 409 });
    expect((failure as BrowserHttpError).metadata?.attempts).toBe(1);
    expect(withoutAttempts).toBe(1);
  });
});

describe("BrowserTransport fetch receiver", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // Mirrors the browser's native fetch, which throws "Illegal invocation"
  // before any request when its receiver is not the global object.
  function receiverCheckingFetch(): typeof globalThis.fetch {
    return async function (this: unknown) {
      if (this !== undefined && this !== globalThis)
        throw new TypeError("Failed to execute 'fetch': Illegal invocation");
      return Response.json({ ok: true });
    } as typeof globalThis.fetch;
  }

  it.each([
    ["the global fetch", () => ({})],
    ["a supplied native fetch", () => ({ fetch: globalThis.fetch })],
  ])("sends mutations through %s", async (_name, options) => {
    vi.stubGlobal("fetch", receiverCheckingFetch());
    const transport = new BrowserTransport({
      getClientToken: async () => "pmfa_ct_Zml4dHVyZQ",
      maxNetworkRetries: 0,
      ...options(),
    });

    const response = await transport.request({
      method: "POST",
      path: "/platform/calls",
      body: {},
    });

    expect(response.metadata.status).toBe(200);
  });
});
