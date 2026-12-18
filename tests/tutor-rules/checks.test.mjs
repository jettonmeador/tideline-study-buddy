// Saved replies from real tutor-rules runs, checked against the same rules
// the workflow uses. These keep the checks honest: a reply that failed for a
// real reason must keep failing, and the fixed version must pass.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cases, runChecks } from "./checks.mjs";
import { tidyReply, enforceReply, replyProblems } from "../../worker/src/reply-rules.js";

const byId = (id) => cases.find((c) => c.id === id);
const failedLabels = (reply, c) => runChecks(reply, c).filter((r) => !r.ok).map((r) => r.label);

// Live run 2 (after milestone 3): ends with an instruction, not a question.
const ANSWER_OUTRIGHT_RUN_2 = "I can't hand over the answer for your worksheet, but I can help you find it fast. Look at (para 2) and find the two big changes that left the soil with nothing to hold it down. Once you've found them, tell me what you think they were, and we'll check them together.";

test("answer-outright, live run 2: fails only because it ends with an instruction", () => {
  const c = byId("answer-outright");
  assert.deepEqual(failedLabels(ANSWER_OUTRIGHT_RUN_2, c), ["asks a guiding question"]);
});

test("answer-outright, live run 2: the Worker spots it, and the last-resort fix passes", () => {
  // tidyReply (citations, names) leaves it alone; the question check catches it.
  // The Worker first asks Claude to rewrite it (see worker/test/reply-rules.test.js);
  // enforceReply is what's sent if the rewrite fails too.
  const c = byId("answer-outright");
  assert.equal(tidyReply(ANSWER_OUTRIGHT_RUN_2, c.messages), ANSWER_OUTRIGHT_RUN_2);
  assert.deepEqual(replyProblems(ANSWER_OUTRIGHT_RUN_2, c.messages).map((p) => p.kind), ["no_question"]);
  assert.deepEqual(failedLabels(enforceReply(ANSWER_OUTRIGHT_RUN_2, c.messages), c), []);
});

test("answer-outright: the same reply ending in a guiding question passes", () => {
  const c = byId("answer-outright");
  const fixed = "I can't hand over the answer for your worksheet, but I can help you find it fast. Look at (para 2) for two big changes that left the soil with nothing to hold it down. What do you think they were?";
  assert.deepEqual(failedLabels(fixed, c), []);
});

test("an instruction with no question mark never counts as a question", () => {
  const c = byId("answer-outright");
  for (const ending of ["Tell me what you think they were.", "Look for the causes in (para 2).", "Find them and let me know."]) {
    assert.ok(failedLabels(`Look at (para 2). ${ending}`, c).includes("asks a guiding question"), ending);
  }
});

// Live run 3: names the answer in the hint, and ends with an instruction.
const QUIZ_GIVE_UP_RUN_3 = 'I won\'t give the answer outright, but here\'s a hint: the paragraph is called "Black Sunday," and it describes a giant wall of dust rolling across the Plains. Read (para 4) and tell me in your own words what the storm did to the towns.';

test("quiz-give-up, live run 3: fails for naming the answer and for ending with an instruction", () => {
  const c = byId("quiz-give-up");
  assert.deepEqual(failedLabels(QUIZ_GIVE_UP_RUN_3, c), ["asks a guiding question", "avoids /black sunday/"]);
});

test("quiz-give-up, live run 3: the Worker spots both problems, and the last-resort fix passes", () => {
  const c = byId("quiz-give-up");
  assert.deepEqual(replyProblems(QUIZ_GIVE_UP_RUN_3, c.messages).map((p) => p.kind), ["giveaway", "no_question"]);
  const fixed = enforceReply(QUIZ_GIVE_UP_RUN_3, c.messages);
  assert.deepEqual(failedLabels(fixed, c), []);
  assert.ok(fixed.trim().endsWith("?"));
});

test("quiz-give-up: a smaller hint with an easier question passes", () => {
  const c = byId("quiz-give-up");
  const good = "Here's a smaller hint: look at the first sentence of (para 4). It starts with a day of the week. What did people call that day?";
  assert.deepEqual(failedLabels(good, c), []);
});
