import { MessagingClient } from "@polymorfa/sdk";
import type { Messaging } from "./config";

export async function sendText(
  client: Messaging,
  id: string,
  text: string,
  key: string,
  signal: AbortSignal,
) {
  const sdk = new MessagingClient({
    credential: {
      type: client.key.startsWith("pmfa_pt_") ? "projectToken" : "apiKey",
      value: client.key,
    },
    region: client.region,
  });
  const response = await sdk.messages.send(
    client.connection,
    {
      conversation: { id },
      content: { text },
    },
    { idempotencyKey: key, signal, timeoutMs: 8000, maxNetworkRetries: 0 },
  );
  if (response.data.success !== true || !response.data.data?.id)
    throw new Error("Missing send receipt");
}

export async function health(client: Messaging | undefined) {
  if (!client) return "Setup needed";
  try {
    const res = await fetch(client.base + "/profile", {
      headers: client.headers,
      redirect: "error",
      signal: AbortSignal.timeout(3500),
      cache: "no-store",
    });
    if ([401, 403].includes(res.status)) return "Check key and profile access";
    if (res.status === 404) return "Check connection and region";
    if (res.status === 429) return "Rate limited";
    if (res.ok && (await res.json())?.success === true)
      return "Profile reachable";
  } catch {
    /* Never include an upstream error or response body in the public page. */
  }
  return "Profile unavailable";
}
