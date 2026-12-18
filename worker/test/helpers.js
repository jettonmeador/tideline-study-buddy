// Test helpers: an in-memory stand-in for Durable Object storage, and a fake
// Worker env. No Cloudflare account and no API key needed.
import { Guard } from "../src/index.js";

export class MemoryStorage {
  constructor() { this.map = new Map(); this.alarm = null; }
  async get(k) { return Array.isArray(k) ? new Map(k.map((x) => [x, this.map.get(x)])) : structuredClone(this.map.get(k)); }
  async put(k, v) {
    if (typeof k === "object") for (const [kk, vv] of Object.entries(k)) this.map.set(kk, structuredClone(vv));
    else this.map.set(k, structuredClone(v));
  }
  async delete(k) { for (const x of [].concat(k)) this.map.delete(x); }
  async list({ prefix = "" } = {}) {
    return new Map([...this.map].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  async getAlarm() { return this.alarm; }
  async setAlarm(t) { this.alarm = t; }
}

export function makeEnv(overrides = {}, clock) {
  const storage = new MemoryStorage();
  const env = {
    ALLOWED_ORIGINS: "https://teacher.github.io",
    ANTHROPIC_API_KEY: "test-key-not-real",
    ...overrides,
  };
  const guard = new Guard({ storage }, env, clock);
  // A real Durable Object handles one request at a time while it touches
  // storage ("input gates"). This queue gives the fake the same behavior.
  let queue = Promise.resolve();
  env.GUARD = {
    idFromName: (n) => n,
    get: () => ({
      fetch: (url, init) => {
        const run = queue.then(() => guard.fetch(new Request(url, init)));
        queue = run.catch(() => {});
        return run;
      },
    }),
  };
  return { env, guard, storage };
}

export const ORIGIN = "https://teacher.github.io";

export function chatRequest(body, { origin = ORIGIN, ip = "203.0.113.7", method = "POST", path = "/chat", raw } = {}) {
  const headers = { "Content-Type": "application/json", "CF-Connecting-IP": ip };
  if (origin) headers.Origin = origin;
  return new Request("https://worker.example" + path, {
    method,
    headers,
    body: method === "GET" || method === "OPTIONS" ? undefined : raw ?? JSON.stringify(body),
  });
}

export const okBody = (text = "What caused the Dust Bowl?", visitorId = "visitor-0001") => ({
  visitorId,
  messages: [{ role: "user", content: text }],
});

/** A fake Claude that answers like the real API, with token usage. */
export function fakeClaude({ reply = "Good question. Look at (para 2). What did farmers plow up?", usage, fail } = {}) {
  const calls = [];
  const fn = async (env, cfg, messages) => {
    calls.push({ cfg, messages });
    if (fail) throw fail;
    return {
      stop_reason: "end_turn",
      content: [{ type: "text", text: reply }],
      usage: usage || { input_tokens: 1800, output_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    };
  };
  fn.calls = calls;
  return fn;
}
