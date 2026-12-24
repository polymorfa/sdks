import { inspect } from "node:util";
import { afterEach, describe, expect, expectTypeOf, it } from "vitest";

import {
  MessagingClient,
  PolymorfaAuthorizationError,
  PolymorfaConflictError,
  PolymorfaError,
  PolymorfaNotFoundError,
  PolymorfaRateLimitError,
  PolymorfaValidationError,
  type ApiResponse,
  type CheckProfileUsernameResponse,
  type ConversationReference,
  type GetProfileUsernameResponse,
  type OwnUsername,
  type SetProfileUsernameKeyResponse,
} from "../src/index.js";
import { TEAM_API_KEY } from "./support/credentials.js";
import {
  startTestServer,
  type RecordedRequest,
  type TestResponse,
  type TestServer,
} from "./support/http-server.js";
import { load, violations } from "./support/openapi.js";

const servers: TestServer[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

async function connect(
  respond: (request: RecordedRequest) => TestResponse,
): Promise<{ client: MessagingClient; requests: RecordedRequest[] }> {
  const server = await startTestServer(respond);
  servers.push(server);
  return {
    requests: server.requests,
    client: new MessagingClient({
      credential: { type: "apiKey", value: TEAM_API_KEY },
      baseUrl: server.url,
      maxNetworkRetries: 0,
    }),
  };
}

const json = (status: number, body: unknown): TestResponse => ({
  status,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
const lines = (requests: readonly RecordedRequest[]) =>
  requests.map(({ method, path, body }) => `${method} ${path} ${body}`.trim());

const byUsername: ConversationReference = { username: "example" };
const byKey: ConversationReference = {
  username: "example",
  usernameKey: "AB12CD",
};

describe("profile username", () => {
  it("reads, checks and changes the username and its key", async () => {
    const own: OwnUsername = {
      username: "acme",
      state: "ACTIVE",
      hasKey: true,
    };
    const { client, requests } = await connect((request) => {
      if (request.path.includes("/availability"))
        return json(200, {
          success: true,
          data: { available: false, suggestions: ["acme_shop"] },
        });
      return json(
        200,
        request.method === "GET"
          ? { success: true, data: own }
          : { success: true },
      );
    });
    const { profile } = client;

    const read = await profile.getUsername("support/eu");
    expectTypeOf(read).toEqualTypeOf<ApiResponse<GetProfileUsernameResponse>>();
    expect(read.data.data).toEqual(own);
    const check = await profile.checkUsername("support/eu", {
      username: "acme",
    });
    expectTypeOf(check).toEqualTypeOf<
      ApiResponse<CheckProfileUsernameResponse>
    >();
    expect(check.data.data.suggestions).toEqual(["acme_shop"]);
    await profile.setUsername("support/eu", { username: "acme" });
    await profile.deleteUsername("support/eu");
    const key = await profile.setUsernameKey("support/eu", { key: "AB12CD" });
    expectTypeOf(key).toEqualTypeOf<
      ApiResponse<SetProfileUsernameKeyResponse>
    >();
    await profile.setUsernameKey("support/eu", { key: "0042" });
    await profile.deleteUsernameKey("support/eu");

    const base = "/messaging/support%2Feu/profile/username";
    expect(lines(requests)).toEqual([
      `GET ${base}`,
      `GET ${base}/availability?username=acme`,
      `PUT ${base} {"username":"acme"}`,
      `DELETE ${base}`,
      `PUT ${base}/key {"key":"AB12CD"}`,
      `PUT ${base}/key {"key":"0042"}`,
      `DELETE ${base}/key`,
    ]);
  });

  it("refuses values the API refuses, without a request or the key in the error", async () => {
    const { client, requests } = await connect(() => json(200, {}));
    for (const username of ["ab", "a".repeat(36)]) {
      await expect(
        client.profile.setUsername("support", { username }),
      ).rejects.toMatchObject({ param: "username", code: "invalid_parameter" });
      await expect(
        client.profile.checkUsername("support", { username }),
      ).rejects.toBeInstanceOf(PolymorfaValidationError);
    }
    for (const key of ["ab12cd", "12345", "AB12C", "AB12CD\n", ""]) {
      const error = await client.profile
        .setUsernameKey("support", { key })
        .catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(PolymorfaValidationError);
      if (key !== "") expect(inspect(error)).not.toContain(`"${key}"`);
      await expect(
        client.identities.resolve("support", {
          username: "example",
          usernameKey: key,
        }),
      ).rejects.toBeInstanceOf(PolymorfaValidationError);
    }
    expect(requests).toHaveLength(0);
  });
});

describe("username recipients", () => {
  it("sends a username, with or without a key, in all five requests", async () => {
    const { client, requests } = await connect(() =>
      json(200, { success: true, data: {} }),
    );
    const { messages } = client;
    await messages.send("support", {
      conversation: byUsername,
      content: { text: "Hello" },
    });
    await messages.send("support", {
      conversation: byKey,
      content: { text: "Hello" },
    });
    await messages.markSeen("support", { conversation: byKey, id: "1" });
    await messages.setTyping("support", {
      conversation: byKey,
      state: "typing",
    });
    await messages.react("support", {
      conversation: byKey,
      id: "1",
      reaction: "+",
    });
    await messages.star("support", {
      conversation: byKey,
      id: "1",
      star: true,
    });
    const keyed = '{"username":"example","usernameKey":"AB12CD"}';
    expect(lines(requests)).toEqual([
      'POST /messaging/support/messages/send {"conversation":{"username":"example"},"content":{"text":"Hello"}}',
      `POST /messaging/support/messages/send {"conversation":${keyed},"content":{"text":"Hello"}}`,
      `POST /messaging/support/messages/seen {"conversation":${keyed},"id":"1"}`,
      `POST /messaging/support/messages/typing {"conversation":${keyed},"state":"typing"}`,
      `POST /messaging/support/messages/react {"conversation":${keyed},"id":"1","reaction":"+"}`,
      `POST /messaging/support/messages/star {"conversation":${keyed},"id":"1","star":true}`,
    ]);
    const contract = load("messaging");
    const reference = contract.components.schemas.ConversationReference!;
    for (const { body } of requests) {
      const { conversation } = JSON.parse(body) as { conversation: object };
      expect(Object.keys(reference.properties!)).toEqual(
        expect.arrayContaining(Object.keys(conversation)),
      );
      expect(violations(contract, reference, conversation)).toEqual([]);
    }
  });

  it("keeps a username beside another selector informational", async () => {
    const { client, requests } = await connect(() =>
      json(200, { success: true, data: {} }),
    );
    await client.messages.star("support", {
      conversation: { id: "42", username: "x" },
      id: "1",
      star: false,
    });
    expect(requests).toHaveLength(1);
  });

  it("applies the API's selector rules before sending", async () => {
    // @ts-expect-error A key needs the username it protects.
    const keyOnly: ConversationReference = { id: "42", usernameKey: "1234" };
    const { client, requests } = await connect(() => json(200, {}));
    for (const [conversation, param] of [
      [keyOnly, "conversation.usernameKey"],
      [{ username: "ab" }, "conversation.username"],
      [
        { username: "example", usernameKey: "ab12cd" },
        "conversation.usernameKey",
      ],
      [{} as ConversationReference, "conversation"],
    ] as const) {
      const run = () =>
        client.messages.markSeen("support", { conversation, id: "1" });
      expect(run).toThrow(PolymorfaValidationError);
      try {
        void run();
      } catch (error) {
        expect(error).toMatchObject({ param });
        expect(inspect(error)).not.toContain("ab12cd");
      }
    }
    expect(requests).toHaveLength(0);
  });

  it.each([
    [409, "username_not_available", PolymorfaConflictError],
    [429, "username_change_limit", PolymorfaRateLimitError],
    [403, "username_change_blocked", PolymorfaAuthorizationError],
    [404, "username_not_found", PolymorfaNotFoundError],
    [400, "username_key_required", PolymorfaValidationError],
    [429, "username_key_rate_limited", PolymorfaRateLimitError],
  ] as const)("reads %i %s", async (status, code, type) => {
    const { client } = await connect(() =>
      json(status, {
        error: {
          type: "invalid_request_error",
          code,
          message: "Readable message.",
          param: null,
          details: { usernameKey: "AB12CD" },
        },
        data: null,
      }),
    );
    const error = await client.identities
      .resolve("support", { username: "example", usernameKey: "AB12CD" })
      .catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(type);
    expect((error as PolymorfaError).code).toBe(code);
    expect(inspect(error)).not.toContain("AB12CD");
  });

  it("does not put the key in a connection error", async () => {
    const { client } = await connect(() => json(200, {}));
    await servers.splice(0)[0]!.close();
    const error = await client.identities
      .resolve("support", { username: "example", usernameKey: "AB12CD" })
      .catch((reason: unknown) => reason);
    expect((error as PolymorfaError).code).toBe("connection_error");
    expect(inspect(error, { depth: 10 })).not.toContain("AB12CD");
  });
});
