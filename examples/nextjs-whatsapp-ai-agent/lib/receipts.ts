import { randomUUID } from "node:crypto";
import { Redis } from "@upstash/redis";

export interface Store {
  get(key: string): Promise<string | null>;
  replace(key: string, previous: string | null, next: string): Promise<boolean>;
}

const retention = 7 * 86400;
// Compare an exact snapshot so an expired worker cannot overwrite a later owner.
export const compareAndSet = `
local current = redis.call("GET", KEYS[1]) or ""
if current ~= ARGV[1] then return 0 end
redis.call("SET", KEYS[1], ARGV[2], "EX", ARGV[3])
return 1`;

export function redisStore(options: { url: string; token: string }): Store {
  const redis = new Redis({
    ...options,
    automaticDeserialization: false,
    retry: false,
    signal: () => AbortSignal.timeout(3000),
  });
  return {
    get: (key) => redis.get<string>(key),
    async replace(key, previous, next) {
      const result = await redis.eval(
        compareAndSet,
        [key],
        [previous ?? "", next, retention],
      );
      return Number(result) === 1;
    },
  };
}

export function memoryStore(): Store {
  const data = new Map<string, { value: string; expires: number }>();
  function get(key: string) {
    const row = data.get(key);
    if (row && row.expires > Date.now()) return row.value;
    data.delete(key);
    return null;
  }
  return {
    async get(key) {
      return get(key);
    },
    async replace(key, previous, next) {
      if (get(key) !== previous) return false;
      if (data.size >= 5000 && !data.has(key)) {
        for (const id of data.keys()) get(id);
        if (data.size >= 5000)
          throw new Error("Local receipt capacity reached");
      }
      data.set(key, { value: next, expires: Date.now() + retention * 1000 });
      return true;
    },
  };
}

type Pending = {
  owner?: string;
  until?: number;
  draft?: { text: string; created: number };
};
export async function deliverOnce(
  store: Store,
  key: string,
  generate: () => Promise<string>,
  send: (text: string) => Promise<void>,
) {
  let current = await store.get(key);
  if (current === "done") return "duplicate";
  const state: Pending = current ? JSON.parse(current) : {};
  if (state.until && state.until > Date.now()) return "busy";
  const lease = { ...state, owner: randomUUID(), until: Date.now() + 90000 };
  async function commit(value: string) {
    if (!(await store.replace(key, current, value)))
      throw new Error("Lost delivery lease");
    current = value;
  }
  await commit(JSON.stringify(lease));
  try {
    if (!lease.draft) {
      lease.draft = { text: await generate(), created: Date.now() };
      await commit(JSON.stringify(lease));
    }
    // The API's write receipt lasts an hour. Ambiguous older sends need reconciliation.
    if (Date.now() - lease.draft.created >= 55 * 60000) return "review";
    await send(lease.draft.text);
    await commit("done");
    return "sent";
  } finally {
    if (current !== "done")
      await store.replace(key, current, JSON.stringify({ draft: lease.draft }));
  }
}
