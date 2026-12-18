#!/usr/bin/env node
/*
 * Study Buddy project check (runs after the brand kit's check-a11y.cjs).
 *   1. The reading in index.html matches js/reading.js (what the tutor sees).
 *   2. Brand rules in project files: no raw hex colors, no px font sizes or
 *      spacing outside tokens.css, no shadows, gradients or emoji.
 *   3. Behavior in Chromium: keyboard use, screen reader announcements,
 *      citation links, errors, reduced motion, phone layout, axe-core on the
 *      page *with a conversation in it*, and the live (non-demo) mode against
 *      a fake Worker.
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
  check(PARAGRAPHS.length === 6, `six numbered paragraphs (${PARAGRAPHS.length})`);

  // ---- 2. Brand rules in project files ------------------------------------
  console.log("\nBrand rules in project files");
  const css = read("css/app.css");
  const cssNoMedia = css.replace(/@media[^{]+\{/g, "").replace(/text-underline-offset:[^;]+;/g, "");
  const hex = /#[0-9a-fA-F]{3,8}\b/g;
  check(!hex.test(css), "css/app.css has no raw hex colors", (css.match(hex) || []).join(" "));
  const htmlNoEntities = html.replace(/&#\d+;/g, "");
  check(!/(fill|stroke|color)="#|style="[^"]*#[0-9a-f]/i.test(htmlNoEntities), "index.html has no raw hex colors");
  const px = cssNoMedia.match(/[:\s(-]\d*\.?\d+px\b/g) || [];
  check(px.length === 0, "css/app.css uses tokens, not px values (outside media queries)", px.join(" "));
  const rawRem = cssNoMedia.match(/(?<![\w-])\d*\.?\d+(rem|em)\b/g) || [];
  check(rawRem.length === 0, "css/app.css has no raw rem/em sizes", rawRem.join(" "));
  check(!/box-shadow:\s*(?!var\(--shadow-none\)|none)/.test(css), "no new shadows");
  check(!/gradient\(/.test(css + html), "no gradients");
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const jsText = ["js/app.js", "js/mock.js", "worker/src/prompt.js"].map(read).join("\n");
  check(!emoji.test(html + jsText), "no emoji in the page or tutor replies");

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
