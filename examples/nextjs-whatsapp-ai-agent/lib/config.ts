import { responder } from "./responder";
const hosts = {
  eu: "https://eu.messaging.polymorfa.com",
  br: "https://br.messaging.polymorfa.com",
};
export type Env = Record<string, string | undefined>;
export function configuration(env: Env) {
  const region = env.POLYMORFA_REGION?.trim();
  const host = region === "eu" || region === "br" ? hosts[region] : undefined;
  const connection = env.POLYMORFA_CONNECTION_ID?.trim();
  const key = env.POLYMORFA_API_KEY?.trim();
  const secret = env.POLYMORFA_WEBHOOK_SECRET?.trim();
  const bot = responder(env);
  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  const local = env.NODE_ENV === "development" && !env.VERCEL;
  const redis =
    url && URL.parse(url)?.protocol === "https:" && token
      ? { url, token }
      : undefined;
  const memory = local && !url && !token;
  const validConnection = !!connection && !/^\.{1,2}$/.test(connection);
  const messaging =
    host && validConnection && key && !/[\r\n]/.test(key)
      ? {
          connection,
          region: region as "eu" | "br",
          key,
          base: host + "/messaging/" + encodeURIComponent(connection),
          headers: {
            Authorization: "Bearer " + key,
            "Polymorfa-Version": "2026-09-22",
          },
        }
      : undefined;
  const checks = {
    POLYMORFA_REGION: !!host,
    POLYMORFA_CONNECTION_ID: validConnection,
    POLYMORFA_API_KEY: !!key && !/[\r\n]/.test(key),
    POLYMORFA_WEBHOOK_SECRET: !!secret,
    ...bot.checks,
    UPSTASH_REDIS_REST_URL: !!url && URL.parse(url)?.protocol === "https:",
    UPSTASH_REDIS_REST_TOKEN: !!token,
  };
  return {
    checks,
    local,
    messaging,
    secret,
    generate: bot.generate,
    redis,
    memory,
    host,
  };
}
export type Config = ReturnType<typeof configuration>;
export type Messaging = NonNullable<Config["messaging"]>;
