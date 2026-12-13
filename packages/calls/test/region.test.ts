import { expect, it } from "vitest";
import { HttpCallsApi } from "../src/internal.js";

const token = "pmfa_ct_Zml4dHVyZQ";

it.each([
  [{}, "wss://eu.messaging.polymorfa.com/x"],
  [{ region: "br" as const }, "wss://br.messaging.polymorfa.com/x"],
  [
    { region: "br" as const, baseUrl: "http://127.0.0.1:9" },
    "ws://127.0.0.1:9/x",
  ],
])("opens Calls sockets for %j at %s", (options, url) => {
  expect(new HttpCallsApi({ token, ...options }).socketUrl("/x")).toBe(url);
});

it("rejects an unknown region", () => {
  expect(
    () => new HttpCallsApi({ token, region: "us" as unknown as "eu" }),
  ).toThrow("region must be one of: eu, br.");
});
