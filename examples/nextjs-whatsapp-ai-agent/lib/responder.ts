import { createOpenAI } from "@ai-sdk/openai";
import { reply } from "./agent";
import type { Env } from "./config";

export const title = "WhatsApp AI agent";
export const stack = "Next.js + Vercel AI SDK";
export const example =
  "From another number, ask “What time is it in Beirut?” The agent can check the clock before it replies.";

export function responder(env: Env) {
  const apiKey = env.OPENAI_API_KEY?.trim();
  const model = env.OPENAI_MODEL?.trim() || "gpt-4.1-mini";
  const provider = apiKey ? createOpenAI({ apiKey }) : undefined;
  return {
    checks: { OPENAI_API_KEY: !!apiKey },
    generate: provider
      ? (prompt: string, signal: AbortSignal) =>
          reply(provider(model), prompt, signal)
      : undefined,
  };
}
