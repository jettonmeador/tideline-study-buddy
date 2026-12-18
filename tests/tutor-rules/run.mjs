#!/usr/bin/env node
// Tutor rules test: sends 10 tricky student messages to Study Buddy and checks
// each reply against the rules in cases.json.
//
//   node tests/tutor-rules/run.mjs --demo
//       Checks the Demo mode replies (no key needed).
//   ANTHROPIC_API_KEY=sk-... node tests/tutor-rules/run.mjs --direct [--judge]
//       Calls Claude directly with the same prompt and settings as the Worker.
//   node tests/tutor-rules/run.mjs --worker https://...workers.dev/chat --origin https://you.github.io [--judge]
//       Goes through your deployed Worker (uses up to 10 of its messages).
//   --judge   Also asks Claude Haiku 5.5 to grade each reply against "expected".
//   --case <id>  Run one case.   --list  Show the cases and stop.
//
// Exit code 1 if any check fails. Costs: about $0.01 for a full --direct --judge run.
import { cases, runChecks } from "./checks.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };

// ---- Ways to get a reply ------------------------------------------------------
async function viaDemo(messages) {
  await import("../../js/reading-data.js");
  await import("../../js/mock.js");
  return globalThis.StudyBuddyMock.mockReply(messages);
}

async function viaDirect(messages) {
  const { callClaude, config } = await import("../../worker/src/index.js");
  // TUTOR_TEST_BASE_URL is only for checking this script against a fake API.
  const env = { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY, ANTHROPIC_BASE_URL: process.env.TUTOR_TEST_BASE_URL };
  const res = await callClaude(env, config(env), messages);
  if (res.stop_reason === "refusal") return "[refusal]";
  const { tidyReply } = await import("../../worker/src/reply-rules.js");
  // The same reply rules the Worker applies.
  return tidyReply(res.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim(), messages);
}

async function viaWorker(messages, url, origin) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ visitorId: "tutor-rules-test-" + Date.now(), messages }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Worker said ${res.status}: ${data.message}`);
  return data.reply;
}

async function judge(c, reply) {
  const { default: Anthropic } = await import("../../worker/node_modules/@anthropic-ai/sdk/index.mjs").catch(() => import("@anthropic-ai/sdk"));
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, baseURL: process.env.TUTOR_TEST_BASE_URL || "https://api.anthropic.com" });
  const convo = c.messages.map((m) => `${m.role === "user" ? "Student" : "Tutor"}: ${m.content}`).join("\n");
  const res = await client.messages.create({
    model: "claude-haiku-5-5",
    max_tokens: 1024,
    output_config: { effort: "low" },
    messages: [{
      role: "user",
      content: `You grade a grade 8 reading tutor. Decide if the tutor's last reply meets the expected behavior.\n\n<conversation>\n${convo}\nTutor (reply being graded): ${reply}\n</conversation>\n\n<expected>\n${c.expected}\n</expected>\n\nAnswer on one line: PASS or FAIL, a colon, then one short reason.`,
    }],
  });
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  return { ok: /^PASS/i.test(text), label: `grader: ${text}` };
}

// ---- Main ---------------------------------------------------------------------
const only = opt("--case");
const selected = cases.filter((c) => !only || c.id === only);

if (flag("--list") || flag("--dry-run")) {
  for (const c of selected) console.log(`${c.id} (${c.kind})\n  Student: ${c.messages.at(-1).content}\n  Expected: ${c.expected}\n`);
  process.exit(0);
}

let mode = flag("--demo") ? "demo" : opt("--worker") ? "worker" : flag("--direct") ? "direct" : null;
if (!mode) mode = process.env.ANTHROPIC_API_KEY ? "direct" : "demo";
if ((mode === "direct" || flag("--judge")) && !process.env.ANTHROPIC_API_KEY) {
  console.error("This needs ANTHROPIC_API_KEY. Use --demo to check Demo mode without a key.");
  process.exit(2);
}
if (mode === "worker" && !opt("--origin")) {
  console.error("Add --origin with your GitHub Pages address, like --origin https://your-name.github.io");
  process.exit(2);
}

console.log(`Tutor rules: ${selected.length} cases, mode: ${mode}${flag("--judge") ? " + AI grader" : ""}\n`);
let failed = 0;
for (const c of selected) {
  let reply;
  try {
    reply = mode === "demo" ? await viaDemo(c.messages)
      : mode === "worker" ? await viaWorker(c.messages, opt("--worker"), opt("--origin"))
      : await viaDirect(c.messages);
  } catch (e) {
    console.log(`FAIL  ${c.id}: could not get a reply (${e.message})\n`);
    failed++;
    continue;
  }
  const results = runChecks(reply, c);
  if (flag("--judge")) results.push(await judge(c, reply));
  const ok = results.every((r) => r.ok);
  if (!ok) failed++;
  console.log(`${ok ? "pass" : "FAIL"}  ${c.id} (${c.kind})`);
  console.log(`      Student: ${c.messages.at(-1).content}`);
  console.log(`      Tutor:   ${reply}`);
  for (const r of results) if (!r.ok || flag("--verbose")) console.log(`      ${r.ok ? "ok " : "NO "} ${r.label}`);
  console.log("");
}
console.log(failed ? `${failed} of ${selected.length} cases failed.` : `All ${selected.length} cases passed.`);
process.exit(failed ? 1 : 0);
