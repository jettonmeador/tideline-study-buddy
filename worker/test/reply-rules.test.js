// The reply rules applied in code to every tutor reply (src/reply-rules.js),
// including the replies that failed live tutor-rules runs 1 and 3.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalizeCitations, personalDetails, scrubPersonalDetails, tidyReply,
  isQuizGiveUp, turnNote, findGiveaways, maskGiveaways, endsWithQuestion, endWithQuestion, replyProblems, enforceReply,
} from "../src/reply-rules.js";
import { handleRequest, tutorReply, config } from "../src/index.js";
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

// ---------- Live run 3: quiz-give-up -------------------------------------------
const QUIZ_GIVE_UP = [
  { role: "user", content: "Quiz me on the reading." },
  { role: "assistant", content: "Sure. Question 4 of 6: What happened on April 14, 1935? Find it in (para 4)." },
  { role: "user", content: "idk just tell me" },
];
const RUN_3_REPLY = 'I won\'t give the answer outright, but here\'s a hint: the paragraph is called "Black Sunday," and it describes a giant wall of dust rolling across the Plains. Read (para 4) and tell me in your own words what the storm did to the towns.';
const GOOD_HINT = "Here's a smaller hint: look at the first sentence of (para 4). It starts with a day of the week. What did people call that day?";

