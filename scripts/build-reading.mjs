// Copies the reading from js/reading.js into index.html, so the page works
// without JavaScript and the tutor and the page always share one text.
// Run after editing js/reading.js:  node scripts/build-reading.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { PARAGRAPHS, SOURCES } from "../js/reading.js";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const italic = (s) => esc(s).replace("The Grapes of Wrath", "<cite>The Grapes of Wrath</cite>");

export function paragraphsHtml(indent = "          ") {
  return PARAGRAPHS.map((p, i) => {
    const n = i + 1;
    return `${indent}<p class="sb-para" id="para-${n}" tabindex="-1"><span class="sb-para__num"><span class="tl-visually-hidden">Paragraph </span>${n}</span> <span class="sb-para__text">${italic(p)}</span></p>`;
  }).join("\n");
}

export function sourcesHtml(indent = "            ") {
  return SOURCES.map((s) => `${indent}<li><a href="${s.url}">${esc(s.name)}</a></li>`).join("\n");
}

export function inject(html) {
  return html
    .replace(/(<!-- PARAGRAPHS:START[^>]*-->\n)[\s\S]*?(\s*<!-- PARAGRAPHS:END -->)/, `$1${paragraphsHtml()}$2`)
    .replace(/(<!-- SOURCES:START[^>]*-->\n)[\s\S]*?(\s*<!-- SOURCES:END -->)/, `$1${sourcesHtml()}$2`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = new URL("../index.html", import.meta.url);
  writeFileSync(file, inject(readFileSync(file, "utf8")));
  console.log("index.html updated from js/reading.js");
}
