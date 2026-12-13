import type { Messaging } from "./config";

export async function sendText(
  client: Messaging,
  id: string,
  text: string,
  key: string,
  signal: AbortSignal,
) {
  const response = await fetch(client.base + "/messages/send", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    headers: {
      ...client.headers,
      "Content-Type": "application/json",
      "Idempotency-Key": key,
    },
    body: JSON.stringify({ conversation: { id }, content: { text } }),
  });
  if (!response.ok) throw new Error("Message delivery failed");
  const result = await response.json();
  if (
    result?.success !== true ||
    typeof result.data?.id !== "string" ||
    !result.data.id
  )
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
