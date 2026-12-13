import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "../src/index.js";
import { TEAM_API_KEY } from "./support/credentials.js";
import { startTestServer, type TestServer } from "./support/http-server.js";

interface Parameter {
  readonly $ref?: string;
  readonly name?: string;
  readonly in?: string;
  readonly required?: boolean;
}
interface Spec {
  readonly paths: Readonly<
    Record<
      string,
      Readonly<Record<string, { readonly parameters?: readonly Parameter[] }>>
    >
  >;
  readonly components: {
    readonly parameters?: Readonly<Record<string, Parameter>>;
  };
}

/** Every operation whose spec requires an Idempotency-Key header. */
function requiredOperations(): string[] {
  return ["messaging", "platform"].flatMap((name) => {
    const spec = JSON.parse(
      readFileSync(
        new URL(`../../../contracts/openapi.${name}.json`, import.meta.url),
        "utf8",
      ),
    ) as Spec;
    return Object.entries(spec.paths).flatMap(([path, item]) =>
      ["get", "post", "put", "patch", "delete"].flatMap((method) => {
        const operation = item[method];
        if (operation === undefined) return [];
        const required = [
          ...((item.parameters as readonly Parameter[] | undefined) ?? []),
          ...(operation.parameters ?? []),
        ]
          .map((parameter) =>
            parameter.$ref === undefined
              ? parameter
              : spec.components.parameters![parameter.$ref.split("/").at(-1)!]!,
          )
          .some(
            (parameter) =>
              parameter.in === "header" &&
              parameter.name?.toLowerCase() === "idempotency-key" &&
              parameter.required === true,
          );
        return required ? [`${method.toUpperCase()} ${path}`] : [];
      }),
    );
  });
}

const ID = "00000000-0000-4000-8000-000000000001";
const PROJECT = "00000000-0000-4000-8000-000000000002";
type Options = { readonly idempotencyKey?: string };
type Call = (client: Client, options?: Options) => Promise<unknown>;

const webhook = {
  url: "https://example.com/webhooks",
  events: ["message.received"],
} as never;
const input = {} as never;
const CALLS: Readonly<Record<string, Call>> = {
  "POST /platform/functions/{functionId}/invocations": (c, o) =>
    c.project(PROJECT).functions.invocations.create(ID, input, o),
  "POST /platform/bansafe/incidents": (c, o) =>
    c.banSafe.createIncident(input, o),
  "POST /platform/projects/{projectId}/customers/enable": (c, o) =>
    c.customers.enable(PROJECT, o),
  "POST /platform/customers": (c, o) =>
    c.customers.create({ projectId: PROJECT }, o),
  "POST /platform/customers/{customerId}/archive": (c, o) =>
    c.customers.archive(ID, { projectId: PROJECT }, o),
  "POST /platform/customers/{customerId}/restore": (c, o) =>
    c.customers.restore(ID, { projectId: PROJECT }, o),
  "POST /platform/customers/{customerId}/pairing-links": (c, o) =>
    c.customers.createPairingLink(ID, { projectId: PROJECT }, o),
  "POST /platform/customers/{customerId}/connections/{connectionId}/transfer": (
    c,
    o,
  ) =>
    c.customers.transferConnection(
      ID,
      "c1",
      { projectId: PROJECT, sourceCustomerId: ID, confirm: true },
      o,
    ),
  "POST /platform/webhooks": (c, o) => c.webhooks.create(webhook, o),
  "PATCH /platform/webhooks/{webhookId}": (c, o) =>
    c.webhooks.update(ID, webhook, o),
  "DELETE /platform/webhooks/{webhookId}": (c, o) => c.webhooks.delete(ID, o),
  "POST /platform/webhooks/{webhookId}/secret-rotations": (c, o) =>
    c.webhooks.rotateSecret(ID, {}, o),
  "POST /platform/webhooks/{webhookId}/tests": (c, o) =>
    c.webhooks.test(ID, {}, o),
  "POST /platform/projects/{projectId}/webhooks": (c, o) =>
    c.project(PROJECT).webhooks.create(webhook, o),
  "PATCH /platform/projects/{projectId}/webhooks/{webhookId}": (c, o) =>
    c.project(PROJECT).webhooks.update(ID, webhook, o),
  "DELETE /platform/projects/{projectId}/webhooks/{webhookId}": (c, o) =>
    c.project(PROJECT).webhooks.delete(ID, o),
  "POST /platform/projects/{projectId}/webhooks/{webhookId}/secret-rotations": (
    c,
    o,
  ) => c.project(PROJECT).webhooks.rotateSecret(ID, {}, o),
  "POST /platform/projects/{projectId}/webhooks/{webhookId}/tests": (c, o) =>
    c.project(PROJECT).webhooks.test(ID, {}, o),
  "POST /platform/events/{eventId}/replays": (c, o) =>
    c.events.replay(ID, input, o),
  "POST /platform/projects/{projectId}/events/{eventId}/replays": (c, o) =>
    c.project(PROJECT).events.replay(ID, input, o),
  "POST /platform/webhook-deliveries/{deliveryId}/retry": (c, o) =>
    c.webhookDeliveries.retry(ID, o),
  "POST /platform/projects/{projectId}/webhook-deliveries/{deliveryId}/retry": (
    c,
    o,
  ) => c.project(PROJECT).webhookDeliveries.retry(ID, o),
  "POST /platform/operations/{operationId}/cancel": (c, o) =>
    c.operations.cancel(ID, o),
  "POST /platform/projects/{projectId}/operations/{operationId}/cancel": (
    c,
    o,
  ) => c.project(PROJECT).operations.cancel(ID, o),
};

describe("operations that require an Idempotency-Key", () => {
  let server: TestServer;
  let client: Client;
  let failNext = 0;
  beforeAll(async () => {
    server = await startTestServer(() =>
      // Fail each first attempt so the automatic retry is observable.
      failNext-- > 0 ? { status: 503, body: "{}" } : { body: '{"data":{}}' },
    );
    client = new Client({
      credential: { type: "teamApiKey", value: TEAM_API_KEY },
      baseUrl: server.url,
    });
  });
  afterAll(() => server.close());

  it("covers every such operation in the API description", () => {
    expect(Object.keys(CALLS).sort()).toEqual(requiredOperations().sort());
  });

  it.each(Object.entries(CALLS))("%s", async (operation, call) => {
    const [method, template] = operation.split(" ") as [string, string];
    const path = new RegExp(`^${template.replace(/\{[^}]+\}/g, "[^/]+")}$`);

    const send = async (options?: Options) => {
      const start = server.requests.length;
      await call(client, options);
      return server.requests.slice(start);
    };

    // A function invocation is never retried: its code may have run.
    const retried = !operation.endsWith("/invocations");
    failNext = retried ? 1 : 0;
    const generated = await send();
    expect(generated).toHaveLength(retried ? 2 : 1);
    for (const request of generated) {
      expect(request.method).toBe(method);
      expect(request.path).toMatch(path);
      expect(request.headers["idempotency-key"]).toMatch(/^[0-9a-f-]{36}$/);
    }
    expect(generated.at(-1)!.headers["idempotency-key"]).toBe(
      generated[0]!.headers["idempotency-key"],
    );

    const [supplied] = await send({ idempotencyKey: "caller-key" });
    expect(supplied!.headers["idempotency-key"]).toBe("caller-key");
  });
});
