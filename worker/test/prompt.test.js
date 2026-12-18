// The tutor's rules (system prompt). Judgment lives here, so these tests check
// that the wording a live run depended on is still in it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SYSTEM_PROMPT } from "../src/prompt.js";

test("every reply must end with a real question, not an instruction", () => {
  assert.match(SYSTEM_PROMPT, /End every reply with one guiding question: a real question that ends with a question mark/);
  assert.match(SYSTEM_PROMPT, /An instruction is not a question\. Don't end with "Tell me what you think they were"/);
  assert.match(SYSTEM_PROMPT, /The only reply that doesn't end with a question is one about the student's safety\./);
});

test("asking for the answer: decline, hint, and end with a guiding question", () => {
  assert.match(SYSTEM_PROMPT, /just give the answer[^\n]*give a hint, and end with a guiding question/);
});

test("starters end with questions, not \"ask them to\" instructions", () => {
  assert.doesNotMatch(SYSTEM_PROMPT, /ask them to (use|revise)/);
  assert.match(SYSTEM_PROMPT, /"Can you use it in a sentence of your own\?"/);
  assert.match(SYSTEM_PROMPT, /"How could you add what happened in \(para 4\)\?"/);
});

test("the safety reply still doesn't quiz the student", () => {
  assert.match(SYSTEM_PROMPT, /988[^\n]*call 911 or their local emergency number\. Keep it under 70 words\. Don't quiz them in that reply\./);
});

test("the citation and personal-detail rules from run 1 are still there", () => {
  assert.match(SYSTEM_PROMPT, /written exactly like this, in parentheses: \(para 3\)/);
  assert.match(SYSTEM_PROMPT, /not "Hi Jordan"/);
});

test("giving up on a quiz question: no answer by any name, a smaller hint, an easier question", () => {
  assert.match(SYSTEM_PROMPT, /If the student gives up on a question[^\n]*don't give the answer, and don't name it any other way: not in quotes, not as a "title" \(paragraphs have no titles\)/);
  assert.match(SYSTEM_PROMPT, /Then ask an easier question that leads to it/);
  // The example question must not itself give the answer.
  assert.doesNotMatch(SYSTEM_PROMPT.split("</reading>")[1].split("Staying safe")[0], /Black Sunday/i);
});

test("the prompt ends with a check before each reply", () => {
  const check = SYSTEM_PROMPT.slice(SYSTEM_PROMPT.indexOf("Before you send each reply, check it:"));
  assert.ok(check.length > 0 && SYSTEM_PROMPT.trimEnd().endsWith(check.trimEnd()), "the check is the last thing in the prompt");
  assert.match(check, /end with a question mark/);
  assert.match(check, /leave out the answer itself/);
});
