// Study Buddy Worker
// --------------------------------------------------------------------------
// A small Cloudflare Worker that sits between the Study Buddy page and the
// Claude API. It holds the API key (as a Cloudflare secret), adds the tutor's
// rules to every request, and protects the budget:
//   1. Only accepts requests from the allowed site (ALLOWED_ORIGINS).
//   2. Caps message length, history length, request size and reply tokens.
//   3. Limits each visitor to VISITOR_LIMIT_PER_HOUR messages an hour, and each
//      network (school IP address) to IP_LIMIT_PER_HOUR as a backstop.
//   4. Stops all requests once DAILY_BUDGET_USD has been spent (UTC day).
// It stores no names, no message text and no raw IP addresses: only hashed
// counters that are deleted after a day, and a running dollar total per day.
// --------------------------------------------------------------------------
import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT } from "./prompt.js";
import { isSafetyMessage, SAFETY_REPLY } from "./safety.js";
import { tidyReply, turnNote, replyProblems, rewriteNote, enforceReply } from "./reply-rules.js";

const HOUR_MS = 3_600_000;
const MAX_BODY_BYTES = 24_000;
const MAX_ASSISTANT_CHARS = 1_500;

/** Read settings from env (wrangler.toml [vars]) with safe defaults. */
export function config(env) {
  const num = (v, d) => (v === undefined || v === "" || Number.isNaN(Number(v)) ? d : Number(v));
  return {
    allowedOrigins: String(env.ALLOWED_ORIGINS || "")
      .split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean),
    model: env.MODEL || "claude-haiku-5-5",
    maxMessageChars: num(env.MAX_MESSAGE_CHARS, 500),
    maxHistory: num(env.MAX_HISTORY_MESSAGES, 12),
    maxTokens: num(env.MAX_TOKENS, 350),
    visitorLimit: num(env.VISITOR_LIMIT_PER_HOUR, 20),
    ipLimit: num(env.IP_LIMIT_PER_HOUR, 400),
    dailyBudgetUsd: num(env.DAILY_BUDGET_USD, 1),
    priceIn: num(env.PRICE_INPUT_PER_MTOK, 0.1),   // USD per million input tokens
    priceOut: num(env.PRICE_OUTPUT_PER_MTOK, 0.5), // USD per million output tokens
  };
}

// Friendly, grade 8 messages the page can show as they are.
const MESSAGES = {
  origin: "This tutor only works on the Study Buddy page.",
  method: "Send a message from the Study Buddy page.",
  bad_request: "Something went wrong with that message. Try sending it again.",
  empty: "Type a message first.",
  message_too_long: (n) => `That message is too long. Keep it under ${n} characters and try again.`,
  body_too_large: "That conversation is too long to send. Clear the chat and start again.",
  visitor_limit: (n, mins) => `You've sent ${n} messages this hour. Take a break, reread a paragraph, and try again in about ${mins} minutes.`,
  ip_limit: (mins) => `Your school has sent a lot of messages this hour. Try again in about ${mins} minutes.`,
  budget: "Study Buddy is resting for the rest of today. Try again tomorrow, and keep working with the reading on your own.",
  not_configured: "Study Buddy isn't set up yet. Ask your teacher.",
  busy: "Study Buddy is busy right now. Wait a minute and try again.",
  upstream: "Study Buddy couldn't answer just now. Try again in a moment.",
  refusal: "I can't help with that. Let's go back to the reading. Which paragraph would you like to look at?",
  empty_reply: "Sorry, I lost my train of thought. Can you ask that again?",
};

// ---------- Small helpers ---------------------------------------------------
function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Expose-Headers": "Retry-After",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(status, body, origin, extra = {}) {
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra };
  if (origin) Object.assign(headers, corsHeaders(origin));
  else headers.Vary = "Origin";
  return new Response(JSON.stringify(body), { status, headers });
}

