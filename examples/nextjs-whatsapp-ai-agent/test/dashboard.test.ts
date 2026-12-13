import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import Home from "../app/page";
import { command } from "../app/setup";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("renders setup without leaking keys, connection identity, profile or Redis data", async () => {
  const env = {
    POLYMORFA_API_KEY: "private-api",
    POLYMORFA_CONNECTION_ID: "private-id",
    POLYMORFA_REGION: "eu",
    POLYMORFA_WEBHOOK_SECRET: "private-signing",
    OPENAI_API_KEY: "private-model",
    UPSTASH_REDIS_REST_URL: "https://private-db.example.org",
    UPSTASH_REDIS_REST_TOKEN: "private-token",
  };
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        success: true,
        data: { name: "private-name", status: "private-status" },
      }),
    ),
  );
  const html = renderToStaticMarkup(await Home());
  for (const key of Object.keys(env)) expect(html).toContain(key);
  expect(html).toContain("Profile reachable");
  expect(html).toContain("eu.messaging.polymorfa.com");
  expect(html).toContain("/api/webhooks/polymorfa");
  expect(html).not.toContain("private-");
});
it("provides a CLI command matching the route and the per-run secret file", () => {
  expect(command).toContain('polymorfa listen --project "$PROJECT_ID"');
  expect(command).toContain("--event message.received");
  expect(command).toContain(
    "--forward-to http://127.0.0.1:3000/api/webhooks/polymorfa",
  );
  expect(command).toContain("--forward-secret-out ./local-forwarding.secret");
});