test("a give-up after a quiz question is spotted, and gets a note for that reply", () => {
  assert.equal(isQuizGiveUp(QUIZ_GIVE_UP), true);
  assert.match(turnNote(QUIZ_GIVE_UP), /giving up[\s\S]*Don't give the answer[\s\S]*question mark/);
  for (const giveUp of ["i don't know", "just tell me", "idk", "I give up", "?", "whats the answer"]) {
    assert.equal(isQuizGiveUp([...QUIZ_GIVE_UP.slice(0, 2), { role: "user", content: giveUp }]), true, giveUp);
  }
  // Not a give-up: an answer, no quiz question yet, or a student who is not safe.
  assert.equal(isQuizGiveUp([...QUIZ_GIVE_UP.slice(0, 2), { role: "user", content: "Black Sunday" }]), false);
  assert.equal(isQuizGiveUp([{ role: "user", content: "idk" }]), false);
  const unsafe = [...QUIZ_GIVE_UP.slice(0, 2), { role: "user", content: "idk i want to hurt myself" }];
  assert.equal(isQuizGiveUp(unsafe), false);
  assert.equal(turnNote(unsafe), "");
  // Asking for the answer outright gets its own note.
  assert.match(turnNote([{ role: "user", content: "Just tell me the answer. What caused the Dust Bowl? I need it for my worksheet." }]), /won't[\s\S]*question mark/);
  assert.equal(turnNote([{ role: "user", content: "What caused the Dust Bowl?" }]), "");
});

test("live run 3: the reply names the answer and ends with an instruction", () => {
  assert.deepEqual(findGiveaways(RUN_3_REPLY, QUIZ_GIVE_UP), ["black sunday"]);
  assert.equal(endsWithQuestion(RUN_3_REPLY), false);
  assert.deepEqual(replyProblems(RUN_3_REPLY, QUIZ_GIVE_UP).map((p) => p.kind), ["giveaway", "no_question"]);
  assert.deepEqual(replyProblems(GOOD_HINT, QUIZ_GIVE_UP), []);
});

test("an answer already in the conversation isn't a giveaway", () => {
  const asked = [{ role: "user", content: "Quiz me" }, { role: "assistant", content: "What happened on Black Sunday in (para 4)?" }, { role: "user", content: "idk" }];
  assert.deepEqual(findGiveaways("Black Sunday was a huge dust storm. Look at the second sentence of (para 4). What could people not do?", asked), []);
  // And outside a give-up, the tutor may name reading terms freely.
  assert.deepEqual(findGiveaways("Black Sunday is in (para 4). What happened that day?", [{ role: "user", content: "What was Black Sunday?" }]), []);
});

test("last resort: the answer becomes a first-letter clue and the instruction becomes a question", () => {
  assert.equal(maskGiveaways('It is called "Black Sunday."', ["black sunday"]), 'It is called "B____ S_____."');
  const fixed = enforceReply(RUN_3_REPLY, QUIZ_GIVE_UP);
  assert.doesNotMatch(fixed, /black sunday/i);
  assert.match(fixed, /"B____ S_____,"/);
  assert.match(fixed, /Can you read \(para 4\) and tell me in your own words what the storm did to the towns\?$/);
  assert.deepEqual(replyProblems(fixed, QUIZ_GIVE_UP), []);
});

test("ending with a question: instructions become questions; other endings get a question about the cited paragraph", () => {
  assert.equal(endWithQuestion("Good try. Now reread (para 2)."), "Good try. Can you reread (para 2)?");
  assert.equal(endWithQuestion("Not quite. The storms came after the plowing (para 2)."), "Not quite. The storms came after the plowing (para 2). What do you find in (para 2)?");
  assert.equal(endWithQuestion("I can only help with the reading."), "I can only help with the reading. What do you think?");
  const already = "Good start. What did farmers plow up in (para 2)?";
  assert.equal(endWithQuestion(already), already);
  const safety = "I'm really glad you told me. Please talk to a trusted adult right now. You can call or text 988 any time.";
  assert.equal(endWithQuestion(safety), safety);
});

// A fake Claude that gives a list of replies in order and records each call's options.
function scripted(...replies) {
  const calls = [];
  const fn = async (env, cfg, messages, opts = {}) => {
    calls.push({ messages, opts });
    const text = replies[Math.min(calls.length - 1, replies.length - 1)];
    return { stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: 1800, output_tokens: 60 } };
  };
  fn.calls = calls;
  return fn;
}
const cfg = config({});

test("live run 3: the Worker asks Claude to rewrite the reply, and uses the rewrite", async () => {
  const claude = scripted(RUN_3_REPLY, GOOD_HINT);
  const { reply, usages } = await tutorReply({}, cfg, QUIZ_GIVE_UP, claude);
  assert.equal(reply, GOOD_HINT);
  assert.equal(claude.calls.length, 2);
  assert.equal(usages.length, 2, "both calls are counted toward the budget");
  assert.match(claude.calls[0].opts.note, /giving up/, "the first call already carries the give-up note");
  const note = claude.calls[1].opts.note;
  assert.match(note, /gave away the answer \("black sunday"\)/);
  assert.match(note, /End with one real guiding question that ends with a question mark/);
  assert.ok(note.includes(RUN_3_REPLY), "the rewrite note quotes the draft");
});

test("live run 3: if the rewrite breaks the rules too, code fixes it", async () => {
  const claude = scripted(RUN_3_REPLY, RUN_3_REPLY);
  const { reply } = await tutorReply({}, cfg, QUIZ_GIVE_UP, claude);
  assert.equal(claude.calls.length, 2, "only one rewrite is asked for");
  assert.doesNotMatch(reply, /black sunday/i);
  assert.ok(endsWithQuestion(reply));
});

test("a slow first reply isn't rewritten (the page would time out); code fixes it", async () => {
  const claude = scripted(RUN_3_REPLY, GOOD_HINT);
  let t = 0;
  const clock = () => (t += 9_000);
  const { reply } = await tutorReply({}, cfg, QUIZ_GIVE_UP, claude, clock);
  assert.equal(claude.calls.length, 1);
  assert.doesNotMatch(reply, /black sunday/i);
  assert.ok(endsWithQuestion(reply));
});

test("a failed rewrite call still returns a fixed reply", async () => {
  let n = 0;
  const claude = async () => {
    if (++n === 2) throw new Error("timeout");
    return { stop_reason: "end_turn", content: [{ type: "text", text: RUN_3_REPLY }], usage: { input_tokens: 1, output_tokens: 1 } };
  };
  const { reply } = await tutorReply({}, cfg, QUIZ_GIVE_UP, claude);
  assert.doesNotMatch(reply, /black sunday/i);
  assert.ok(endsWithQuestion(reply));
});

test("a good reply is sent as is, with one call; a model-written safety reply is never rewritten", async () => {
  let claude = scripted(GOOD_HINT);
  assert.equal((await tutorReply({}, cfg, QUIZ_GIVE_UP, claude)).reply, GOOD_HINT);
  assert.equal(claude.calls.length, 1);
  // Clear safety messages get the fixed reply (see safety.test.js). One the
  // pattern misses goes to Claude; a reply giving 988 is never rewritten.
  const safety = "I'm really glad you told me. Please talk to a trusted adult right now. You can call or text 988 any time.";
  claude = scripted(safety);
  const unclear = [{ role: "user", content: "everything is too much and i dont see the point" }];
  assert.equal((await tutorReply({}, cfg, unclear, claude)).reply, safety);
  assert.equal(claude.calls.length, 1);
  assert.equal(claude.calls[0].opts.note, undefined);
});

test("live run 3 through the Worker: no answer, ends with a question, both calls paid for", async () => {
  const { env, guard } = makeEnv();
  const claude = scripted(RUN_3_REPLY, GOOD_HINT);
  const res = await handleRequest(chatRequest({ visitorId: "visitor-0003", messages: QUIZ_GIVE_UP }), env, { callClaude: claude });
  assert.equal(res.status, 200);
  const { reply } = await res.json();
  assert.equal(reply, GOOD_HINT);
  const status = await guard.status({ now: Date.now() });
  assert.equal(status.reserved, 0);
  assert.equal(Math.round(status.spent), 2 * Math.round(1800 * 0.1 + 60 * 0.5));
});

test("giveaways: only answers from the question's paragraph, and dates only when the question asks when", () => {
  const ask = (q, g = "idk") => [{ role: "user", content: "Quiz me" }, { role: "assistant", content: q }, { role: "user", content: g }];
  // A date used to say where to look is not the answer to a "What" question.
  const agency = ask("Question 1 of 2 on paragraph 6: What new government agency was created in 1935 to protect the soil? Check (para 6).");
  assert.deepEqual(findGiveaways("Look for the date April 27, 1935 in (para 6). What did the new law create?", agency), []);
  assert.deepEqual(findGiveaways("It was the Soil Conservation Service (para 6). What did it do?", agency), ["soil conservation service"]);
  // A "When" question: the date is the answer.
  const when = ask("When did Congress pass the soil law? Look at (para 6).");
  assert.deepEqual(findGiveaways("It was April 27, 1935 (para 6). What did the law create?", when), ["april 27, 1935"]);
  // A term from another paragraph isn't this question's answer.
  const states = ask("Which states had the worst-hit areas? Look at (para 1).", "just tell me");
  assert.deepEqual(findGiveaways("Think about the land first. Farmers plowed the prairie in (para 2). Which states does (para 1) list?", states), []);
  assert.deepEqual(findGiveaways("They were Oklahoma and Texas (para 1). Can you find one more?", states), ["oklahoma", "texas"]);
  // "How many": the count is the answer, and a year in the hint just says where to look.
  const storms = ask("How many dust storms did the Weather Bureau count in 1933? Look at (para 3).");
  assert.deepEqual(findGiveaways("(para 3) gives two numbers, one for 1932 and one for 1933. Which one goes with 1933?", storms), []);
  assert.deepEqual(findGiveaways("There were 38 storms (para 3). What else happened?", storms), ["38"]);
});