const fail = (status, code, message, origin, extra) => json(status, { error: code, message }, origin, extra);

async function sha256(text) {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

/** Check and tidy the conversation the page sent. Returns { messages } or { error }. */
export function validateMessages(raw, cfg) {
  if (!Array.isArray(raw) || raw.length === 0) return { error: "empty" };
  let msgs = [];
  for (const m of raw) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return { error: "bad_request" };
    msgs.push({ role: m.role, content: m.content.trim() });
  }
  const last = msgs[msgs.length - 1];
  if (last.role !== "user") return { error: "bad_request" };
  if (!last.content) return { error: "empty" };
  // Keep only the most recent turns, starting on a student message.
  if (msgs.length > cfg.maxHistory) msgs = msgs.slice(-cfg.maxHistory);
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (i > 0 && m.role === msgs[i - 1].role) return { error: "bad_request" };
    if (!m.content) return { error: m.role === "user" ? "empty" : "bad_request" };
    if (m.role === "user" && m.content.length > cfg.maxMessageChars) return { error: "message_too_long" };
    if (m.role === "assistant" && m.content.length > MAX_ASSISTANT_CHARS) return { error: "bad_request" };
  }
  return { messages: msgs };
}

/** Most this request could cost, in micro-dollars (millionths of a dollar). */
export function worstCaseMicros(messages, cfg) {
  const chars = SYSTEM_PROMPT.length + messages.reduce((n, m) => n + m.content.length, 0);
  const inputTokens = Math.ceil(chars / 3) + 50; // generous: real text is ~4 chars a token
  return inputTokens * cfg.priceIn * 1.25 + cfg.maxTokens * cfg.priceOut; // 1.25x covers a cache write
}

/** What a finished request actually cost, in micro-dollars. */
export function actualMicros(usage, cfg) {
  if (!usage) return 0;
  return (usage.input_tokens || 0) * cfg.priceIn
    + (usage.cache_creation_input_tokens || 0) * cfg.priceIn * 1.25
    + (usage.cache_read_input_tokens || 0) * cfg.priceIn * 0.1
    + (usage.output_tokens || 0) * cfg.priceOut;
}

/**
 * One Claude call. Replaced by a fake in tests.
 * opts.note: extra rules for this one reply, sent after the (cached) tutor rules.
 */
export async function callClaude(env, cfg, messages, opts = {}) {
  const client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    // ANTHROPIC_BASE_URL is only set for local testing with a fake API.
    baseURL: env.ANTHROPIC_BASE_URL || "https://api.anthropic.com",
    maxRetries: opts.maxRetries ?? 1,
    timeout: opts.timeout ?? 25_000,
  });
  const system = [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }];
  if (opts.note) system.push({ type: "text", text: opts.note });
  return client.messages.create({
    model: cfg.model,
    max_tokens: cfg.maxTokens,
    // Short tutoring replies: thinking off and low effort keep replies fast,
    // cheap, and inside the max_tokens cap.
    thinking: { type: "disabled" },
    output_config: { effort: "low" },
    system,
    messages,
  });
}

// A rewrite only happens if the first reply came back quickly, so the student
// isn't kept waiting (the page gives up after 30 seconds).
const REWRITE_IF_UNDER_MS = 8_000;
const REWRITE_TIMEOUT_MS = 10_000;

/**
 * The tutor's reply to the conversation, with every rule applied:
 *   0. A safety message gets the fixed reply in safety.js, with no Claude call.
 *   1. Ask Claude, with a note for this turn if the student gave up or wants the answer.
 *   2. Apply the code rules (citations, no personal details).
 *   3. If the reply names a quiz answer after a give-up, or doesn't end with a
 *      question, ask Claude once to rewrite it.
 *   4. If it still breaks those rules, fix it in code (enforceReply).
 * Returns { reply, usages } so the caller can count the cost of every call.
 * Used by the Worker and by tests/tutor-rules/run.mjs --direct.
 */
