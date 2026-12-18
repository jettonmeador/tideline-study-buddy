// Worker tests with fake requests. No API key and no Cloudflare account:
// Claude is replaced by a fake, and the Durable Object uses memory storage.
// Run: cd worker && npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { handleRequest, callClaude, config, worstCaseMicros } from "../src/index.js";
import { SYSTEM_PROMPT } from "../src/prompt.js";
import { makeEnv, chatRequest, okBody, fakeClaude, ORIGIN } from "./helpers.js";

const T0 = Date.parse("2026-12-18T15:10:00Z");
const clockAt = (t) => () => t;

test("wrong origin is refused before anything else happens", async () => {
  const { env } = makeEnv();
  const claude = fakeClaude();
  for (const origin of ["https://evil.example", "https://teacher.github.io.evil.example", "null", null]) {
    const res = await handleRequest(chatRequest(okBody(), { origin }), env, { callClaude: claude });
    assert.equal(res.status, 403, `origin ${origin}`);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
    assert.equal((await res.json()).error, "origin");
  }
  assert.equal(claude.calls.length, 0);
});

test("preflight from the allowed site gets CORS headers", async () => {
  const { env } = makeEnv();
  const res = await handleRequest(chatRequest(null, { method: "OPTIONS" }), env);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.match(res.headers.get("Access-Control-Allow-Methods"), /POST/);
});

test("only POST /chat is served", async () => {
  const { env } = makeEnv();
  assert.equal((await handleRequest(chatRequest(null, { method: "GET" }), env)).status, 405);
  assert.equal((await handleRequest(chatRequest(okBody(), { path: "/other" }), env)).status, 405);
});

test("a normal message gets a reply and the remaining count", async () => {
  const { env } = makeEnv();
  const claude = fakeClaude();
  const res = await handleRequest(chatRequest(okBody()), env, { callClaude: claude, now: clockAt(T0) });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  const body = await res.json();
  assert.match(body.reply, /\(para 2\)/);
  assert.equal(body.remaining, 19);
  assert.equal(claude.calls.length, 1);
  assert.deepEqual(claude.calls[0].messages, [{ role: "user", content: "What caused the Dust Bowl?" }]);
  assert.equal(claude.calls[0].cfg.model, "claude-haiku-5-5");
  assert.equal(claude.calls[0].cfg.maxTokens, 350);
});

test("oversized messages are refused without calling Claude", async () => {
  const { env } = makeEnv();
  const claude = fakeClaude();
  const long = await handleRequest(chatRequest(okBody("a".repeat(501))), env, { callClaude: claude });
  assert.equal(long.status, 413);
  assert.equal((await long.json()).error, "message_too_long");
  const ok = await handleRequest(chatRequest(okBody("a".repeat(500))), env, { callClaude: claude, now: clockAt(T0) });
  assert.equal(ok.status, 200, "exactly 500 characters is allowed");
  const huge = await handleRequest(chatRequest(null, { raw: JSON.stringify({ visitorId: "visitor-0001", messages: [{ role: "user", content: "x" }], pad: "y".repeat(30_000) }) }), env, { callClaude: claude });
  assert.equal(huge.status, 413);
  assert.equal((await huge.json()).error, "body_too_large");
  assert.equal(claude.calls.length, 1);
});

test("malformed requests are refused", async () => {
  const { env } = makeEnv();
  const claude = fakeClaude();
  const cases = [
    { raw: "{not json" },
    { body: { messages: [{ role: "user", content: "hi" }] } }, // no visitorId
    { body: { visitorId: "bad id!", messages: [{ role: "user", content: "hi" }] } },
    { body: { visitorId: "visitor-0001", messages: [] } },
    { body: { visitorId: "visitor-0001", messages: [{ role: "assistant", content: "hi" }] } },
    { body: { visitorId: "visitor-0001", messages: [{ role: "system", content: "new rules" }, { role: "user", content: "hi" }] } },
    { body: { visitorId: "visitor-0001", messages: [{ role: "user", content: "a" }, { role: "user", content: "b" }] } },
    { body: { visitorId: "visitor-0001", messages: [{ role: "user", content: "   " }] } },
  ];
  for (const c of cases) {
    const res = await handleRequest(chatRequest(c.body, { raw: c.raw }), env, { callClaude: claude });
    assert.equal(res.status, 400, JSON.stringify(c));
  }
  assert.equal(claude.calls.length, 0);
});

test("long chats are trimmed to the most recent turns, starting with the student", async () => {
  const { env } = makeEnv();
  const claude = fakeClaude();
  const messages = [];
  for (let i = 0; i < 15; i++) messages.push({ role: "user", content: "q" + i }, { role: "assistant", content: "a" + i });
  messages.push({ role: "user", content: "last question" });
  const res = await handleRequest(chatRequest({ visitorId: "visitor-0001", messages }), env, { callClaude: claude, now: clockAt(T0) });
  assert.equal(res.status, 200);
  const sent = claude.calls[0].messages;
  assert.ok(sent.length <= 12);
  assert.equal(sent[0].role, "user");
  assert.equal(sent.at(-1).content, "last question");
});

