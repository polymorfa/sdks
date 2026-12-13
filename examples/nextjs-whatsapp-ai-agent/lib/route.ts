import { readFile } from "node:fs/promises";
import { configuration } from "./config";
import { handle } from "./handler";
import { memoryStore, redisStore } from "./receipts";
import { sendText } from "./polymorfa";

const developmentStore = memoryStore();

export async function POST(request: Request) {
  const { local, secret, messaging, generate, redis, memory } = configuration(
    process.env,
  );
  const localSecret =
    local && request.headers.has("polymorfa-local-signature")
      ? await readFile("./local-forwarding.secret", "utf8")
          .then((s) => s.trim())
          .catch(() => undefined)
      : undefined;
  if (
    !messaging ||
    !generate ||
    (!secret && !localSecret) ||
    (!memory && !redis)
  )
    return new Response("Webhook setup incomplete", { status: 503 });
  return handle(request, {
    connection: messaging.connection,
    secret: secret ?? "",
    localSecret,
    store: redis ? redisStore(redis) : developmentStore,
    generate,
    send: (id, text, key, signal) => sendText(messaging, id, text, key, signal),
  });
}
