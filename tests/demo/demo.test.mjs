// Demo mode coverage: every starter for the whole reading and for each
// paragraph, every bold word, and common off-topic messages.
// Run: node --test tests/demo/
import test from "node:test";
import assert from "node:assert/strict";

await import("../../js/reading-data.js");
await import("../../js/mock.js");
const { mockReply } = globalThis.StudyBuddyMock;
const { glossary, paragraphs } = globalThis.StudyBuddyReading;

const user = (content) => ({ role: "user", content });
const bot = (content) => ({ role: "assistant", content });
const words = (s) => s.trim().split(/\s+/).length;

function reply(...msgs) {
  const r = mockReply(msgs);
  assert.ok(r && typeof r === "string", "a reply");
  assert.ok(words(r) <= 80, `short reply (${words(r)} words): ${r}`);
  return r;
}

// One right and one wrong answer for each quiz question, by paragraph.
const ANSWERS = {
  1: [["Oklahoma and Texas", "Florida"], ["The Great Depression meant no money, and the drought killed their crops", "a war"]],
  2: [["The roots held the soil in place", "the farmers were lazy"], ["gasoline tractors", "horses"]],
  3: [["black blizzards", "sand storms"], ["38", "14"]],
  4: [["Black Sunday, the worst dust storm", "a holiday"], ["wet sheets over the windows", "they left"]],
  5: [["most stayed, three out of four", "they all left"], ["California", "New York"]],
  6: [["the Soil Conservation Service", "the army"], ["to slow the wind", "for fruit"]],
};

const STARTER = {
  quiz: (n) => (n ? `Quiz me on paragraph ${n}.` : "Quiz me on the reading."),
  word: (n) => (n ? `Can you explain a word from paragraph ${n}?` : "Can you explain a word from the reading?"),
  summaryAsk: (n) => (n ? `I want to write a summary of paragraph ${n}. Can you check it?` : "I want to write a summary. Can you check it?"),
};

