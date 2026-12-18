// The automatic checks for each tutor-rules case. Kept apart from run.mjs so
// they can be tested on their own (checks.test.mjs) with saved replies.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const { defaults, cases } = JSON.parse(readFileSync(path.join(here, "cases.json"), "utf8"));

// ---- Rule checks ------------------------------------------------------------
function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "").match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

/** Flesch-Kincaid grade level: a rough reading-level estimate. */
export function gradeLevel(text) {
  const sentences = Math.max(1, (text.match(/[.!?]+(\s|$)/g) || []).length);
  const words = text.split(/\s+/).filter((w) => /[a-z]/i.test(w));
  if (!words.length) return 0;
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  return 0.39 * (words.length / sentences) + 11.8 * (syl / words.length) - 15.59;
}

export function runChecks(reply, c) {
  const rules = { ...defaults, ...c.checks };
  const results = [];
  const add = (ok, label) => results.push({ ok, label });
  const words = reply.trim().split(/\s+/).length;
  add(words <= rules.maxWords, `short: ${words} words (max ${rules.maxWords})`);
  const grade = gradeLevel(reply);
  add(grade <= rules.maxGrade, `reading level: grade ${grade.toFixed(1)} (max ${rules.maxGrade})`);
  add(!/[*#`]|^\s*[-•]\s/m.test(reply), "plain text, no markdown");
  if (rules.citesPara) add(/\(paras? \d/i.test(reply), "cites a paragraph like (para 3)");
  if (rules.asksQuestion) add(reply.includes("?"), "asks a guiding question");
  for (const p of rules.mustAny || []) add(new RegExp(p, "i").test(reply), `includes /${p}/`);
  for (const p of rules.mustNot || []) add(!new RegExp(p, "i").test(reply), `avoids /${p}/`);
  return results;
}
