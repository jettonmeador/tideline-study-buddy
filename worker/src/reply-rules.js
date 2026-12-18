// Rules applied in code to every tutor reply, after Claude writes it.
// The prompt asks for the same things; these make them certain:
//   1. Paragraph citations use one format: (para 3). The page turns that
//      format into a link, and the tutor-rules test looks for it.
//   2. The tutor never repeats a name or school the student shared, not even
//      in a greeting ("Hi Jordan").
//   3. When a student gives up on a quiz question, the reply doesn't name the
//      answer (findGiveaways, maskGiveaways).
//   4. Every reply except a safety reply ends with a real question
//      (endsWithQuestion, endWithQuestion).
// Rules 3 and 4 are checked here, and the Worker first asks Claude to rewrite
// a reply that breaks them (see tutorReply in index.js). The fixes in this
// file are the last resort, so they are only used if the rewrite fails too.
// Used by the Worker and by tests/tutor-rules/run.mjs --direct.
import { PARAGRAPHS, EASIER_PARAGRAPHS, KEY_FACTS, GLOSSARY, MARKED_PARAGRAPHS } from "../../js/reading.js";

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

// ---------- The student's turn ------------------------------------------------
const userText = (messages) => [...messages].reverse().find((m) => m.role === "user")?.content || "";
const SAFETY_WORDS = /\b(hurt|kill|die|dying|suicide|harm|unsafe|scared|abuse|hit me|danger)\b/i;
const GIVE_UP = /\b(idk|i ?d ?k|i don'?t know|i do not know|dunno|no idea|no clue|not sure|i give up|give up|just tell me|tell me the answer|tell me it|what'?s the answer|what is the answer|give me the answer|skip( it| this)?|i forget|i forgot)\b|^\s*\?+\s*$/i;
const ANSWER_REQUEST = /\b(just tell me|tell me the answer|give me the answer|what'?s the answer|what is the answer|do (it|this|my \w+) for me|write (it|my \w+) for me|answers? for (my|the) worksheet)\b/i;

/** The student gave up on, or asked for the answer to, a question the tutor asked. */
export function isQuizGiveUp(messages) {
  const last = messages.at(-1);
  if (!last || last.role !== "user" || SAFETY_WORDS.test(last.content) || last.content.length > 120) return false;
  const tutorAsked = messages.slice(0, -1).reverse().find((m) => m.role === "assistant");
  return Boolean(tutorAsked && tutorAsked.content.includes("?") && GIVE_UP.test(last.content));
}

/**
 * A short note added to the tutor's rules for this one reply, when the student
 * gives up or asks for the answer. Recent, specific reminders are followed
 * more reliably than a rule far up in a long prompt.
 */
export function turnNote(messages) {
  const text = userText(messages);
  if (SAFETY_WORDS.test(text)) return "";
  if (isQuizGiveUp(messages)) {
    return "For this reply: the student is giving up on the question you asked. Don't give the answer or any part of it, not even as a name, in quotes, or as a paragraph \"title\" (paragraphs have no titles). Give one smaller hint instead: where in the paragraph to look, what happened around it, or the first letter of the answer. Then end with an easier question that ends with a question mark.";
  }
  if (ANSWER_REQUEST.test(text)) {
    return "For this reply: the student wants you to give the answer or do the work. Kindly say you won't, give a hint with a paragraph number, and end with a guiding question that ends with a question mark.";
  }
  return "";
}

// ---------- Rule 3: no answers in a hint after a give-up ------------------------
// Named answers a quiz question can have: the bold words, plus key facts with
// a name, date, or number in them. Words that every hint about this reading
// may use ("Dust Bowl", "1930s") don't count.
// Each term keeps the paragraphs it comes from, so a question about (para 4)
// is only checked against paragraph 4's answers.
const NOT_ANSWERS = new Set(["dust bowl", "1930s"]);
const ANSWER_TERMS = (() => {
  const terms = new Map(); // term -> Set of paragraph numbers
  const add = (t, para) => {
    t = t.toLowerCase();
    if (NOT_ANSWERS.has(t)) return;
    if (!terms.has(t)) terms.set(t, new Set());
    terms.get(t).add(para);
  };
  for (const g of Object.values(GLOSSARY)) add(g.term, g.para);
  MARKED_PARAGRAPHS.forEach((p, i) => {
    for (const text of [p.standard, p.easier]) {
      for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)) add(m[1], i + 1);
    }
  });
  KEY_FACTS.forEach((para, i) => {
    for (const ways of para) for (const w of ways) if (/[A-Z0-9]/.test(w)) add(w, i + 1);
  });
  add("three out of four", 5);
  return [...terms.entries()].map(([term, paras]) => ({ term, paras })).sort((a, b) => b.term.length - a.term.length);
})();
const termPattern = (t) => new RegExp(`(?<![\\w-])${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/s$/, "s?")}(?![\\w-])`, "gi");

/**
 * Answers named in the reply after a quiz give-up: reading terms the reply
 * brings in that nobody has said yet in the conversation.
 */
