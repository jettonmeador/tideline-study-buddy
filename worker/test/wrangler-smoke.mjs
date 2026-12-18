// End-to-end check of the real Worker running locally in Cloudflare's runtime
// (wrangler dev), with a real Durable Object, and a fake Claude API on this
// machine. Needs no Cloudflare account and no API key.
// Run from the repo root: npm run test:worker:live
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const workerDir = path.resolve(here, "..");
const ORIGIN = "https://teacher.github.io";
let failures = 0;
const check = (ok, label) => { console.log(`  ${ok ? "pass" : "FAIL"}  ${label}`); if (!ok) failures++; };

// 1. A fake Claude API that answers like the real one.
let claudeCalls = 0;
const fake = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    claudeCalls++;
    const parsed = JSON.parse(body);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      id: "msg_fake", type: "message", role: "assistant", model: parsed.model,
      content: [{ type: "text", text: "Let's look at (para 2). What did farmers plow up to plant wheat?" }],
      stop_reason: "end_turn", stop_sequence: null,
      usage: { input_tokens: 2000, output_tokens: 40, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    }));
  });
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));
const fakePort = fake.address().port;

// 2. Start the Worker with small limits so the tests are quick.
const port = 8700 + Math.floor(Math.random() * 200);
const persist = mkdtempSync(path.join(tmpdir(), "study-buddy-"));
const vars = {
  ALLOWED_ORIGINS: ORIGIN,
  ANTHROPIC_API_KEY: "fake-key-for-local-test",
  ANTHROPIC_BASE_URL: `http://127.0.0.1:${fakePort}`,
  VISITOR_LIMIT_PER_HOUR: "3",
  DAILY_BUDGET_USD: "0.004", // each message reserves room for one rewrite
};
const args = ["wrangler", "dev", "--ip", "127.0.0.1", "--port", String(port), "--persist-to", persist, "--show-interactive-dev-session=false"];
for (const [k, v] of Object.entries(vars)) args.push("--var", `${k}:${v}`);
const wr = spawn("npx", args, {
  cwd: workerDir,
  env: { ...process.env, NO_PROXY: "127.0.0.1,localhost", no_proxy: "127.0.0.1,localhost", WRANGLER_SEND_METRICS: "false" },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
wr.stdout.on("data", (d) => (log += d));
wr.stderr.on("data", (d) => (log += d));

const base = `http://127.0.0.1:${port}`;
const send = (body, { origin = ORIGIN, method = "POST", raw } = {}) =>
  fetch(base + "/chat", {
    method,
    headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) },
    body: method === "OPTIONS" ? undefined : raw ?? JSON.stringify(body),
  });
const msg = (text, visitorId) => ({ visitorId, messages: [{ role: "user", content: text }] });

try {
  // Wait for the Worker to start.
  let up = false;
  for (let i = 0; i < 120 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    try { await fetch(base + "/chat", { method: "OPTIONS", headers: { Origin: ORIGIN } }); up = true; } catch {}
  }
  if (!up) throw new Error("wrangler dev did not start:\n" + log);
  console.log(`wrangler dev is running on ${base} (fake Claude on port ${fakePort})\n`);

  let r = await send(msg("hi", "visitor-aaaa"), { origin: "https://evil.example" });
  check(r.status === 403 && !r.headers.get("access-control-allow-origin"), `wrong origin is refused (${r.status})`);
  r = await send(msg("hi", "visitor-aaaa"), { origin: null });
  check(r.status === 403, `no origin is refused (${r.status})`);

  r = await send(null, { method: "OPTIONS" });
  check(r.status === 204 && r.headers.get("access-control-allow-origin") === ORIGIN, `preflight from the allowed site (${r.status})`);

  r = await send(msg("x".repeat(501), "visitor-aaaa"));
  check(r.status === 413 && (await r.json()).error === "message_too_long", `oversized message is refused (${r.status})`);
  r = await send(null, { raw: JSON.stringify({ ...msg("x", "visitor-aaaa"), pad: "y".repeat(40_000) }) });
  check(r.status === 413, `oversized request body is refused (${r.status})`);
  check(claudeCalls === 0, "nothing so far reached Claude");

  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await send(msg("What caused the Dust Bowl?", "visitor-aaaa"))).status);
  check(codes.join() === "200,200,200,429", `visitor limit of 3 an hour: ${codes.join(", ")}`);
  r = await send(msg("hi", "visitor-aaaa"));
  const limited = await r.json();
  check(r.status === 429 && Number(r.headers.get("retry-after")) > 0 && /this hour/.test(limited.message), "limited visitor gets a friendly message and Retry-After");

  const okBefore = claudeCalls;
  let budgetStop = 0;
  for (let i = 0; i < 20; i++) {
    r = await send(msg("Quiz me", `visitor-b-${i}`));
    if (r.status === 503) { budgetStop = i + 1; break; }
  }
  const stopBody = r.status === 503 ? await r.json() : {};
  check(budgetStop > 0 && stopBody.error === "budget", `daily budget stops all requests (stopped at request ${budgetStop})`);
  r = await send(msg("hi", "visitor-brand-new"));
  check(r.status === 503, "a brand-new visitor is also stopped once the budget is spent");
  check(claudeCalls - okBefore === budgetStop - 1, `Claude was not called after the stop (${claudeCalls} calls in all)`);
} catch (e) {
  console.error(e.message);
  failures++;
} finally {
  wr.kill("SIGTERM");
  fake.close();
  rmSync(persist, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} check(s) failed.` : "\nAll live Worker checks passed.");
process.exit(failures ? 1 : 0);