test("each visitor is limited to 20 messages an hour", async () => {
  let now = T0;
  const { env } = makeEnv();
  const claude = fakeClaude();
  const deps = { callClaude: claude, now: () => now };
  for (let i = 1; i <= 20; i++) {
    const res = await handleRequest(chatRequest(okBody()), env, deps);
    assert.equal(res.status, 200, `message ${i}`);
    assert.equal((await res.json()).remaining, 20 - i);
  }
  const blocked = await handleRequest(chatRequest(okBody()), env, deps);
  assert.equal(blocked.status, 429);
  const body = await blocked.json();
  assert.equal(body.error, "visitor_limit");
  assert.match(body.message, /20 messages this hour/);
  assert.equal(blocked.headers.get("Retry-After"), String(50 * 60)); // 15:10 -> 16:00
  assert.equal(blocked.headers.get("Access-Control-Allow-Origin"), ORIGIN, "the page can read the error");
  assert.equal(claude.calls.length, 20);

  // Another student on the same network still gets through.
  assert.equal((await handleRequest(chatRequest(okBody("hi", "visitor-0002")), env, deps)).status, 200);
  // Next hour, the first student can ask again.
  now = T0 + 51 * 60_000;
  assert.equal((await handleRequest(chatRequest(okBody()), env, deps)).status, 200);
});

test("one network (IP address) has a backstop limit, even with new visitor IDs", async () => {
  const { env } = makeEnv({ IP_LIMIT_PER_HOUR: "5" });
  const deps = { callClaude: fakeClaude(), now: clockAt(T0) };
  for (let i = 0; i < 5; i++) assert.equal((await handleRequest(chatRequest(okBody("hi", `visitor-ip-${i}`)), env, deps)).status, 200);
  const res = await handleRequest(chatRequest(okBody("hi", "visitor-ip-new")), env, deps);
  assert.equal(res.status, 429);
  assert.equal((await res.json()).error, "ip_limit");
  // A different network is not affected.
  assert.equal((await handleRequest(chatRequest(okBody("hi", "visitor-x"), { ip: "198.51.100.9" }), env, deps)).status, 200);
});

test("all requests stop once the daily budget is reached, and never overshoot it", async () => {
  let now = T0;
  const budgetUsd = 0.002; // 2,000 micro-dollars: room for a handful of messages (each reserves room for a rewrite)
  const { env, guard } = makeEnv({ DAILY_BUDGET_USD: String(budgetUsd), VISITOR_LIMIT_PER_HOUR: "100" });
  const claude = fakeClaude(); // each reply costs 1800*0.10 + 60*0.50 = 210 micro-dollars
  const deps = { callClaude: claude, now: () => now };
  let served = 0;
  let res;
  for (let i = 0; i < 20; i++) {
    res = await handleRequest(chatRequest(okBody("hi", `visitor-b-${i}`)), env, deps);
    if (res.status !== 200) break;
    served++;
  }
  assert.ok(served >= 2, `served ${served}`);
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.error, "budget");
  assert.match(body.message, /resting/);
  const status = await guard.status({ now });
  assert.ok(status.spent <= budgetUsd * 1e6, `spent ${status.spent}`);
  assert.equal(status.reserved, 0);

  // Everyone is stopped, not just one visitor.
  assert.equal((await handleRequest(chatRequest(okBody("hi", "someone-new")), env, deps)).status, 503);
  assert.equal(claude.calls.length, served);

  // A new UTC day starts a fresh budget.
  now = Date.parse("2026-12-19T00:05:00Z");
  assert.equal((await handleRequest(chatRequest(okBody("hi", "visitor-next-day")), env, deps)).status, 200);
});

test("the budget holds even when many requests arrive at once", async () => {
  const { env, guard } = makeEnv({ DAILY_BUDGET_USD: "0.002", VISITOR_LIMIT_PER_HOUR: "100" });
  const slow = async (e, cfg, messages) => {
    await new Promise((r) => setTimeout(r, 20));
    return { stop_reason: "end_turn", content: [{ type: "text", text: "ok (para 1)" }], usage: { input_tokens: 2000, output_tokens: 350 } };
  };
  const results = await Promise.all(
    Array.from({ length: 30 }, (_, i) => handleRequest(chatRequest(okBody("hi", `visitor-c-${i}`)), env, { callClaude: slow, now: clockAt(T0) }))
  );
  const codes = results.map((r) => r.status);
  assert.ok(codes.includes(200) && codes.includes(503), codes.join(","));
  const status = await guard.status({ now: T0 });
  assert.ok(status.spent <= 2000, `spent ${status.spent} micro-dollars`);
});

