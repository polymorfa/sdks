import { createHash } from "node:crypto";
import { z } from "zod";
import { readDelivery } from "./webhook";
import { deliverOnce, type Store } from "./receipts";

const payload = z.object({
  id: z.string().regex(/^[1-9]\d{0,18}$/),
  conversation: z.object({ id: z.string().regex(/^[1-9]\d{0,18}$/) }),
  text: z.string().trim().min(1).max(16000),
  fromMe: z.boolean().optional(),
  isGroup: z.boolean().optional(),
});
export interface Dependencies {
  connection: string;
  secret: string;
  localSecret?: string;
  store: Store;
  generate: (prompt: string, signal: AbortSignal) => Promise<string>;
  send: (
    conversation: string,
    text: string,
    key: string,
    signal: AbortSignal,
  ) => Promise<void>;
}

export async function handle(request: Request, deps: Dependencies) {
  const events = await readDelivery(request, deps.secret, deps.localSecret);
  if (events instanceof Response) return events;
  const work = [];
  for (const { event, connection, id, payload: raw } of events) {
    if (
      connection !== deps.connection ||
      event !== "message.received" ||
      raw.type !== "text" ||
      raw.fromMe === true ||
      raw.isGroup === true ||
      raw.unavailable === true
    )
      continue;
    // Official group payloads can omit isGroup and carry conversation.sender.
    if (
      raw.isGroup === undefined &&
      typeof raw.conversation === "object" &&
      raw.conversation &&
      "sender" in raw.conversation &&
      raw.conversation.sender
    )
      continue;
    const parsed = payload.safeParse(raw);
    if (!parsed.success) return new Response(null, { status: 400 });
    const key = createHash("sha256")
      .update(JSON.stringify([connection, id]))
      .digest("hex");
    work.push({ key, ...parsed.data });
  }
  const signal = AbortSignal.timeout(24000);
  try {
    for (const { key, text, conversation } of work) {
      signal.throwIfAborted();
      const status = await deliverOnce(
        deps.store,
        "polymorfa:" + key,
        () => deps.generate(text, signal),
        (answer) => deps.send(conversation.id, answer, key, signal),
      );
      if (status === "busy")
        return new Response(null, {
          status: 503,
          headers: { "Retry-After": "5" },
        });
      if (status === "review")
        return new Response("Delivery needs review", { status: 409 });
    }
    return new Response(null, { status: 200 });
  } catch {
    return new Response("Delivery incomplete", {
      status: 503,
      headers: { "Retry-After": "5" },
    });
  }
}