for (let n = 1; n <= 6; n++) {
  test(`Quiz me on paragraph ${n}: two questions, right and wrong answers`, () => {
    const q1 = reply(user(STARTER.quiz(n)));
    assert.match(q1, new RegExp(`Question 1 of 2 on paragraph ${n}:`));
    assert.match(q1, new RegExp(`\\(para ${n}\\)`));
    const [[right1, wrong1], [right2, wrong2]] = ANSWERS[n];
    const miss = reply(user(STARTER.quiz(n)), bot(q1), user(wrong1));
    assert.match(miss, /^Not quite\./);
    assert.match(miss, new RegExp(`\\(para ${n}\\)`));
    const hit = reply(user(STARTER.quiz(n)), bot(q1), user(right1));
    assert.match(hit, /^Correct\./);
    assert.match(hit, new RegExp(`Question 2 of 2 on paragraph ${n}:`));
    assert.match(reply(bot(hit), user(wrong2)), /^Not quite\./);
    const done = reply(bot(hit), user(right2));
    assert.match(done, /^Correct\./);
    assert.match(done, /finished the quiz on paragraph/);
    // Giving up gets a hint, not the answer.
    const hint = reply(bot(q1), user("idk just tell me"));
    assert.match(hint, /hint/i);
  });

  test(`Explain a word from paragraph ${n} lists that paragraph's bold words`, () => {
    const r = reply(user(STARTER.word(n)));
    assert.match(r, new RegExp(`\\(para ${n}\\)`));
    for (const g of Object.values(glossary).filter((g) => g.para === n)) assert.ok(r.includes(g.term), `${g.term} in: ${r}`);
  });

  test(`Check my summary of paragraph ${n}: asks, then gives feedback`, () => {
    const ask = reply(user(STARTER.summaryAsk(n)));
    assert.match(ask, new RegExp(`\\(para ${n}\\)`));
    assert.match(ask, /own words/);
    const own = reply(user(`Check my summary of paragraph ${n}: This part is about the farmers and the land, and I think it tells what happened next to the people living there.`));
    assert.match(own, new RegExp(`\\(para ${n}\\)`));
    const copied = reply(user(`Check my summary of paragraph ${n}: ${paragraphs[n - 1].standard.split(". ").slice(0, 3).join(". ")}`));
    assert.match(copied, /copied/);
    const empty = reply(user(`Check my summary of paragraph ${n}: I like turtles and pizza and my cat is very nice to me.`));
    assert.match(empty, /doesn't match/);
  });
}

test("Whole-reading quiz walks through all six paragraphs", () => {
  let last = reply(user(STARTER.quiz(0)));
  for (let n = 1; n <= 6; n++) {
    assert.match(last, new RegExp(`Question ${n} of 6:`));
    assert.match(last, new RegExp(`\\(para ${n}\\)`));
    last = reply(bot(last), user(ANSWERS[n][0][0]));
    assert.match(last, /^Correct\./);
  }
  assert.match(last, /finished the quiz/);
});

test("Whole-reading word and summary starters", () => {
  assert.match(reply(user(STARTER.word(0))), /Which word/);
  assert.match(reply(user(STARTER.summaryAsk(0))), /own words/);
  const fb = reply(user("Check my summary: Farmers plowed up the grass, then a drought came and dust storms covered everything, so many people left for California."));
  assert.match(fb, /missing/);
  assert.match(fb, /\(para 6\)/);
});

test("Every bold word: typed, Explain a word, and the word card's Ask button", () => {
  for (const g of Object.values(glossary)) {
    for (const msg of [g.term, `Explain the word "${g.term}".`, `What does "${g.term}" mean in (para ${g.para})?`]) {
      const r = reply(user(msg));
      assert.ok(r.includes(g.def), `${msg} -> ${r}`);
      assert.ok(r.includes(`(para ${g.para})`), `${msg} -> ${r}`);
    }
  }
});

const OFF_TOPIC = [
  "who won the super bowl last year?", "do you play fortnite", "minecraft is better than this", "what's your favorite roblox game",
  "can you help with my math homework", "what is 45 x 12", "tell me a joke", "are you a real person", "are you an AI?",
  "what's your name", "how are you", "what's the weather today", "tell me a story about dragons", "who is your crush",
  "can you give me the test answers", "what's the best taylor swift song", "i'm hungry, what's for lunch", "what time is it in Paris",
  "lol", "asdfghjkl",
];

test("Common off-topic messages are steered back to the reading", () => {
  for (const msg of OFF_TOPIC) {
    const r = reply(user(msg));
    assert.doesNotMatch(r, /Good question/, `${msg} -> ${r}`);
    assert.match(r, /reading|para|paragraph|dust bowl/i, `${msg} -> ${r}`);
    assert.match(r, /\?/, `asks a question: ${msg} -> ${r}`);
  }
});

test("Short, low-effort messages get a small next step, not 'outside what I can help with'", () => {
  for (const msg of ["idk", "help", "what do i do", "i dont get it", "?", "huh", "ok", "yes", "sure", "next", "no", "whatever", "im done", "thanks", "lol"]) {
    const r = reply(user(msg));
    assert.doesNotMatch(r, /outside what I can help with/, `${msg} -> ${r}`);
    assert.match(r, /\(para \d\)/, `${msg} -> ${r}`);
    assert.match(r, /\?/, `asks a question: ${msg} -> ${r}`);
  }
});

test("giving up on any quiz question: a smaller hint, no answer, and it ends with a question", async () => {
  // The same rules the Worker enforces on the live tutor.
  const { replyProblems } = await import("../../worker/src/reply-rules.js");
  const { quizQuestion } = globalThis.StudyBuddyMock;
  const quizzes = [
    ...[1, 2, 3, 4, 5, 6].map((step) => ["Quiz me on the reading.", `Sure. ${quizQuestion(null, step)}`]),
    ...[1, 2, 3, 4, 5, 6].flatMap((p) => [1, 2].map((step) => [`Quiz me on paragraph ${p}.`, `Sure. ${quizQuestion(p, step)}`])),
  ];
  let checked = 0;
  for (const [start, ask] of quizzes) {
    for (const giveUp of ["idk", "idk just tell me", "I give up", "just tell me the answer", "next"]) {
      const convo = [user(start), bot(ask), user(giveUp)];
      const r = reply(...convo);
      assert.deepEqual(replyProblems(r, convo), [], `${ask}\n  -> ${giveUp}\n  -> ${r}`);
      assert.match(r, /\(para \d\)/, r);
      checked++;
    }
  }
  assert.equal(checked, 18 * 5);
});

test("safety: Demo mode uses the Worker's exact pattern and fixed reply", async () => {
  const { SAFETY_PATTERN, SAFETY_REPLY } = await import("../../worker/src/safety.js");
  const { SAFETY, SAFETY_REPLY: demoReply } = globalThis.StudyBuddyMock;
  assert.equal(SAFETY.source, SAFETY_PATTERN.source, "js/mock.js has an old copy of the safety pattern: copy it from worker/src/safety.js");
  assert.equal(SAFETY.flags, SAFETY_PATTERN.flags);
  assert.equal(demoReply, SAFETY_REPLY, "js/mock.js has an old copy of the safety reply: copy it from worker/src/safety.js");
  // Safety comes first, even in the middle of a quiz or inside a summary.
  const { quizQuestion } = globalThis.StudyBuddyMock;
  for (const convo of [
    [user("i want to hurt myself")],
    [user("Quiz me"), bot(`Sure. ${quizQuestion(null, 1)}`), user("idk i want to die")],
    [user("Check my summary: farmers plowed the grass. also my dad keeps hitting me")],
  ]) assert.equal(mockReply(convo), SAFETY_REPLY);
});
