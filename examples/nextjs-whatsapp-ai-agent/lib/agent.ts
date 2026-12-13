import { generateText, isStepCount, tool, type LanguageModel } from "ai";
import { z } from "zod";

export async function reply(
  model: LanguageModel,
  prompt: string,
  signal: AbortSignal,
) {
  const result = await generateText({
    model,
    prompt,
    abortSignal: signal,
    maxRetries: 0,
    maxOutputTokens: 500,
    stopWhen: isStepCount(3),
    system:
      "You are a helpful WhatsApp assistant. Reply briefly in the user’s language. Use localTime for current times and dates. Ask for a city when the time zone is unclear. Never claim to have taken external actions.",
    tools: {
      localTime: tool({
        description:
          "Read the current date and time in an IANA time zone, for example Asia/Beirut.",
        inputSchema: z.object({ timeZone: z.string().min(1).max(80) }),
        execute: async ({ timeZone }) => {
          try {
            const time = new Intl.DateTimeFormat("en-GB", {
              dateStyle: "full",
              timeStyle: "long",
              timeZone,
            }).format(new Date());
            return { timeZone, time };
          } catch {
            return { error: "Unknown time zone. Ask the user for a city." };
          }
        },
      }),
    },
  });
  const text = result.text.trim();
  if (!text) throw new Error("No answer generated");
  return text;
}
