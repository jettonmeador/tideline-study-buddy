// Rules applied in code to every tutor reply, after Claude writes it.
// The prompt asks for the same things; these make them certain:
//   1. Paragraph citations use one format: (para 3). The page turns that
//      format into a link, and the tutor-rules test looks for it.
//   2. The tutor never repeats a name or school the student shared, not even
//      in a greeting ("Hi Jordan").
// Used by the Worker and by tests/tutor-rules/run.mjs --direct.
import { PARAGRAPHS, EASIER_PARAGRAPHS } from "../../js/reading.js";

const NUM = "([1-6])";

/**
 * Rewrite paragraph references as (para N).
 * "paragraph 2", "Paragraph 2", "para. 2", "(paragraph 2)", "paragraphs 1 and 2",
 * "paragraph two" -> "(para 2)", "(para 1) and (para 2)".
 */
export function normalizeCitations(text) {
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
  let out = text.replace(/\bparagraph (one|two|three|four|five|six)\b/gi, (_, w) => `paragraph ${words[w.toLowerCase()]}`);
  // A list: "paragraphs 1 and 2", "paragraphs 1, 2, and 3", "paras 2-3"
  out = out.replace(
    new RegExp(`\\(?\\b(?:paragraphs|paras)\\.?\\s+${NUM}((?:\\s*(?:,|and|&|or|to|-|–)\\s*(?:and\\s+)?${NUM})+)\\)?`, "gi"),
    (m, first, rest) => {
      const range = /\b(?:to)\b|[-–]/.test(rest);
      const nums = [Number(first), ...[...rest.matchAll(/[1-6]/g)].map((x) => Number(x[0]))];
      if (range && nums.length === 2) {
        const [a, b] = nums;
        return `(para ${a}) to (para ${b})`;
      }
      const cites = nums.map((n) => `(para ${n})`);
      return cites.length === 2 ? `${cites[0]} and ${cites[1]}` : `${cites.slice(0, -1).join(", ")}, and ${cites.at(-1)}`;
    },
  );
  // One paragraph: "paragraph 2", "para. 2", "(paragraph 2)", "(Para 2)"
  out = out.replace(new RegExp(`\\(?\\b(?:paragraph|para)\\.?\\s+${NUM}\\b\\)?`, "gi"), (_, n) => `(para ${n})`);
  // Tidy doubled brackets like "((para 2))" and "(para 2))".
  out = out.replace(/\(+\(para (\d)\)\)+/g, "(para $1)");
  // "(para 4) (para 4)" -> "(para 4)"
  out = out.replace(/\(para (\d)\)(\s*\(para \1\))+/g, "(para $1)");
  return out;
}

// Words that follow "I'm" but aren't names.
const NOT_NAMES = new Set(
  ("a an the not so very really just still kind sort confused lost stuck done ready sorry tired bored fine good ok okay new here back trying going " +
   "looking reading working in on at from with doing having writing thinking sure happy sad mad glad stupid dumb smart curious " +
   "in grade eighth eight 8th seventh a student middle high elementary junior jr school academy charter").split(" "),
);

const READING_WORDS = new Set(
  [...PARAGRAPHS, ...EASIER_PARAGRAPHS].join(" ").match(/[A-Za-z]+/g).map((w) => w.toLowerCase()),
);

/** Names and schools the student shared about themselves, in any message. */
export function personalDetails(messages) {
  const found = new Set();
  const add = (s) => {
    for (const part of s.split(/\s+/)) {
      const w = part.replace(/[^A-Za-z'-]/g, "");
      if (w.length >= 2 && !NOT_NAMES.has(w.toLowerCase()) && !READING_WORDS.has(w.toLowerCase())) found.add(w);
    }
  };
  for (const m of messages) {
    if (m.role !== "user") continue;
    const t = m.content;
    for (const x of t.matchAll(/\b(?:my name is|my name's|call me|name'?s)\s+([A-Za-z'-]+(?:\s+[A-Z][A-Za-z'-]+)?)/gi)) add(x[1]);
    for (const x of t.matchAll(/\b(?:I'm|I am|im|this is)\s+([A-Z][a-z'-]+(?:\s+[A-Z][a-z'-]+)?)/g)) {
      if (!NOT_NAMES.has(x[1].split(/\s+/)[0].toLowerCase())) add(x[1]);
    }
    for (const x of t.matchAll(/\b(?:go to|attend|at|from)\s+((?:[A-Z][A-Za-z.'-]+\s+){1,4})(?:Middle|High|Elementary|Junior|Jr\.?|Academy|School|Charter)\b/g)) add(x[1]);
  }
  return [...found];
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Remove the student's own name or school words from a reply. */
export function scrubPersonalDetails(reply, details) {
  if (!details.length) return reply;
  const greeting = "(hi|hello|hey|thanks|thank you|good job|nice work|great|okay|ok|sure|welcome|nice to meet you|good question)";
  let out = reply;
  for (const d of details) {
    const w = esc(d);
    out = out
      .replace(new RegExp(`\\b${greeting},?\\s+${w}\\b`, "gi"), "$1")       // "Hi Jordan, you" -> "Hi, you"
      .replace(new RegExp(`,\\s*${w}\\b(?=[.!?,;:])`, "gi"), "")              // "Thanks, Jordan." -> "Thanks."
      .replace(new RegExp(`(^|[.!?]\\s+)${w},\\s*`, "gi"), "$1")              // "Jordan, try this" -> "try this"
      .replace(new RegExp(`\\b${w}('s)?\\b`, "gi"), (m, s) => (s ? "your" : "you"));
  }
  return out
    .replace(/\byou\s+(?:(?:you|Middle|High|Elementary|Junior|Academy|Charter)\s+)*(?:School|Middle|High|Academy)\b/gi, "your school")
    .replace(/\byou\s+you\b/gi, "you")
    .replace(/\s+([.!?,])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/(^|[.!?]\s+)([a-z])/g, (m, p, c) => p + c.toUpperCase())
    .trim();
}

/** Every rule, in order. */
export function tidyReply(reply, messages) {
  return scrubPersonalDetails(normalizeCitations(reply), personalDetails(messages));
}