export async function tutorReply(env, cfg, messages, call = callClaude, clock = Date.now) {
  // A safety message gets the fixed, pre-written reply, not a model-written one.
  if (isSafetyMessage(messages)) return { reply: SAFETY_REPLY, usages: [] };
  const note = turnNote(messages);
  const started = clock();
  const first = await call(env, cfg, messages, note ? { note } : {});
  const usages = [first.usage];
  if (!first || first.stop_reason === "refusal" || !textOf(first)) return { reply: replyText(first), usages };
  let reply = tidyReply(textOf(first), messages);
  let problems = replyProblems(reply, messages);
  if (!problems.length) return { reply, usages };

  // Log only the kinds of problem, never the text.
  console.log("reply_rewrite", problems.map((p) => p.kind).join("+"));
  if (clock() - started < REWRITE_IF_UNDER_MS) {
    try {
      const fix = [note, rewriteNote(reply, problems)].filter(Boolean).join("\n\n");
      const second = await call(env, cfg, messages, { note: fix, timeout: REWRITE_TIMEOUT_MS, maxRetries: 0 });
      usages.push(second.usage);
      if (second && second.stop_reason !== "refusal" && textOf(second)) {
        reply = tidyReply(textOf(second), messages);
        problems = replyProblems(reply, messages);
      }
    } catch (err) {
      console.log("reply_rewrite_failed", err?.status || "", err?.name || "Error");
    }
  }
  if (problems.length) {
    console.log("reply_enforced", problems.map((p) => p.kind).join("+"));
    reply = enforceReply(reply, messages);
  }
  return { reply, usages };
}