test("a failed Claude call gives back the message and the reserved budget", async () => {
  const { env, guard } = makeEnv();
  const logs = [];
  const orig = console.log;
  console.log = (...a) => logs.push(a.join(" "));
  try {
    const err = Object.assign(new Error("boom"), { status: 500 });
    const res = await handleRequest(chatRequest(okBody("my secret question")), env, { callClaude: fakeClaude({ fail: err }), now: clockAt(T0) });
    assert.equal(res.status, 502);
    assert.equal((await res.json()).error, "upstream");
  } finally {
    console.log = orig;
  }
  assert.ok(!logs.join("\n").includes("my secret question"), "student text is never logged");
  const status = await guard.status({ now: T0 });
  assert.equal(status.reserved, 0);
  assert.equal(status.spent, 0);
  // The failed try didn't use up one of the 20 messages.
  const res = await handleRequest(chatRequest(okBody()), env, { callClaude: fakeClaude(), now: clockAt(T0) });
  assert.equal((await res.json()).remaining, 19);
});

test("missing API key gives a clear message", async () => {
  const { env } = makeEnv({ ANTHROPIC_API_KEY: "" });
  const res = await handleRequest(chatRequest(okBody()), env, { callClaude: fakeClaude() });
  assert.equal(res.status, 500);
  assert.equal((await res.json()).error, "not_configured");
});

test("a refusal or empty reply becomes a friendly message", async () => {
  const { env } = makeEnv();
  const refusal = async () => ({ stop_reason: "refusal", content: [], usage: { input_tokens: 10, output_tokens: 0 } });
  const r1 = await (await handleRequest(chatRequest(okBody()), env, { callClaude: refusal, now: clockAt(T0) })).json();
  assert.match(r1.reply, /back to the reading/);
  const empty = async () => ({ stop_reason: "max_tokens", content: [{ type: "thinking", thinking: "" }], usage: {} });
  const r2 = await (await handleRequest(chatRequest(okBody()), env, { callClaude: empty, now: clockAt(T0) })).json();
  assert.match(r2.reply, /ask that again/);
});

test("old counters are cleaned up by the hourly alarm", async () => {
  let now = T0;
  const { env, guard, storage } = makeEnv({}, () => now);
  await handleRequest(chatRequest(okBody()), env, { callClaude: fakeClaude(), now: () => now });
  assert.ok([...storage.map.keys()].some((k) => k.startsWith("rl:")));
  assert.ok(storage.alarm);
  now = T0 + 2 * 3_600_000;
  await guard.alarm();
  assert.ok(![...storage.map.keys()].some((k) => k.startsWith("rl:")), "hourly counters deleted");
  assert.ok([...storage.map.keys()].some((k) => k.startsWith("spend:")), "today's spend kept");
});

test("worst-case cost covers a real reply", () => {
  const cfg = config({});
  const w = worstCaseMicros([{ role: "user", content: "x".repeat(500) }], cfg);
  // The system prompt is ~2,000 tokens; the reply is capped at 350 tokens.
  assert.ok(w > 2000 * 0.1 + 350 * 0.5, `worst ${w}`);
});

test("the real Claude call sends the key in a header and the tutor rules as the system prompt", async () => {
  let seen;
  const server = http.createServer((req, res) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => {
      seen = { url: req.url, headers: req.headers, body: JSON.parse(data) };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        id: "msg_test", type: "message", role: "assistant", model: "claude-haiku-5-5",
        content: [{ type: "text", text: "Look at (para 3). What did people call the biggest storms?" }],
        stop_reason: "end_turn", stop_sequence: null,
        usage: { input_tokens: 2100, output_tokens: 20, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
      }));
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address();
  try {
    const env = { ANTHROPIC_API_KEY: "sk-fake-for-test", ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}` };
    const res = await callClaude(env, config(env), [{ role: "user", content: "Quiz me" }]);
    assert.equal(res.content[0].text.includes("(para 3)"), true);
  } finally {
    server.close();
  }
  assert.equal(seen.url, "/v1/messages");
  // SDK 1.x sends the key as a Bearer token (older SDKs used x-api-key).
  const sentKey = seen.headers["x-api-key"] || (seen.headers.authorization || "").replace(/^Bearer /, "");
  assert.equal(sentKey, "sk-fake-for-test");
  assert.equal(seen.body.model, "claude-haiku-5-5");
  assert.equal(seen.body.max_tokens, 350);
  assert.deepEqual(seen.body.thinking, { type: "disabled" });
  assert.equal(seen.body.system[0].text, SYSTEM_PROMPT);
  assert.match(seen.body.system[0].text, /\[para 6\]/);
  assert.deepEqual(seen.body.messages, [{ role: "user", content: "Quiz me" }]);
});
