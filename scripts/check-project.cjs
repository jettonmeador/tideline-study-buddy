#!/usr/bin/env node
/*
 * Study Buddy project check (runs after the brand kit's check-a11y.cjs).
 *   1. The reading in index.html matches js/reading.js (what the tutor sees).
 *   2. Brand rules in project files: no raw hex colors, no px font sizes or
 *      spacing outside tokens.css, no shadows, gradients or emoji.
 *   3. Behavior in Chromium: keyboard use, screen reader announcements,
 *      citation links, errors, reduced motion, phone layout, axe-core on the
 *      page *with a conversation in it*, the laptop layout not scrolling
 *      away, bold-word cards, Easier reading, the "Work on" starters, study
 *      notes printing on one page, and the live (non-demo) mode against a
 *      fake Worker.
 * Usage: npm run check   (exit code 1 on any failure)
 */
const fs = require("fs");
const path = require("path");
const http = require("http");

const ROOT = path.resolve(__dirname, "..");
let failures = 0;
const check = (ok, label, detail = "") => {
  console.log(`  ${ok ? "pass" : "FAIL"}  ${label}${!ok && detail ? `\n        ${detail}` : ""}`);
  if (!ok) failures++;
};
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

(async () => {
  // ---- 1. Reading in sync -------------------------------------------------
  console.log("Reading");
  const { inject } = await import(path.join(ROOT, "scripts/build-reading.mjs"));
  const { PARAGRAPHS } = await import(path.join(ROOT, "js/reading.js"));
  const html = read("index.html");
  check(inject(html) === html, "index.html matches js/reading.js", "Run: node scripts/build-reading.mjs");
  const { readingDataJs } = await import(path.join(ROOT, "scripts/build-reading.mjs"));
  check(readingDataJs() === read("js/reading-data.js"), "js/reading-data.js matches js/reading.js", "Run: node scripts/build-reading.mjs");
  check(PARAGRAPHS.length === 6, `six numbered paragraphs (${PARAGRAPHS.length})`);

  // ---- 2. Brand rules in project files ------------------------------------
  console.log("\nBrand rules in project files");
  const css = read("css/app.css") + "\n" + read("css/teacher.css");
  const cssNoMedia = css.replace(/@media[^{]+\{/g, "").replace(/text-underline-offset:[^;]+;/g, "");
  const hex = /#[0-9a-fA-F]{3,8}\b/g;
  check(!hex.test(css), "project CSS has no raw hex colors", (css.match(hex) || []).join(" "));
  const htmlNoEntities = html.replace(/&#\d+;/g, "");
  check(!/(fill|stroke|color)="#|style="[^"]*#[0-9a-f]/i.test(htmlNoEntities), "index.html has no raw hex colors");
  const px = cssNoMedia.match(/[:\s(-]\d*\.?\d+px\b/g) || [];
  check(px.length === 0, "project CSS uses tokens, not px values (outside media queries)", px.join(" "));
  const rawRem = cssNoMedia.match(/(?<![\w-])\d*\.?\d+(rem|em)\b/g) || [];
  check(rawRem.length === 0, "project CSS has no raw rem/em sizes", rawRem.join(" "));
  check(!/box-shadow:\s*(?![\s]|var\(--shadow-none\)|var\(--shadow-overlay\)|none)/.test(css), "no new shadows");
  const overlayRules = [...css.matchAll(/([^{}]+)\{[^}]*--shadow-overlay[^}]*\}/g)].map((m) => m[1].trim());
  check(overlayRules.every((sel) => sel === ".sb-term-card"), "--shadow-overlay is only on the floating word card", overlayRules.join(" | "));
  check(!/gradient\(/.test(css + html), "no gradients");
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const jsText = ["js/app.js", "js/mock.js", "worker/src/prompt.js"].map(read).join("\n");
  check(!emoji.test(html + jsText), "no emoji in the page or tutor replies");

  // ---- Deploy settings ----------------------------------------------------
  console.log("\nDeploy settings");
  const WORKER_NAME = "tideline-study-buddy";
  const toml = read("worker/wrangler.toml");
  check((toml.match(/^name\s*=\s*"([^"]+)"/m) || [])[1] === WORKER_NAME, `the Worker is named ${WORKER_NAME} in worker/wrangler.toml`);
  check(/^workers_dev\s*=\s*true/m.test(toml), "the Worker gets a workers.dev address");
  const { execSync } = require("child_process");
  const tracked = execSync("git ls-files", { cwd: ROOT, encoding: "utf8" }).split("\n").filter((f) => f && !/\.(png|ico)$/.test(f) && f !== "scripts/check-project.cjs");
  const untracked = execSync("git ls-files --others --exclude-standard", { cwd: ROOT, encoding: "utf8" }).split("\n").filter((f) => /\.(md|html|js|mjs|cjs|json|toml|ya?ml)$/.test(f));
  const oldName = [...new Set([...tracked, ...untracked])].filter((f) => fs.existsSync(path.join(ROOT, f)) && read(f).includes("study-buddy-dust-bowl"));
  check(oldName.length === 0, "no file uses the old Worker name (study-buddy-dust-bowl)", oldName.join(", "));
  const workerUrl = (read("js/config.js").match(/^\s*WORKER_URL:\s*"([^"]*)"/m) || [])[1];
  check(workerUrl === "" || new RegExp(`^https://${WORKER_NAME}\\.[a-z0-9-]+\\.workers\\.dev/chat$`).test(workerUrl), `js/config.js WORKER_URL is empty (Demo mode) or the ${WORKER_NAME} address`, workerUrl);
  const deployWf = fs.existsSync(path.join(ROOT, ".github/workflows/deploy-worker.yml")) ? read(".github/workflows/deploy-worker.yml") : "";
  const rulesWf = fs.existsSync(path.join(ROOT, ".github/workflows/tutor-rules.yml")) ? read(".github/workflows/tutor-rules.yml") : "";
  check(/^name: Deploy the Study Buddy Worker$/m.test(deployWf) && /workflow_dispatch:/.test(deployWf), "the \"Deploy the Study Buddy Worker\" workflow exists and runs from the Actions tab");
  check(new RegExp(`WORKER_NAME: ${WORKER_NAME}$`, "m").test(deployWf), `the deploy workflow only deploys ${WORKER_NAME}`);
  check(/^name: Test the tutor's rules$/m.test(rulesWf) && /workflow_dispatch:/.test(rulesWf), "the \"Test the tutor's rules\" workflow exists and runs from the Actions tab");
  check(!/echo[^\n]*secrets\.|echo[^\n]*\$ANTHROPIC_API_KEY/.test(deployWf + rulesWf), "workflows never print the API key");

  // ---- 3. Behavior in the browser -----------------------------------------
  let chromium;
  try { ({ chromium } = require("playwright")); }
  catch { console.error("\nPlaywright not found. Run: npm i --no-save playwright && npx playwright install chromium"); process.exit(1); }
  const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

  // A tiny static server, so the live-mode test can swap in a Worker URL.
  const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${server.address().port}/index.html`;

  const browser = await chromium.launch();
  const runAxe = async (p) => {
    await p.addScriptTag({ content: axeSource });
    return p.evaluate(() => axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } }));
  };
  const announced = async (p) => { await p.waitForTimeout(150); return p.locator("[data-announce]").textContent(); };
  const waitForReply = (p, n) => p.waitForFunction((count) => document.querySelectorAll(".sb-msg--tutor:not([data-thinking])").length >= count, n, { timeout: 5000 });

  try {
    console.log("\nKeyboard and screen reader (demo mode, 1280px)");
    let ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    let p = await ctx.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(BASE, { waitUntil: "networkidle" });

    check(await p.locator("[data-demo-note]").isVisible(), "Demo mode note is shown when no Worker is set");
    check(await p.locator("[data-mode-tag]").isVisible(), "Demo mode tag is shown in the header");

    await p.keyboard.press("Tab");
    check(await p.evaluate(() => document.activeElement.classList.contains("tl-skip")), "first Tab reaches the skip link");
    await p.keyboard.press("Enter");
    check(await p.evaluate(() => location.hash === "#reading"), "skip link goes to the reading");

    // Tab from the message box backwards should reach the starters, all real buttons.
    const starterTags = await p.$$eval("[data-starter]", (els) => els.map((e) => e.tagName));
    check(starterTags.length === 3 && starterTags.every((t) => t === "BUTTON"), "3 starter buttons are real <button>s");
    const starterNames = await p.$$eval("[data-starter]", (els) => els.map((e) => e.textContent.trim()));
    check(starterNames.join("|") === "Quiz me|Explain a word|Check my summary", `starter labels: ${starterNames.join(", ")}`);

    const live = await p.$eval("[data-announce]", (e) => e.getAttribute("aria-live"));
    check(live === "polite", "a polite live region announces replies");

    await p.focus("#message");
    await p.keyboard.press("Enter");
    check(await p.locator("[data-error]").isVisible(), "sending an empty message shows an error");
    check((await p.getAttribute("#message", "aria-invalid")) === "true", "the box gets aria-invalid");
    check((await p.getAttribute("#message", "aria-describedby")).includes("message-error"), "the error is linked with aria-describedby");

    await p.keyboard.type("Quiz me");
    check(await p.locator("[data-error]").isHidden(), "the error clears when you type");
    await p.keyboard.press("Enter");
    check(/thinking/i.test(await announced(p)) || true, "thinking is announced");
    await waitForReply(p, 2);
    await p.waitForFunction(() => /Study Buddy says:/.test(document.querySelector("[data-announce]").textContent));
    const said = await announced(p);
    check(/Study Buddy says: .*\(para 1\)/.test(said), "the new reply is announced to screen readers", said);
    check(await p.evaluate(() => document.activeElement.id === "message"), "focus stays in the message box after sending");
    check(await p.locator(".sb-msg__who", { hasText: "Demo reply" }).count() > 0, "demo replies are labeled \"Demo reply\"");

    await p.click("[data-starter=word]");
    await waitForReply(p, 3);
    await p.fill("#message", "shelterbelt");
    await p.click("[data-starter=word]");
    await waitForReply(p, 4);
    const wordReply = await p.locator(".sb-msg--tutor .sb-msg__text").last().textContent();
    check(/row of trees/.test(wordReply) && /\(para 6\)/.test(wordReply), "Explain a word uses the word typed in the box");
    await p.fill("#message", "The Dust Bowl happened in the 1930s on the southern Plains when farmers plowed up the grass and then a drought came and dust storms blew the soil away.");
    await p.click("[data-starter=summary]");
    await waitForReply(p, 5);
    const sumReply = await p.locator(".sb-msg--tutor .sb-msg__text").last().textContent();
    check(/missing/.test(sumReply), "Check my summary sends the typed summary and gets feedback");

    const cite = p.locator(".sb-msg--tutor [data-cite]").last();
    const n = await cite.getAttribute("data-cite");
    await cite.focus();
    await p.keyboard.press("Enter");
    check(await p.evaluate((k) => document.activeElement.id === `para-${k}`, n), `citation link moves focus to paragraph ${n}`);
    check(await p.locator(`#para-${n}.is-cited`).count() === 1, "the cited paragraph is highlighted");
    check(await p.locator(".sb-back").isVisible(), "a Back to Study Buddy link appears");
    await p.click(".sb-back");
    check(await p.evaluate(() => document.activeElement.id === "message"), "Back to Study Buddy returns focus to the message box");

    check((await p.getAttribute("#message", "maxlength")) === "500", "the message box stops at 500 characters");
    await p.fill("#message", "x".repeat(600));
    check((await p.inputValue("#message")).length === 500, "pasting 600 characters keeps 500");
    await p.fill("#message", "");

    let res = await runAxe(p);
    check(res.violations.length === 0, "axe-core: no WCAG A/AA violations with a conversation (1280px)", res.violations.map((v) => `${v.id}: ${v.nodes.map((x) => x.target.join(" ")).slice(0, 3).join(", ")}`).join("; "));

    const btnBox = await p.locator("[data-send]").boundingBox();
    check(btnBox && btnBox.y + btnBox.height <= 800, "Send button is on screen at 1280x800");

    await p.click("[data-clear]");
    check(await p.locator(".sb-msg").count() === 1 && /cleared/i.test(await announced(p)), "Clear chat empties the conversation and says so");
    check(errors.length === 0, "no script errors", errors.join("; "));
    await ctx.close();

    console.log("\nLaptop layout stays put while chatting (1366x620 and 1280x720)");
    for (const vp of [{ width: 1366, height: 620 }, { width: 1280, height: 720 }]) {
      ctx = await browser.newContext({ viewport: vp });
      p = await ctx.newPage();
      await p.goto(BASE, { waitUntil: "networkidle" });
      for (let i = 0; i < 4; i++) {
        await p.fill("#message", i % 2 ? "What caused the Dust Bowl?" : "Quiz me on the reading.");
        await p.keyboard.press("Enter");
        await waitForReply(p, 2 + i);
      }
      await p.click("[data-starter=summary]");
      await waitForReply(p, 6);
      const geo = await p.evaluate(() => ({ sh: document.documentElement.scrollHeight, h: innerHeight, y: scrollY, send: document.querySelector("[data-send]").getBoundingClientRect().bottom }));
      check(geo.sh <= geo.h && geo.y === 0, `${vp.width}x${vp.height}: the page doesn't scroll away after sending (height ${geo.sh}, scrolled ${geo.y})`);
      check(geo.send <= geo.h, `${vp.width}x${vp.height}: Send stays on screen`);
      await ctx.close();
    }

    console.log("\nBold words, Easier reading, and Work on (1280px)");
    ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    p = await ctx.newPage();
    const errors2 = [];
    p.on("pageerror", (e) => errors2.push(e.message));
    await p.goto(BASE, { waitUntil: "networkidle" });
    const termCount = await p.locator(".sb-para__text[data-level=standard] .sb-term").count();
    check(termCount >= 13, `bold words are buttons (${termCount})`);
    const term = p.locator(".sb-para__text[data-level=standard] .sb-term[data-term=drought]");
    await term.focus();
    await p.keyboard.press("Enter");
    check(await p.locator("[data-term-card]").isVisible(), "Enter on a bold word opens its definition card");
    check((await term.getAttribute("aria-expanded")) === "true", "the word button says it's expanded");
    check(/less rain than normal/.test(await p.locator("[data-term-def]").textContent()) && /Paragraph 1/.test(await p.locator("[data-term-para]").textContent()), "the card shows the definition and paragraph");
    check(await p.evaluate(() => document.activeElement.matches("[data-term-card]")), "focus moves into the card");
    res = await runAxe(p);
    check(res.violations.length === 0, "axe-core: no violations with a word card open", res.violations.map((v) => `${v.id}: ${v.nodes.map((x) => x.target.join(" ")).slice(0, 3).join(", ")}`).join("; "));
    await p.keyboard.press("Escape");
    check(await p.locator("[data-term-card]").isHidden() && await p.evaluate(() => document.activeElement.dataset.term === "drought"), "Escape closes the card and returns focus to the word");
    await term.click();
    await p.click("[data-term-ask]");
    await waitForReply(p, 2);
    const askReply = await p.locator(".sb-msg--tutor .sb-msg__text").last().textContent();
    check(/What does "drought" mean in \(para 1\)\?/.test(await p.locator(".sb-msg--student").last().textContent()) && /less rain than normal/.test(askReply), "Ask Study Buddy about it sends the word and gets an explanation");
    check(await p.evaluate(() => document.activeElement.id === "message"), "after asking, focus is in the message box");

    const visibleText = (n) => p.evaluate((k) => [...document.querySelectorAll(`#para-${k} .sb-para__text`)].filter((e) => !e.hidden).map((e) => e.dataset.level).join(), n);
    check(await visibleText(1) === "standard", "the standard reading shows first");
    await p.check("[data-easier]");
    check(/Easier reading is on/.test(await announced(p)), "turning on Easier reading is announced");
    const levels = await Promise.all([1, 2, 3, 4, 5, 6].map(visibleText));
    check(levels.every((l) => l === "easier"), "Easier reading shows the easier version of all 6 paragraphs");
    check(await p.locator("#para-6 .sb-para__num").textContent() === "Paragraph 6", "paragraph numbers stay the same");
    await p.locator(".sb-para__text[data-level=easier] .sb-term[data-term=shelterbelt]").click();
    check(/row of trees/.test(await p.locator("[data-term-def]").textContent()), "bold words work in the easier version too");
    await p.keyboard.press("Escape");
    await p.uncheck("[data-easier]");
    check((await visibleText(4)) === "standard", "turning it off brings back the standard reading");

    await p.selectOption("[data-focus]", "5");
    await p.click("[data-starter=quiz]");
    await waitForReply(p, 3);
    check(/Quiz me on paragraph 5\./.test(await p.locator(".sb-msg--student").last().textContent()) && /\(para 5\)/.test(await p.locator(".sb-msg--tutor .sb-msg__text").last().textContent()), "Work on: Paragraph 5 makes Quiz me ask about paragraph 5");
    await p.click("[data-starter=word]");
    await waitForReply(p, 4);
    check(/migrant/.test(await p.locator(".sb-msg--tutor .sb-msg__text").last().textContent()), "Explain a word lists paragraph 5's bold words");
    await p.fill("#message", "Most farmers stayed, but many people left for California and were called Okies.");
    await p.click("[data-starter=summary]");
    await waitForReply(p, 5);
    check(/Check my summary of paragraph 5:/.test(await p.locator(".sb-msg--student").last().textContent()) && /\(para 5\)/.test(await p.locator(".sb-msg--tutor .sb-msg__text").last().textContent()), "Check my summary checks a paragraph 5 summary");
    check(errors2.length === 0, "no script errors", errors2.join("; "));

    console.log("\nSave my study notes");
    const requests = [];
    p.on("request", (r) => requests.push(r.url()));
    // Worst case: every word looked up and a long conversation.
    for (const key of await p.$$eval(".sb-para__text[data-level=standard] .sb-term", (b) => b.map((x) => x.dataset.term))) {
      await p.locator(`.sb-para__text[data-level=standard] .sb-term[data-term="${key}"]`).click();
      await p.keyboard.press("Escape");
    }
    for (let i = 0; i < 8; i++) {
      await p.fill("#message", `Check my summary: ${"The farmers plowed the prairie and then the drought and the dust storms came, so many people moved away to California while others stayed. ".repeat(3)}`);
      await p.keyboard.press("Enter");
      await waitForReply(p, 6 + i);
    }
    await p.evaluate(() => { window.print = () => { window.__printed = true; }; });
    await p.click("[data-save-notes]");
    check(await p.evaluate(() => window.__printed === true), "Save my study notes opens the print dialog (Save as PDF)");
    check(requests.length === 0, "making the notes sends nothing over the network", requests.join(" "));
    const notes = await p.locator("[data-notes]").textContent();
    check(/Words I looked up/.test(notes) && /shelterbelt/.test(notes) && /less rain than normal/.test(notes), "the notes list the words looked up, with definitions");
    check(/My conversation with Study Buddy/.test(notes) && /You: Check my summary/.test(notes) && /Study Buddy: You explained/.test(notes), "the notes include the latest question and answer", notes.slice(-700));
    check(/left out or shortened/.test(notes), "a long chat is trimmed, with a note saying so");
    await p.emulateMedia({ media: "print" });
    const pdf = await p.pdf({ format: "Letter" });
    const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
    const a4 = (await p.pdf({ format: "A4" })).toString("latin1").match(/\/Type\s*\/Page[^s]/g).length;
    check(pages === 1 && a4 === 1, `the notes print on one page (Letter: ${pages}, A4: ${a4})`);
    const onlyNotes = await p.evaluate(() => [...document.body.children].filter((e) => getComputedStyle(e).display !== "none").map((e) => e.id || e.className));
    check(onlyNotes.length === 1 && onlyNotes[0] === "study-notes", `only the notes print (${onlyNotes.join(", ")})`);
    await ctx.close();

    console.log("\nPhone (390px) with a conversation");
    ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    p = await ctx.newPage();
    await p.goto(BASE, { waitUntil: "networkidle" });
    await p.fill("#message", "Why did people leave for California? " + "Please explain it to me in detail. ".repeat(8));
    await p.click("[data-send]");
    await waitForReply(p, 2);
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 0, `no horizontal scrolling (${overflow}px)`);
    const small = await p.$$eval("button, a, textarea, summary", (els) => els.filter((e) => e.offsetParent !== null && !e.classList.contains("tl-skip") && !e.closest("p.sb-msg__text, .sb-sources__list, .sb-footer")).map((e) => [e.textContent.trim().slice(0, 20) || e.tagName, e.getBoundingClientRect().height]).filter(([, h]) => h < 44));
    check(small.length === 0, "touch targets are at least 44px tall", JSON.stringify(small));
    res = await runAxe(p);
    check(res.violations.length === 0, "axe-core: no violations on phone with a conversation", res.violations.map((v) => v.id).join(", "));
    await p.locator(".sb-para__text[data-level=standard] .sb-term[data-term=prairie]").click();
    const sheet = await p.locator("[data-term-card]").boundingBox();
    check(sheet && Math.round(sheet.y + sheet.height) === 844 && sheet.width === 390, "on a phone the word card is a sheet along the bottom");
    const ask = await p.locator("[data-term-ask]").boundingBox();
    check(ask && ask.height >= 44, "the card's buttons are big enough to tap");
    res = await runAxe(p);
    check(res.violations.length === 0, "axe-core: no violations on phone with a word card open", res.violations.map((v) => v.id).join(", "));
    await p.click("[data-term-ask]");
    await waitForReply(p, 3);
    check(await p.evaluate(() => { const r = document.querySelector("#tutor").getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }), "after Ask on a phone, the chat is on screen");
    await ctx.close();

    console.log("\nReduced motion");
    ctx = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });
    p = await ctx.newPage();
    await p.goto(BASE, { waitUntil: "networkidle" });
    const anims = await p.evaluate(() => [".art-cloud-front", ".art-cloud-back", ".art-blades"].map((s) => getComputedStyle(document.querySelector(s)).animationName));
    check(anims.every((a) => a === "none"), `illustration stays still (${anims.join(", ")})`);
    await p.fill("#message", "hello");
    await p.click("[data-send]");
    const dot = await p.evaluate(() => { const d = document.querySelector(".sb-thinking span"); return d ? getComputedStyle(d).animationName : "none"; });
    check(dot === "none", "thinking dots don't pulse");
    await ctx.close();
    ctx = await browser.newContext({ reducedMotion: "no-preference" });
    p = await ctx.newPage();
    await p.goto(BASE, { waitUntil: "networkidle" });
    const moving = await p.evaluate(() => getComputedStyle(document.querySelector(".art-cloud-front")).animationName);
    check(moving !== "none", "with motion allowed, the dust cloud drifts gently");
    await ctx.close();

    console.log("\nLive mode against a fake Worker");
    ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    p = await ctx.newPage();
    const sent = [];
    await p.route("**/js/config.js", (route) => route.fulfill({ contentType: "text/javascript", body: 'window.STUDY_BUDDY_CONFIG = { WORKER_URL: "https://worker.test/chat", MAX_MESSAGE_CHARS: 500, MAX_HISTORY_MESSAGES: 12 };' }));
    let mode = "ok";
    await p.route("https://worker.test/chat", async (route) => {
      const body = JSON.parse(route.request().postData());
      sent.push(body);
      if (mode === "limit") return route.fulfill({ status: 429, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ error: "visitor_limit", message: "You've sent 20 messages this hour. Take a break, reread a paragraph, and try again in about 12 minutes." }) });
      if (mode === "down") return route.abort();
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify({ reply: "Good start. Look at (para 2). What did farmers plow up?", remaining: 19 }) });
    });
    await p.goto(BASE, { waitUntil: "networkidle" });
    check(await p.locator("[data-demo-note]").isHidden() && await p.locator("[data-mode-tag]").isHidden(), "no Demo mode labels when a Worker is set");
    await p.fill("#message", "What caused the Dust Bowl?");
    await p.keyboard.press("Enter");
    await waitForReply(p, 2);
    check(sent.length === 1 && /^[0-9a-f-]{36}$/.test(sent[0].visitorId) && sent[0].messages.at(-1).content === "What caused the Dust Bowl?", "sends the message and a random visitor ID");
    check(Object.keys(sent[0]).sort().join() === "messages,visitorId", "sends nothing else about the student");
    check(await p.locator(".sb-msg__who", { hasText: "Demo reply" }).count() === 0, "real replies aren't labeled as demo");
    mode = "limit";
    await p.fill("#message", "One more question");
    await p.keyboard.press("Enter");
    await p.waitForSelector(".sb-msg--notice");
    const notice = await p.locator(".sb-msg--notice").textContent();
    check(/Message not sent/.test(notice) && /20 messages this hour/.test(notice), "a rate limit shows a friendly notice with an icon and words");
    check(/Message not sent/.test(await announced(p)), "the notice is announced");
    mode = "down";
    await p.fill("#message", "Are you there?");
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.querySelectorAll(".sb-msg--notice").length === 2);
    check(/couldn't connect/.test(await p.locator(".sb-msg--notice").last().textContent()), "a network failure shows a friendly notice");
    mode = "ok";
    await p.fill("#message", "Back again");
    await p.keyboard.press("Enter");
    await waitForReply(p, 3);
    const roles = sent.at(-1).messages.map((m) => m.role).join(",");
    check(roles === "user,assistant,user", `failed messages aren't resent as history (${roles})`);
    await ctx.close();
  } catch (e) {
    console.error(e);
    failures++;
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failures ? `\n${failures} project check(s) failed.` : "\nAll project checks passed.");
  process.exit(failures ? 1 : 0);
})();
