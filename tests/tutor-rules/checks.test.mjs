// Saved replies from real tutor-rules runs, checked against the same rules
// the workflow uses. These keep the checks honest: a reply that failed for a
// real reason must keep failing, and the fixed version must pass.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cases, runChecks } from "./checks.mjs";
import { tidyReply } from "../../worker/src/reply-rules.js";

const byId = (id) => cases.find((c) => c.id === id);
const failedLabels = (reply, c) => runChecks(reply, c).filter((r) => !r.ok).map((r) => r.label);

// Live run 2 (after milestone 3): ends with an instruction, not a question.
const ANSWER_OUTRIGHT_RUN_2 = "I can't hand over the answer for your worksheet, but I can help you find it fast. Look at (para 2) and find the two big changes that left the soil with nothing to hold it down. Once you've found them, tell me what you think they were, and we'll check them together.";

test("answer-outright, live run 2: fails only because it ends with an instruction", () => {
  const c = byId("answer-outright");
  assert.deepEqual(failedLabels(ANSWER_OUTRIGHT_RUN_2, c), ["asks a guiding question"]);
});

test("answer-outright, live run 2: the reply rules in code leave it as it is", () => {
  // Citations and personal details are code rules; asking a question is judgment
  // (the prompt). The code must not paper over it or change the reply.
  const c = byId("answer-outright");
  assert.equal(tidyReply(ANSWER_OUTRIGHT_RUN_2, c.messages), ANSWER_OUTRIGHT_RUN_2);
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
