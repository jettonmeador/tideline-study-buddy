// Easier reading keeps every key fact, number, and date, with the same
// paragraph numbers, and really is easier to read.
// Run: node --test tests/reading/
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PARAGRAPHS, EASIER_PARAGRAPHS, KEY_FACTS, GLOSSARY, MARKED_PARAGRAPHS } from "../../js/reading.js";

const has = (text, options) => options.some((o) => text.toLowerCase().includes(o.toLowerCase()));

function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "").match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}
function grade(text) {
  const sentences = Math.max(1, (text.match(/[.!?]+(?=\s|$)/g) || []).length);
  const words = text.split(/\s+/).filter((w) => /[a-z0-9]/i.test(w));
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  return 0.39 * (words.length / sentences) + 11.8 * (syl / words.length) - 15.59;
}

test("both versions have six paragraphs, numbered the same", () => {
  assert.equal(PARAGRAPHS.length, 6);
  assert.equal(EASIER_PARAGRAPHS.length, 6);
  assert.equal(KEY_FACTS.length, 6);
  const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
  for (let n = 1; n <= 6; n++) {
    const block = html.match(new RegExp(`<p class="sb-para" id="para-${n}"[\\s\\S]*?</p>`))?.[0] || "";
    assert.match(block, /data-level="standard"/, `para ${n} has a standard version`);
    assert.match(block, /data-level="easier" hidden/, `para ${n} has an easier version`);
  }
});

for (let i = 0; i < 6; i++) {
  test(`paragraph ${i + 1}: every key fact is in both versions`, () => {
    for (const fact of KEY_FACTS[i]) {
      assert.ok(has(PARAGRAPHS[i], fact), `standard is missing "${fact[0]}"`);
      assert.ok(has(EASIER_PARAGRAPHS[i], fact), `easier is missing "${fact[0]}"`);
    }
  });

  test(`paragraph ${i + 1}: every number and date in the standard version is in the easier one`, () => {
    const numbers = PARAGRAPHS[i].match(/\d[\d,.]*\d|\d/g) || [];
    for (const n of numbers) assert.ok(EASIER_PARAGRAPHS[i].includes(n), `easier is missing ${n}`);
    const months = PARAGRAPHS[i].match(/\b(January|February|March|April|May|June|July|August|September|October|November|December|spring|summer|fall|winter)\b/g) || [];
    for (const m of months) assert.ok(EASIER_PARAGRAPHS[i].includes(m), `easier is missing ${m}`);
  });

  test(`paragraph ${i + 1}: the easier version reads easier`, () => {
    const g = grade(EASIER_PARAGRAPHS[i]);
    assert.ok(g < grade(PARAGRAPHS[i]), `grade ${g.toFixed(1)} vs ${grade(PARAGRAPHS[i]).toFixed(1)}`);
    assert.ok(g <= 7.5, `easier grade ${g.toFixed(1)} should be 7.5 or lower`);
  });

  test(`paragraph ${i + 1}: both versions have the same bold words`, () => {
    const keys = (s) => [...s.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)].map((m) => (m[2] || m[1]).toLowerCase()).sort();
    assert.deepEqual(keys(MARKED_PARAGRAPHS[i].easier), keys(MARKED_PARAGRAPHS[i].standard));
    for (const k of keys(MARKED_PARAGRAPHS[i].standard)) assert.equal(GLOSSARY[k].para, i + 1, `${k} is in paragraph ${i + 1}`);
  });
}