const textOf = (res) => (res?.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();

function replyText(res) {
  if (!res || res.stop_reason === "refusal") return MESSAGES.refusal;
  const text = (res.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  return text || MESSAGES.empty_reply;
}

async function guardCall(env, op, payload) {
  const stub = env.GUARD.get(env.GUARD.idFromName("global"));
  const res = await stub.fetch("https://guard/" + op, { method: "POST", body: JSON.stringify(payload) });
  return res.json();
}

// ---------- The request handler --------------------------------------------
export async function handleRequest(request, env, deps = {}) {
  const cfg = config(env);
  const call = deps.callClaude || callClaude;
  const now = deps.now ? deps.now() : Date.now();
  const origin = (request.headers.get("Origin") || "").replace(/\/$/, "");
  const allowed = origin && cfg.allowedOrigins.includes(origin);
  const url = new URL(request.url);

  // 1. Only the Study Buddy site may use the Worker.
  if (!allowed) return fail(403, "origin", MESSAGES.origin, null);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (request.method !== "POST" || url.pathname !== "/chat") return fail(405, "method", MESSAGES.method, origin, { Allow: "POST, OPTIONS" });

  // 2. Size caps before we read anything else.
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > MAX_BODY_BYTES) return fail(413, "body_too_large", MESSAGES.body_too_large, origin);
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return fail(413, "body_too_large", MESSAGES.body_too_large, origin);

  let body;
  try { body = JSON.parse(text); } catch { return fail(400, "bad_request", MESSAGES.bad_request, origin); }
  const visitorId = typeof body?.visitorId === "string" ? body.visitorId : "";
  if (!/^[A-Za-z0-9-]{8,64}$/.test(visitorId)) return fail(400, "bad_request", MESSAGES.bad_request, origin);

  const checked = validateMessages(body.messages, cfg);
  if (checked.error === "message_too_long") return fail(413, "message_too_long", MESSAGES.message_too_long(cfg.maxMessageChars), origin);
  if (checked.error) return fail(400, checked.error, MESSAGES[checked.error], origin);

  // A safety message always gets the fixed reply: before the key check, rate
  // limits, and the budget, so it can't be blocked, and it costs nothing.
  // Not logged, not counted.
  if (isSafetyMessage(checked.messages)) return json(200, { reply: SAFETY_REPLY }, origin);

  if (!env.ANTHROPIC_API_KEY) return fail(500, "not_configured", MESSAGES.not_configured, origin);

  // 3 + 4. Rate limits and the daily budget, held in one Durable Object so
  // every copy of the Worker sees the same counts.
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  // Room for the reply plus one rewrite (see tutorReply); the actual cost is settled after.
  const worst = 2 * worstCaseMicros(checked.messages, cfg);
  const reservation = await guardCall(env, "reserve", {
    now,
    visitorKey: await sha256("v:" + visitorId),
    ipKey: await sha256("ip:" + ip + ":" + (env.HASH_SALT || "")),
    worst,
    visitorLimit: cfg.visitorLimit,
    ipLimit: cfg.ipLimit,
    budgetMicros: cfg.dailyBudgetUsd * 1_000_000,
  });
  if (!reservation.ok) {
    const mins = Math.max(1, Math.ceil((reservation.retryAfter || 3600) / 60));
    const retry = { "Retry-After": String(reservation.retryAfter || 3600) };
    if (reservation.reason === "budget") return fail(503, "budget", MESSAGES.budget, origin, retry);
    if (reservation.reason === "visitor_limit") return fail(429, "visitor_limit", MESSAGES.visitor_limit(cfg.visitorLimit, mins), origin, retry);
    return fail(429, "ip_limit", MESSAGES.ip_limit(mins), origin, retry);
  }

  // 5. Ask Claude.
  try {
    const { reply, usages } = await tutorReply(env, cfg, checked.messages, call);
    const actual = usages.reduce((sum, u) => sum + actualMicros(u, cfg), 0);
    await guardCall(env, "settle", { ticket: reservation.ticket, actual });
    return json(200, { reply, remaining: reservation.remaining }, origin);
  } catch (err) {
    await guardCall(env, "release", { ticket: reservation.ticket });
    // Log the kind of error only, never the student's message.
    console.log("claude_error", err?.status || "", err?.name || "Error");
    if (err instanceof Anthropic.RateLimitError) return fail(503, "busy", MESSAGES.busy, origin, { "Retry-After": "60" });
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return fail(500, "not_configured", MESSAGES.not_configured, origin);
    if (err?.status === 529) return fail(503, "busy", MESSAGES.busy, origin, { "Retry-After": "60" });
    return fail(502, "upstream", MESSAGES.upstream, origin);
  }
}

// ---------- Guard: rate limits + daily budget (Durable Object) ---------------
// Storage keys:
//   rl:<hour>:<hashed key>  -> count of messages in that clock hour
//   spend:<YYYY-MM-DD>      -> { spent, reserved } in micro-dollars
//   ticket:<id>             -> an open reservation (so it can be settled or released)
export class Guard {
  constructor(state, env, clock = () => Date.now()) {
    this.state = state;
    this.storage = state.storage;
    this.clock = clock;
  }

  async fetch(request) {
    const op = new URL(request.url).pathname.slice(1);
    const input = await request.json();
    let out;
    if (op === "reserve") out = await this.reserve(input);
    else if (op === "settle") out = await this.settle(input);
    else if (op === "release") out = await this.release(input);
    else if (op === "status") out = await this.status(input);
    else return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json" } });
  }

  async reserve({ now, visitorKey, ipKey, worst, visitorLimit, ipLimit, budgetMicros }) {
    now = now ?? this.clock();
    const day = new Date(now).toISOString().slice(0, 10);
    const hour = Math.floor(now / HOUR_MS);
    const nextHourSecs = Math.ceil(((hour + 1) * HOUR_MS - now) / 1000);
    const midnight = Date.parse(day + "T00:00:00Z") + 24 * HOUR_MS;

    const spend = (await this.storage.get("spend:" + day)) || { spent: 0, reserved: 0 };
    if (spend.spent + spend.reserved + worst > budgetMicros) {
      return { ok: false, reason: "budget", retryAfter: Math.ceil((midnight - now) / 1000) };
    }
    const vKey = `rl:${hour}:v:${visitorKey}`;
    const iKey = `rl:${hour}:ip:${ipKey}`;
    const v = (await this.storage.get(vKey)) || 0;
    if (v >= visitorLimit) return { ok: false, reason: "visitor_limit", retryAfter: nextHourSecs };
    const i = (await this.storage.get(iKey)) || 0;
    if (i >= ipLimit) return { ok: false, reason: "ip_limit", retryAfter: nextHourSecs };

    const ticket = crypto.randomUUID();
    spend.reserved += worst;
    await this.storage.put({
      [vKey]: v + 1,
      [iKey]: i + 1,
      ["spend:" + day]: spend,
      ["ticket:" + ticket]: { day, worst, vKey, iKey },
    });
    await this.scheduleCleanup(now);
    return { ok: true, ticket, remaining: visitorLimit - v - 1 };
  }

  async settle({ ticket, actual }) {
    const t = await this.storage.get("ticket:" + ticket);
    if (!t) return { ok: false };
    const spend = (await this.storage.get("spend:" + t.day)) || { spent: 0, reserved: 0 };
    spend.reserved = Math.max(0, spend.reserved - t.worst);
    spend.spent += Math.max(0, Number(actual) || 0);
    await this.storage.put("spend:" + t.day, spend);
    await this.storage.delete("ticket:" + ticket);
    return { ok: true, spent: spend.spent };
  }

  async release({ ticket }) {
    const t = await this.storage.get("ticket:" + ticket);
    if (!t) return { ok: false };
    const spend = (await this.storage.get("spend:" + t.day)) || { spent: 0, reserved: 0 };
    spend.reserved = Math.max(0, spend.reserved - t.worst);
    const v = (await this.storage.get(t.vKey)) || 1;
    const i = (await this.storage.get(t.iKey)) || 1;
    await this.storage.put({ ["spend:" + t.day]: spend, [t.vKey]: Math.max(0, v - 1), [t.iKey]: Math.max(0, i - 1) });
    await this.storage.delete("ticket:" + ticket);
    return { ok: true };
  }

  async status({ now }) {
    const day = new Date(now ?? this.clock()).toISOString().slice(0, 10);
    return { day, ...((await this.storage.get("spend:" + day)) || { spent: 0, reserved: 0 }) };
  }

  async scheduleCleanup(now) {
    if (!this.storage.getAlarm) return;
    const existing = await this.storage.getAlarm();
    if (!existing) await this.storage.setAlarm(now + HOUR_MS);
  }

  // Hourly: delete old counters, stale tickets and spend records older than a week.
  async alarm() {
    const now = this.clock();
    const hour = Math.floor(now / HOUR_MS);
    const rl = await this.storage.list({ prefix: "rl:" });
    const oldKeys = [...rl.keys()].filter((k) => Number(k.split(":")[1]) < hour);
    const liveCounters = rl.size - oldKeys.length;
    const tickets = await this.storage.list({ prefix: "ticket:" });
    const today = new Date(now).toISOString().slice(0, 10);
    for (const [k, t] of tickets) if (t.day < today) oldKeys.push(k);
    const weekAgo = new Date(now - 7 * 24 * HOUR_MS).toISOString().slice(0, 10);
    const spends = await this.storage.list({ prefix: "spend:" });
    for (const k of spends.keys()) if (k.slice(6) < weekAgo) oldKeys.push(k);
    for (let n = 0; n < oldKeys.length; n += 128) await this.storage.delete(oldKeys.slice(n, n + 128));
    if (liveCounters > 0 || tickets.size) await this.storage.setAlarm(now + HOUR_MS);
  }
}

export default {
  fetch: (request, env) => handleRequest(request, env),
};
