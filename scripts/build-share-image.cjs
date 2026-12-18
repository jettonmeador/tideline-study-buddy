#!/usr/bin/env node
/*
 * Builds the Open Graph share image (assets/share/study-buddy-share.png,
 * 1200 x 630) from the page's own illustration and brand tokens.
 * Run after changing the illustration or title:  node scripts/build-share-image.cjs
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const svg = read("index.html").match(/<svg class="sb-art"[\s\S]*?<\/svg>/)[0]
  .replace(/ role="img" aria-labelledby="[^"]*"/, ' aria-hidden="true"')
  .replace(/<title[\s\S]*?<\/desc>/, "");
const artCss = read("css/app.css").match(/\/\* -+ Illustration[\s\S]*?(?=\/\* Gentle movement)/)[0];

const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<style>${read("tokens.css")}\n${read("components.css")}\n${artCss}
  body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: var(--color-bg); }
  .card { display: grid; grid-template-rows: 330px 1fr; height: 630px; }
  .art svg { display: block; width: 1200px; height: 330px; border-bottom: var(--border-hairline); }
  .words { display: flex; align-items: center; justify-content: space-between; gap: var(--space-10); padding: 0 var(--space-16); }
  .title { font: var(--weight-medium) var(--text-5xl)/var(--leading-tight) var(--font-heading); letter-spacing: var(--tracking-tight); color: var(--color-heading); margin: var(--space-2) 0 var(--space-3); }
  .title em { color: var(--color-accent); }
  .sub { font: var(--weight-regular) var(--text-lg)/var(--leading-snug) var(--font-body); color: var(--color-text-muted); margin: 0; }
  .logo { height: 44px; width: auto; flex: none; align-self: flex-end; margin-bottom: var(--space-10); }
</style></head><body class="tl-base"><div class="card">
  <div class="art">${svg}</div>
  <div class="words"><div>
    <p class="tl-overline">Grade 8 social studies · AI study partner</p>
    <p class="title">Study Buddy: The Dust <em>Bowl</em></p>
    <p class="sub">A fact-checked reading. Quizzes, word help, and summary feedback.</p>
  </div><img class="logo" src="data:image/svg+xml;base64,${Buffer.from(read("assets/logo/tideline-mark.svg")).toString("base64")}" alt=""></div>
</div></body></html>`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: "networkidle" });
  const out = path.join(ROOT, "assets/share/study-buddy-share.png");
  await page.screenshot({ path: out });
  await browser.close();
  console.log(`Wrote ${path.relative(ROOT, out)}`);
})();