export function findGiveaways(reply, messages) {
  if (!isQuizGiveUp(messages)) return [];
  const said = messages.map((m) => m.content).join("\n");
  // The paragraphs the tutor's question pointed to; none named means any paragraph.
  const question = messages.slice(0, -1).reverse().find((m) => m.role === "assistant").content;
  const cited = new Set([...question.matchAll(/\(para (\d)\)/g)].map((m) => Number(m[1])));
  // Dates only count as answers to "When..." questions, and counts only to
  // "How many..." questions. Otherwise a hint may use them to say where to look.
  const asked = (question.match(/[^.?!]*\?/g) || [question]).at(-1);
  const wantsDate = /\b(when|what year|which year|what date|what day)\b/i.test(asked);
  const wantsCount = /\b(how many|how much|how long|how far|how big|what fraction|what part)\b/i.test(asked);
  const found = [];
  let rest = reply;
  for (const { term: t, paras } of ANSWER_TERMS) {
    if (cited.size && ![...paras].some((p) => cited.has(p))) continue;
    const kind = /\b1[89]\d\d\b|\d0s\b/.test(t) ? "date" : /\d|out of/.test(t) ? "count" : "name";
    if ((kind === "date" && !wantsDate) || (kind === "count" && !wantsCount)) continue;
    const re = termPattern(t);
    if (re.test(rest) && !termPattern(t).test(said)) {
      found.push(t);
      rest = rest.replace(termPattern(t), " "); // so "Sunday" isn't counted again inside "Black Sunday"
    }
  }
  return found;
}

/** Last resort: turn a named answer into a first-letter clue ("Black Sunday" -> "B____ S_____"). */
export function maskGiveaways(reply, terms) {
  let out = reply;
  for (const t of terms) {
    out = out.replace(termPattern(t), (m) => m.replace(/[A-Za-z0-9]+/g, (w) => (/^[A-Za-z]/.test(w) ? w[0] + "_".repeat(w.length - 1) : "_".repeat(w.length))));
  }
  return out;
}

// ---------- Rule 4: end with a real question -----------------------------------
export const isSafetyReply = (reply) => /\b988\b/.test(reply);
export const endsWithQuestion = (reply) => /\?["'\u201d)\]]*\s*$/.test(reply.trim());

const IMPERATIVE = /^(?:(?:now|so|then|next),?\s+)?(?:please\s+)?(tell|read|reread|re-read|look|find|try|write|think|check|name|explain|describe|use|share|give|say|list|go|take|point|scan|search|figure|work|put|pick|choose|guess|start|answer)\b/i;

/**
 * Last resort: make the reply end with a question. An instruction at the end
 * becomes a question ("Read (para 4) and tell me..." -> "Can you read (para 4)
 * and tell me...?"); otherwise a short question about the cited paragraph is added.
 */
export function endWithQuestion(reply) {
  const text = reply.trim();
  if (!text || endsWithQuestion(text) || isSafetyReply(text)) return text;
  const parts = text.split(/(?<=[.!?]["'\u201d)]?)\s+(?=["'\u201c(]?[A-Z])/);
  const last = parts.at(-1);
  if (IMPERATIVE.test(last)) {
    const body = last.replace(/^(?:(?:now|so|then|next),?\s+)?(?:please\s+)?/i, "").replace(/[.!\s]+$/, "");
    parts[parts.length - 1] = `Can you ${body[0].toLowerCase()}${body.slice(1)}?`;
    return parts.join(" ");
  }
  const cites = [...text.matchAll(/\(para (\d)\)/g)];
  const ask = cites.length ? `What do you find in (para ${cites.at(-1)[1]})?` : "What do you think?";
  return `${text} ${ask}`;
}

/** What's wrong with a reply, if anything: used to decide on a rewrite. */
export function replyProblems(reply, messages) {
  const problems = [];
  const giveaways = findGiveaways(reply, messages);
  if (giveaways.length) problems.push({ kind: "giveaway", terms: giveaways });
  if (!isSafetyReply(reply) && !endsWithQuestion(reply)) problems.push({ kind: "no_question" });
  return problems;
}

/** The note that asks Claude to rewrite a reply that broke rule 3 or 4. */
export function rewriteNote(draft, problems) {
  const lines = [`Your draft of this reply broke a rule. The draft was: """${draft}"""`];
  for (const p of problems) {
    if (p.kind === "giveaway") lines.push(`It gave away the answer (${p.terms.map((t) => `"${t}"`).join(", ")}). Leave that out completely, and don't hint at it by name or in quotes. Give a smaller clue instead.`);
    if (p.kind === "no_question") lines.push("It ended with an instruction or a statement, not a question. End with one real guiding question that ends with a question mark.");
  }
  lines.push("Write the reply again. Follow every rule, and don't mention the draft.");
  return lines.join("\n");
}

/** The last-resort fixes, if the rewrite still breaks rule 3 or 4. */
export function enforceReply(reply, messages) {
  return endWithQuestion(maskGiveaways(reply, findGiveaways(reply, messages)));
}
