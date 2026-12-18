// Builds the reading into the page from js/reading.js:
//   - index.html: both versions of each paragraph (standard and easier),
//     with bold words as buttons, and the sources list.
//   - js/reading-data.js: the same text and the word definitions as a plain
//     script, for the page and Demo mode.
// Run after editing js/reading.js:  node scripts/build-reading.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { MARKED_PARAGRAPHS, PARAGRAPHS, EASIER_PARAGRAPHS, GLOSSARY, SOURCES, READING_TITLE } from "../js/reading.js";

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Turn [[shown|key]] markers into bold word buttons. */
function markup(text) {
  return esc(text)
    .replace("The Grapes of Wrath", "<cite>The Grapes of Wrath</cite>")
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, shown, key) => {
      const k = (key || shown).toLowerCase();
      if (!GLOSSARY[k]) throw new Error(`No glossary entry for "${k}"`);
      return `<button type="button" class="sb-term" data-term="${esc(k)}" aria-haspopup="dialog" aria-expanded="false" aria-controls="term-card">${shown}</button>`;
    })
    // Keep quote marks and punctuation on the same line as a bold word.
    .replace(/(&quot;)?(<button [^>]*>[^<]*<\/button>)((?:[.,;:!?]|&quot;)+)?/g, (m, before, btn, after) =>
      before || after ? `<span class="sb-nowrap">${before || ""}${btn}${after || ""}</span>` : btn);
}

export function paragraphsHtml(indent = "          ") {
  return MARKED_PARAGRAPHS.map((p, i) => {
    const n = i + 1;
    return [
      `${indent}<p class="sb-para" id="para-${n}" tabindex="-1">`,
      `${indent}  <span class="sb-para__num"><span class="tl-visually-hidden">Paragraph </span>${n}</span>`,
      `${indent}  <span class="sb-para__text" data-level="standard">${markup(p.standard)}</span>`,
      `${indent}  <span class="sb-para__text" data-level="easier" hidden>${markup(p.easier)}</span>`,
      `${indent}</p>`,
    ].join("\n");
  }).join("\n");
}

export function sourcesHtml(indent = "            ") {
  return SOURCES.map((s) => `${indent}<li><a href="${s.url}">${esc(s.name)}</a></li>`).join("\n");
}

export function readingDataJs() {
  const data = {
    title: READING_TITLE,
    paragraphs: PARAGRAPHS.map((standard, i) => ({ standard, easier: EASIER_PARAGRAPHS[i] })),
    glossary: GLOSSARY,
  };
  return `// Generated from js/reading.js by scripts/build-reading.mjs. Don't edit by hand.\nglobalThis.StudyBuddyReading = ${JSON.stringify(data, null, 2)};\n`;
}

export function inject(html) {
  return html
    .replace(/(<!-- PARAGRAPHS:START[^>]*-->\n)[\s\S]*?(\s*<!-- PARAGRAPHS:END -->)/, `$1${paragraphsHtml()}$2`)
    .replace(/(<!-- SOURCES:START[^>]*-->\n)[\s\S]*?(\s*<!-- SOURCES:END -->)/, `$1${sourcesHtml()}$2`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = new URL("../index.html", import.meta.url);
  writeFileSync(file, inject(readFileSync(file, "utf8")));
  writeFileSync(new URL("../js/reading-data.js", import.meta.url), readingDataJs());
  console.log("index.html and js/reading-data.js updated from js/reading.js");
}
