import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import {
  MessagingClient,
  PolymorfaConfigurationError,
  PolymorfaValidationError,
  PolymorfaNotFoundError,
  type TestingPhone,
} from "../src/index.js";
import { TEAM_API_KEY } from "./support/credentials.js";

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

function client(response: Response, type: "apiKey" | "clientToken" = "apiKey") {
  const fetcher = vi.fn<typeof globalThis.fetch>(async () => response);
  return {
    fetcher,
    client: new MessagingClient({
      credential:
        type === "apiKey"
          ? { type, value: TEAM_API_KEY }
          : { type, value: "pmfa_ct_YnJvd3Nlcg" },
      baseUrl: "https://api.example",
      fetch: fetcher,
    }),
  };
}

it("reads a Test connection's phone", async () => {
  const phone: TestingPhone = {
    connection: "test a",
    phone: "+15550100001",
    online: true,
    devices: [{ deviceId: 33 }, { deviceId: 74 }],
  };
  const { client: messaging, fetcher } = client(json(phone));
  const result = await messaging.testing.getPhone("project-a", "test a");
  expect(result.data).toEqual(phone);
  const [url, init] = fetcher.mock.calls[0]!;
  expect(String(url)).toBe(
    "https://api.example/messaging/testing/projects/project-a/connections/test%20a/phone",
  );
  expect(init?.method).toBe("GET");
});

it("sends a message from the phone", async () => {
  const sent = {
    connection: "test-a",
    to: "+15550100002",
    messageId: "3EB0AA",
  };
  const { client: messaging, fetcher } = client(json(sent, 202));
  const input = { to: "+15550100002", text: "hello" };
  const result = await messaging.testing.sendPhoneMessage(
    "project-a",
    "test-a",
    input,
  );
  expect(result.data).toEqual(sent);
  const [url, init] = fetcher.mock.calls[0]!;
  expect(String(url)).toBe(
    "https://api.example/messaging/testing/projects/project-a/connections/test-a/phone/messages",
  );
  expect(init?.method).toBe("POST");
  expect(JSON.parse(String(init?.body))).toEqual(input);
});

it("unlinks a companion", async () => {
  const unlinked = { connection: "test-a", deviceId: 74, unlinked: true };
  const { client: messaging, fetcher } = client(json(unlinked));
  const result = await messaging.testing.unlinkPhoneDevice(
    "project-a",
    "test-a",
    74,
  );
  expect(result.data).toEqual(unlinked);
  const [url, init] = fetcher.mock.calls[0]!;
  expect(String(url)).toBe(
    "https://api.example/messaging/testing/projects/project-a/connections/test-a/phone/devices/74/unlink",
  );
  expect(init?.method).toBe("POST");
});

it.each([0, 100, 1.5])("refuses device ID %s before sending", (deviceId) => {
  const { client: messaging, fetcher } = client(json({}));
  expect(() =>
    messaging.testing.unlinkPhoneDevice("project-a", "test-a", deviceId),
  ).toThrow(PolymorfaValidationError);
  expect(fetcher).not.toHaveBeenCalled();
});

it("refuses client tokens", () => {
  const { client: messaging, fetcher } = client(json({}), "clientToken");
  expect(() => messaging.testing.getPhone("project-a", "test-a")).toThrow(
    PolymorfaConfigurationError,
  );
  expect(fetcher).not.toHaveBeenCalled();
});

it("surfaces an offline phone as a validation error", async () => {
  const { client: messaging } = client(
    json(
      {
        error: "bad_request",
        message:
          "The Test connection's phone is offline. Start the Test number first.",
      },
      400,
    ),
  );
  await expect(
    messaging.testing.sendPhoneMessage("project-a", "test-a", {
      to: "+15550100002",
      text: "hi",
    }),
  ).rejects.toBeInstanceOf(PolymorfaValidationError);
});

const contract = JSON.parse(
  readFileSync(
    new URL("../../../contracts/openapi.messaging.json", import.meta.url),
    "utf8",
  ),
) as {
  paths: Record<string, Record<string, { operationId: string }>>;
  components: {
    schemas: Record<
      string,
      { properties: Record<string, unknown>; required: string[] }
    >;
  };
};

it("matches the pinned Testing phone contract", () => {
  const route = (operationId: string) => {
    for (const [path, methods] of Object.entries(contract.paths))
      for (const [method, operation] of Object.entries(methods))
        if (operation.operationId === operationId)
          return { method: method.toUpperCase(), path };
    throw new Error(`${operationId} is not in the contract`);
  };
  expect(route("getTestingPhone")).toMatchObject({
    method: "GET",
    path: "/messaging/testing/projects/{projectId}/connections/{connection}/phone",
  });
  expect(route("sendTestingPhoneMessage")).toMatchObject({
    method: "POST",
    path: "/messaging/testing/projects/{projectId}/connections/{connection}/phone/messages",
  });
  expect(route("unlinkTestingPhoneDevice")).toMatchObject({
    method: "POST",
    path: "/messaging/testing/projects/{projectId}/connections/{connection}/phone/devices/{deviceId}/unlink",
  });
  const fields = (name: string) =>
    Object.keys(contract.components.schemas[name]!.properties).sort();
  const phone: TestingPhone = {
    connection: "s",
    phone: "+1",
    online: true,
    devices: [],
  };
  expect(fields("TestingPhoneState")).toEqual(Object.keys(phone).sort());
  expect(fields("TestingPhoneMessageRequest")).toEqual(["text", "to"]);
  expect(fields("TestingPhoneMessage")).toEqual([
    "connection",
    "messageId",
    "to",
  ]);
  expect(fields("TestingPhoneUnlink")).toEqual([
    "connection",
    "deviceId",
    "unlinked",
  ]);
});

it("hides a real Number with resource_not_found", async () => {
  const { client: messaging } = client(
    json(
      { error: { code: "resource_not_found", message: "Resource not found" } },
      404,
    ),
  );
  await expect(
    messaging.testing.getPhone("project-a", "real-number"),
  ).rejects.toBeInstanceOf(PolymorfaNotFoundError);
});
