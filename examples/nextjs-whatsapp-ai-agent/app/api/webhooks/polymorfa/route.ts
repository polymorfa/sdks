import { readFile } from "node:fs/promises";
import { createOpenAI } from "@ai-sdk/openai";
import { configuration } from "../../../../lib/config";
import { handle } from "../../../../lib/handler";
import { reply } from "../../../../lib/agent";
import { memoryStore, redisStore } from "../../../../lib/receipts";
import { sendText } from "../../../../lib/polymorfa";

export const runtime = "nodejs";
const developmentStore = memoryStore();

export async function POST(request: Request) {
  const { local, secret, messaging, openai, model, redis, memory } =
    configuration(process.env);
  const localSecret =
    local && request.headers.has("polymorfa-local-signature")
      ? await readFile("./local-forwarding.secret", "utf8")
          .then((s) => s.trim())
          .catch(() => undefined)
      : undefined;
  if (!messaging || !openai || (!secret && !localSecret) || (!memory && !redis))
    return new Response("Agent setup incomplete", { status: 503 });
  const provider = createOpenAI({ apiKey: openai });
  return handle(request, {
    connection: messaging.connection,
    secret: secret ?? "",
    localSecret,
    store: redis ? redisStore(redis) : developmentStore,
    generate: (prompt, signal) => reply(provider(model), prompt, signal),
    send: (id, text, key, signal) => sendText(messaging, id, text, key, signal),
  });
}
