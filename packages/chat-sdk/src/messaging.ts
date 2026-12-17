import { randomUUID } from "node:crypto";

export type Region = "eu" | "br";
export interface MessagingOptions {
  apiKey: string;
  connection: string;
  region: Region;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class MessagingError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly retryAfterMs?: number,
    readonly requestId?: string,
  ) {
    super(`Polymorfa ${status}: ${code}`);
    this.name = "MessagingError";
  }
}

const hosts = {
  eu: "https://eu.messaging.polymorfa.com",
  br: "https://br.messaging.polymorfa.com",
};
export const resource = /^[1-9]\d{0,18}$/;

export function conversation(value: string) {
  if (typeof value !== "string")
    throw new TypeError("Keep conversation IDs as strings");
  if (resource.test(value)) return { id: value };
  if (/^\+[1-9]\d{1,14}$/.test(value)) return { phoneNumber: value };
  const phone = /^([1-9]\d{1,14})(?::\d+)?@(?:s\.whatsapp\.net|c\.us)$/.exec(
    value,
  );
  if (phone) return { phoneNumber: "+" + phone[1] };
  if (/^[A-Z]{2}\.[A-Za-z0-9]{1,128}$/.test(value)) return { bsuid: value };
  throw new TypeError(
    "Use a Polymorfa conversation ID, E.164 number, phone JID or BSUID",
  );
}

function retryDelay(value: string | null) {
  if (!value) return;
  const delay = /^\d+$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - Date.now();
  return Number.isFinite(delay) ? Math.max(delay, 0) : undefined;
}

export function createMessagingClient({
  apiKey,
  connection,
  region,
  fetch: request = fetch,
  timeoutMs = 15000,
}: MessagingOptions) {
  if (region !== "eu" && region !== "br")
    throw new TypeError("Set region to eu or br");
  if (!apiKey?.trim() || /[\r\n]/.test(apiKey))
    throw new TypeError("Missing or invalid apiKey");
  if (!connection?.trim() || /^\.{1,2}$/.test(connection))
    throw new TypeError("Invalid connection");
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 2147483647
  )
    throw new RangeError("Invalid timeoutMs");
  const base = hosts[region] + "/messaging/" + encodeURIComponent(connection);

  return async function call<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown,
    key?: string,
  ) {
    const headers: Record<string, string> = {
      Authorization: "Bearer " + apiKey,
      "Polymorfa-Version": "2026-09-22",
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (method !== "GET") {
      const id = key ?? randomUUID();
      if (!/^[\x21-\x7e]{1,255}$/.test(id))
        throw new TypeError("Invalid idempotency key");
      headers["Idempotency-Key"] = id;
    }
    const res = await request(base + path, {
      method,
      headers,
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const result = await res.json().catch((error: unknown) => {
      if (!(error instanceof SyntaxError)) throw error;
      return null;
    });
    if (!res.ok || result?.success !== true) {
      const error = result?.error;
      const code =
        typeof error?.code === "string" &&
        /^[a-z0-9_]{1,100}$/i.test(error.code)
          ? error.code
          : res.ok
            ? "invalid_response"
            : "http_error";
      throw new MessagingError(
        res.status,
        code,
        retryDelay(res.headers.get("retry-after")),
        error?.request_id,
      );
    }
    return result as { data: T; nextCursor?: string | null };
  };
}
