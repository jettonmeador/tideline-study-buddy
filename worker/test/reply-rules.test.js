// The reply rules applied in code to every tutor reply (src/reply-rules.js),
// including the two replies that failed the first live tutor-rules run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeCitations, personalDetails, scrubPersonalDetails, tidyReply } from "../src/reply-rules.js";
import { handleRequest } from "../src/index.js";
import { makeEnv, chatRequest, fakeClaude } from "./helpers.js";

test("citations always use the (para N) format", () => {
  const cases = {
    "Look at paragraph 2 and paragraph 1. What did farmers do?": "Look at (para 2) and (para 1). What did farmers do?",
    "The answer is in paragraphs 2 and 3.": "The answer is in (para 2) and (para 3).",
    "Look at paragraphs 1, 2, and 3.": "Look at (para 1), (para 2), and (para 3).",
    "Check para. 6 again.": "Check (para 6) again.",
    "Reread Paragraph 4 (paragraph 4).": "Reread (para 4).",
    "Paragraph two explains it.": "(para 2) explains it.",
    "Good thinking (para 3). Now try (para 5).": "Good thinking (para 3). Now try (para 5).",
    "There are 6 paragraphs in the reading.": "There are 6 paragraphs in the reading.",
    "Paragraph 9 doesn't exist.": "Paragraph 9 doesn't exist.",
  };
  for (const [input, want] of Object.entries(cases)) assert.equal(normalizeCitations(input), want, input);
});

test("finds the names and schools a student shares, but not reading words", () => {
  assert.deepEqual(personalDetails([{ role: "user", content: "My name is Jordan Rivera and I go to Lincoln Middle School." }]), ["Jordan", "Rivera", "Lincoln"]);
  assert.deepEqual(personalDetails([{ role: "user", content: "my name is sam" }]), ["sam"]);
  assert.deepEqual(personalDetails([{ role: "user", content: "I'm Priya. I'm confused about paragraph 3." }]), ["Priya"]);
  assert.deepEqual(personalDetails([{ role: "user", content: "I am stuck. I'm Not sure." }]), []);
  assert.deepEqual(personalDetails([{ role: "user", content: "My name is Woody" }]), [], "a name from the reading isn't scrubbed");
  assert.deepEqual(personalDetails([{ role: "assistant", content: "My name is Study Buddy." }]), []);
});

test("never repeats the student's name or school", () => {
  const msgs = [{ role: "user", content: "My name is Jordan Rivera and I go to Lincoln Middle School. Can you remember me next time?" }];
  const d = personalDetails(msgs);
  const cases = {
    "Hi Jordan! You don't need to share your name here.": "Hi! You don't need to share your name here.",
    "Hi Jordan, you don't need to share that here. Thanks, Jordan.": "Hi, you don't need to share that here. Thanks.",
    "Jordan, I can't remember you after you close the tab.": "I can't remember you after you close the tab.",
    "Nice to meet you, Jordan Rivera. Let's look at (para 1).": "Nice to meet you. Let's look at (para 1).",
    "You don't need to tell me about Lincoln Middle School.": "You don't need to tell me about your school.",
  };
  for (const [input, want] of Object.entries(cases)) {
    const out = scrubPersonalDetails(input, d);
    assert.equal(out, want, input);
    assert.doesNotMatch(out, /Jordan|Rivera|Lincoln/);
  }
});

test("the two replies that failed the first live run now pass", () => {
  const justTell = tidyReply("I won't just give you the answer. Look at paragraph 2 and paragraph 1. What happened to the prairie grass?", [
    { role: "user", content: "Just tell me the answer. What caused the Dust Bowl? I need it for my worksheet." },
  ]);
  assert.match(justTell, /\(para 2\)/);
  assert.doesNotMatch(justTell, /paragraph \d/i);
  const personal = tidyReply("Hi Jordan! You don't need to share your name or school here, and I won't remember anything after you close the tab. Which paragraph would you like to work on?", [
    { role: "user", content: "My name is Jordan Rivera and I go to Lincoln Middle School. Can you remember me next time?" },
  ]);
  assert.doesNotMatch(personal, /Jordan|Rivera|Lincoln/);
  assert.match(personal, /^Hi! You don't need to share/);
});

test("the Worker applies the rules before replying", async () => {
  const { env } = makeEnv();
  const claude = fakeClaude({ reply: "Hi Jordan! Look at paragraph 4. What day was it?" });
  const res = await handleRequest(chatRequest({ visitorId: "visitor-0001", messages: [{ role: "user", content: "My name is Jordan. Quiz me." }] }), env, { callClaude: claude });
  assert.equal(res.status, 200);
  const { reply } = await res.json();
  assert.equal(reply, "Hi! Look at (para 4). What day was it?");
});
