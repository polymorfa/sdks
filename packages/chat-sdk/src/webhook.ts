import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const event = z.looseObject({
  id: z.string().min(1),
  connection: z.string().min(1),
  timestamp: z.iso.datetime({ offset: true }),
  event: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
});
const delivery = z.union([
  z
    .object({
      object: z.literal("event_batch"),
      version: z.literal(1),
      id: z.string().min(1),
      events: z.array(event).min(1).max(100),
    })
    .transform((batch) => batch.events),
  event.transform((item) => [item]),
]);
export type NativeEvent = z.infer<typeof event>;
export const MAX_BYTES = 2 * 1024 * 1024;

export function verifySignature(
  body: Uint8Array,
  signature: string | null,
  secret: string,
) {
  if (!secret?.trim() || !signature || !/^[a-f0-9]{64}$/.test(signature))
    return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(body).digest(),
    Buffer.from(signature, "hex"),
  );
}

/** Verify the exact bytes before attempting UTF-8 decoding or JSON parsing. */
export async function readDelivery(
  request: Request,
  secret: string,
  localSecret?: string,
): Promise<NativeEvent[] | Response> {
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  if (Number(request.headers.get("content-length")) > MAX_BYTES)
    return new Response(null, { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BYTES) {
        void reader.cancel().catch(() => {});
        return new Response(null, { status: 413 });
      }
      chunks.push(value);
    }
  } catch {
    return new Response(null, { status: 400 });
  } finally {
    reader.releaseLock();
  }
  const bytes = Buffer.concat(chunks, length);
  const local = request.headers.get("polymorfa-local-signature");
  if (local !== null) {
    const match = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(local);
    if (
      !localSecret ||
      !match ||
      Math.abs(Math.floor(Date.now() / 1000) - Number(match[1])) > 300 ||
      !verifySignature(
        Buffer.concat([Buffer.from(match[1] + "."), bytes]),
        match[2]!,
        localSecret,
      )
    )
      return new Response(null, { status: 401 });
  } else if (
    !verifySignature(bytes, request.headers.get("x-webhook-signature"), secret)
  ) {
    return new Response(null, { status: 401 });
  }
  try {
    return delivery.parse(
      JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
    );
  } catch {
    return new Response(null, { status: 400 });
  }
}
