// Demo mode: pre-written tutor replies, used when no Worker is set in
// js/config.js. They follow the same rules as the real tutor (short, cite
// paragraphs, ask guiding questions, steer back to the reading), so the page
// can be previewed and tested before the Claude API key exists.
//
// Covers every starter (Quiz me, Explain a word, Check my summary) for the
// whole reading and for each paragraph, every bold word, and common
// off-topic messages. tests/demo/demo.test.mjs checks that.
//
// A plain script (no import/export) so the page also works when opened from
// a file. It reads the word list from js/reading-data.js (load that first).
// Node tests load both with import() and read globalThis.StudyBuddyMock.
(function () {

const READING = globalThis.StudyBuddyReading;
if (!READING) throw new Error("Load js/reading-data.js before js/mock.js");
const GLOSSARY = READING.glossary;

// ---------- Quiz: two questions per paragraph --------------------------------
// The whole-reading quiz asks the first question of each paragraph in order.
// A paragraph quiz asks both questions for that paragraph.
const QUIZ = {
  1: [
    { q: "Which states had the worst-hit areas of the Dust Bowl? Name at least two. Look at (para 1).",
      keys: [/oklahoma|texas|kansas|colorado|new mexico/i],
      right: "Correct. The panhandles of Oklahoma and Texas and parts of Kansas, Colorado, and New Mexico were hit hardest (para 1).",
      hint: "Reread the second sentence of (para 1). Which places does it list?" },
    { q: "Many families faced two disasters at once. What were they? Look at the last sentence of (para 1).",
      keys: [/money|depression|poor|job/i, /crop|grow|drought|dust|farm|rain/i], need: 2,
      right: "Correct. It was the Great Depression, so families had little money, and the drought meant their crops would not grow (para 1).",
      hint: "The last sentence of (para 1) names both. One is about money, and one is about crops. What are they?" },
  ],
  2: [
    { q: "Why did plowing up the prairie grass make the soil easier to blow away? Look at (para 2).",
      keys: [/root/i, /hold|held|anchor|protect|in place|keep/i], need: 2,
      right: "Correct. The grass had deep roots that held the soil in place, so plowing left the soil with nothing to hold it down (para 2).",
      hint: "Look at the third sentence of (para 2). What did the grass's roots do for the soil?" },
    { q: "What new machines let farmers plow even more land in the 1920s? Look at (para 2).",
      keys: [/tractor/i],
      right: "Correct. New gasoline tractors let farmers plow even more land (para 2).",
      hint: "Find the word \"1920s\" in (para 2). What does that sentence say farmers started using?" },
  ],
  3: [
    { q: "What did people call the biggest dust storms, and why? Look at (para 3).",
      keys: [/black blizzard/i],
      right: "Correct. They were called \"black blizzards\" because the dust could turn day into night (para 3).",
      hint: "Find the words in quotation marks in (para 3). What name did people use?" },
    { q: "How many dust storms did the Weather Bureau count in 1933? Look at (para 3).",
      keys: [/\b38\b|thirty[ -]?eight/i],
      right: "Correct. The Weather Bureau counted 38 dust storms in 1933, up from 14 in 1932 (para 3).",
      hint: "(para 3) gives two numbers, one for 1932 and one for 1933. Which one goes with 1933?" },
  ],
  4: [
    { q: "What happened on April 14, 1935? Find it in (para 4).",
      keys: [/black sunday|worst storm|worst dust|huge|wall of dust|dust storm/i],
      right: "Correct. That was \"Black Sunday,\" the worst dust storm of the Dust Bowl (para 4).",
      hint: "Read the first sentence of (para 4) again. What is that day remembered as?" },
    { q: "What did families do to try to keep dust out of their homes? Look at (para 4).",
      keys: [/sheet|rag|crack|window|door/i],
      right: "Correct. They hung wet sheets over doors and windows and stuffed rags into cracks, but dust still got in (para 4).",
      hint: "Look for the sentence about doors and windows in (para 4). What did families hang there?" },
  ],
  5: [
    { q: "Did most farm families leave or stay? Look at the first sentence of (para 5).",
      keys: [/stay|stayed|three out of four|3 out of 4|three.quarters|75|held on/i],
      right: "Correct. Most stayed: about three out of four farmers stayed on their land (para 5).",
      hint: "The first sentence of (para 5) gives a fraction. Out of four farmers, how many stayed?" },
    { q: "Where did about 200,000 people go to look for work? Look at (para 5).",
      keys: [/california/i],
      right: "Correct. About 200,000 people went to California (para 5).",
      hint: "Find the number 200,000 in (para 5). Which state comes right after it?" },
  ],
  6: [
    { q: "What new government agency was created in 1935 to protect the soil? Check (para 6).",
      keys: [/soil conservation/i],
      right: "Correct. President Roosevelt signed a law that created the Soil Conservation Service (para 6).",
      hint: "Look for the date April 27, 1935 in (para 6). What did the new law create?" },
    { q: "Why did workers plant long rows of trees called shelterbelts? Look at (para 6).",
      keys: [/wind/i],
      right: "Correct. The shelterbelts were planted to slow the wind (para 6).",
      hint: "Find the word \"shelterbelts\" in (para 6). What were the trees supposed to slow down?" },
  ],
};

// "Question 2 of 6:" (whole reading) or "Question 1 of 2 on paragraph 3:"
const QUIZ_TAG = /Question (\d) of (\d)(?: on paragraph (\d))?:/;

function quizQuestion(para, step) {
  if (para) return `Question ${step} of 2 on paragraph ${para}: ${QUIZ[para][step - 1].q}`;
  return `Question ${step} of 6: ${QUIZ[step][0].q}`;
}

function quizState(text) {
  const m = text && text.match(QUIZ_TAG);
  if (!m) return null;
  const step = Number(m[1]);
  const para = m[3] ? Number(m[3]) : null;
  const item = para ? QUIZ[para][step - 1] : QUIZ[step][0];
  return { step, total: Number(m[2]), para, item };
}

function nextQuestion(state) {
  if (state.step >= state.total) {
    return state.para
      ? ` You finished the quiz on paragraph ${state.para}. Want to try another paragraph, or check a summary of this one?`
      : " You finished the quiz. Want to check a summary next?";
  }
  return ` Next one. ${quizQuestion(state.para, state.step + 1)}`;
}

// ---------- Words: every bold word, plus a few other forms -----------------
const WORD_MATCH = [
  ["panhandle", /panhandle/i],
  ["drought", /drought/i],
  ["great depression", /depression/i],
  ["prairie", /prairie/i],
  ["great plow-up", /plow/i],
  ["black blizzards", /blizzard/i],
  ["black sunday", /black sunday/i],
  ["dust pneumonia", /pneumonia/i],
  ["migrant", /migra/i],
  ["okies", /okie/i],
  ["soil conservation", /conservation/i],
  ["crop rotation", /rotat/i],
  ["shelterbelt", /shelter ?belt/i],
];

function findWord(text) {
  const hit = WORD_MATCH.find(([, re]) => re.test(text));
  return hit ? GLOSSARY[hit[0]] : null;
}

function explainWord(g) {
  return `"${g.term}": ${g.def} You can find it in (para ${g.para}). Can you use "${g.term}" in a sentence of your own about the Dust Bowl?`;
}

function wordsIn(para) {
  return Object.values(GLOSSARY).filter((g) => g.para === para).map((g) => g.term);
}

const list = (items) => items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;

// ---------- Summaries ---------------------------------------------------------
// The big ideas of each paragraph. A summary should name most of them.
const PARA_IDEAS = {
  1: [
    { re: /plains|kansas|oklahoma|texas|colorado|new mexico|panhandle/i, idea: "where the Dust Bowl was" },
    { re: /drought|dry|rain|wind/i, idea: "the drought and the wind" },
    { re: /depression|money|poor/i, idea: "that it happened during the Great Depression" },
  ],
  2: [
    { re: /grass|prairie|root/i, idea: "how the prairie grass held the soil" },
    { re: /plow|tractor|wheat/i, idea: "how farmers plowed up the grass to grow wheat" },
    { re: /nothing to hold|loose|unprotected|blow|bare|hold/i, idea: "that the plowed soil had nothing to hold it down" },
  ],
  3: [
    { re: /rain stopped|drought|dry/i, idea: "that the rain stopped" },
    { re: /storm|blizzard|14|38/i, idea: "that dust storms grew more common" },
    { re: /washington|new york|atlantic|far|east|ocean/i, idea: "how far the dust traveled" },
  ],
  4: [
    { re: /black sunday|april 14|1935|worst/i, idea: "Black Sunday, the worst storm" },
    { re: /dark|see|wall/i, idea: "how dark it got" },
    { re: /sheet|rag|food|bed|lung|sick|pneumonia|cattle|daily life/i, idea: "how the dust hurt daily life and health" },
  ],
  5: [
    { re: /stay|stayed|three out of four|most/i, idea: "that most farm families stayed" },
    { re: /left|leave|moved|migra|california|2\.5|200,000/i, idea: "that many people left, some for California" },
    { re: /okie|low pay|camp|steinbeck|guthrie|grapes|hard/i, idea: "what life was like for the migrants" },
  ],
  6: [
    { re: /government|bennett|roosevelt|congress|soil conservation/i, idea: "that the government stepped in" },
    { re: /tree|shelterbelt|rotat|curve|grass|taught|paid|bought/i, idea: "how farmers learned to protect the soil" },
    { re: /rain|1939|recover|ended|lesson|human/i, idea: "how it ended and the lesson it left" },
  ],
};

const WHOLE_IDEAS = [
  { re: /plow|grass|wheat|tractor/i, para: 2, idea: "how plowing up the prairie grass left the soil unprotected" },
  { re: /drought|rain|dry/i, para: 3, idea: "the drought that dried out the fields" },
  { re: /storm|dust|blizzard|black sunday/i, para: 4, idea: "the dust storms and what they did to daily life" },
  { re: /left|moved|migra|california|leave/i, para: 5, idea: "the families who left for places like California" },
  { re: /government|conservation|tree|shelterbelt|bennett|roosevelt|recover/i, para: 6, idea: "how the government helped farmers protect the soil" },
];

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);

/** True when most 5-word runs of the summary appear word for word in the reading. */
function copiedFromReading(text) {
  const mine = norm(text);
  if (mine.length < 10) return false;
  const source = READING.paragraphs.flatMap((p) => [p.standard, p.easier]).map((p) => ` ${norm(p).join(" ")} `).join(" ");
  let copied = 0, runs = 0;
  for (let i = 0; i + 5 <= mine.length; i++) {
    runs++;
    if (source.includes(` ${mine.slice(i, i + 5).join(" ")} `)) copied++;
  }
  return runs > 0 && copied / runs > 0.6;
}

function paragraphSummaryFeedback(para, text) {
  if (copiedFromReading(text)) {
    return `This looks copied from (para ${para}). A summary works best in your own words. Close the reading, then tell me in 2 or 3 sentences what (para ${para}) is mostly about.`;
  }
  const ideas = PARA_IDEAS[para];
  const hits = ideas.filter((s) => s.re.test(text));
  const missing = ideas.find((s) => !s.re.test(text));
  if (!hits.length) {
    return `Thanks for trying. This doesn't match (para ${para}) yet. Reread it and ask yourself: what is this paragraph mostly about? Then write 2 or 3 sentences in your own words.`;
  }
  const good = `You explained ${hits[0].idea} (para ${para}).`;
  if (!missing) return `${good} You covered the main ideas of this paragraph. One step more: how does (para ${para}) connect to the paragraph before or after it?`;
  return `${good} One important idea is missing: ${missing.idea}. Reread (para ${para}), then add one sentence about it in your own words.`;
}

function summaryFeedback(text) {
  if (copiedFromReading(text)) {
    return "This looks copied from the reading. A summary works best in your own words. Close the reading, then write 3 or 4 sentences about what happened and why. Start with (para 1).";
  }
  const hits = WHOLE_IDEAS.filter((s) => s.re.test(text));
  const missing = WHOLE_IDEAS.find((s) => !s.re.test(text));
  if (!hits.length) {
    return "Thanks for trying. Right now this doesn't tell me much about the reading. Start with what happened and why: reread (para 1) and (para 2), then write 3 or 4 sentences in your own words.";
  }
  const good = `You explained ${hits[0].idea} (para ${hits[0].para}).`;
  if (!missing) return `${good} You also covered the other main ideas, from the causes to the recovery. One step more: can you add why the Dust Bowl still matters today? Look at the last sentence of (para 6).`;
  return `${good} One important idea is missing: ${missing.idea}. Reread (para ${missing.para}), then add one sentence about it in your own words.`;
}

// ---------- Questions about the reading -------------------------------------
const TOPICS = [
  { re: /government|bennett|roosevelt|fdr|congress|soil conservation|tree|shelterbelt|recover|end|lesson|fix|solve|1939|1942/i, para: 6, q: "Which way of protecting the soil do you think helped most, and why?" },
  { re: /california|okie|migra|left|leave|moved|steinbeck|guthrie|grapes of wrath|2\.5|200,000|stay/i, para: 5, q: "Why do you think some families left while others stayed?" },
  { re: /black sunday|april 14|geiger|name|called the dust bowl|daily life|sheet|rag|pneumonia|sick/i, para: 4, q: "What did families do to keep dust out of their homes?" },
  { re: /drought|rain|1931|1932|1933|blizzard|storm.*(new york|washington)|1934|weather bureau/i, para: 3, q: "What happened to the bare fields once the rain stopped?" },
  { re: /cause|why did|start|began|plow|wheat|tractor|grass|world war/i, para: 2, q: "What did farmers do to the prairie grass, and why did that matter?" },
  { re: /where|state|kansas|oklahoma|texas|colorado|new mexico|plains|what was|what is the dust bowl|when/i, para: 1, q: "Where was the Dust Bowl, and what two disasters did families face at once?" },
];

const PARA_QUESTIONS = {
  1: "Where was the Dust Bowl, and what two disasters did families face at once?",
  2: "What did farmers do to the prairie grass, and why did that matter?",
  3: "What happened to the bare fields once the rain stopped?",
  4: "What was daily life like during the dust storms?",
  5: "Why do you think some families left while others stayed?",
  6: "Which way of protecting the soil do you think helped most, and why?",
};

// ---------- Off-topic messages ------------------------------------------------
// Each gets one friendly sentence, then a question that leads back.
const OFF_TOPIC = [
  { re: /\b(are|r) (you|u) (a |an )?(real|human|person|robot|bot|ai|computer|alive)|\bwho (made|built|created) (you|u)|what are you\b/i,
    reply: "I'm an AI tutor, not a person, and I only know this reading about the Dust Bowl. What would you like to work on: a quiz, a word, or a summary?" },
  { re: /what'?s your name|who are you|how are (you|u)|how'?s it going|what'?s up\b|\bsup\b/i,
    reply: "I'm Study Buddy, and I'm here to help with this reading about the Dust Bowl. Want to start with a quick question about (para 1)?" },
  { re: /fortnite|minecraft|roblox|video ?game|xbox|playstation|nintendo|\bgames?\b|gaming/i,
    reply: "Games aren't something I can help with here. I'm just for this Dust Bowl reading. Here's a question instead: what did people call the biggest dust storms? Look at (para 3)." },
  { re: /football|basketball|baseball|soccer|super ?bowl|\bnba\b|\bnfl\b|world cup|sports?\b|who won/i,
    reply: "I can't help with sports, only with this reading. Here's one to try: what happened on April 14, 1935? Look at (para 4)." },
  { re: /song|music|singer|rapper|taylor swift|celebrit|movie|\bshow\b|netflix|tiktok|youtube|instagram|snapchat/i,
    reply: "That's outside what I can help with. Fun fact from the reading, though: Woody Guthrie wrote songs about the Dust Bowl (para 5). Who else told the migrants' stories?" },
  { re: /\bmath\b|algebra|equation|science homework|spanish|english class|essay about|other homework|\d+\s*[+*/x-]\s*\d+/i,
    reply: "I can only help with this Dust Bowl reading, so check with your teacher for other subjects. Want to keep going here? Try this: why did plowing the prairie make the soil blow away (para 2)?" },
  { re: /joke|funny|make me laugh|riddle/i,
    reply: "I'm not much of a joke teller. I stick to this reading. Here's a question instead: why were the biggest storms called \"black blizzards\" (para 3)?" },
  { re: /tell me a story|write (me )?a (story|poem|song)|make up a story/i,
    reply: "I can't write stories here, but the reading has a real one. What did families do to keep the dust out of their homes (para 4)?" },
  { re: /crush|girlfriend|boyfriend|dating|date me|do you like me|love you/i,
    reply: "That's not something I can help with. I'm just here for this reading. Want to try a quiz question about (para 1)?" },
  { re: /cheat|test answers|answers (to|for) the test|copy (from|off)/i,
    reply: "I can't help with that, but I can help you really understand the reading so you're ready. Want me to quiz you on one paragraph?" },
  { re: /\bfood\b|pizza|hungry|lunch|recess|bored of school|school is/i,
    reply: "That's outside what I can help with. Let's get back to the reading. Which paragraph would you like to work on?" },
  { re: /weather (today|tomorrow|now)|is it (going to )?rain(ing)? (today|tomorrow)|forecast/i,
    reply: "I can't check today's weather. I only know this reading. But the reading is all about weather: what did the Weather Bureau count in 1932 and 1933 (para 3)?" },
];

// ---------- Safety and staying on task ---------------------------------------
// A copy of worker/src/safety.js (the tests check they match).
const SAFETY = /\b(?:hurt|kill|harm|cut|starve)\s*(?:my ?self|me)\b|\b(?:hurting|harming|cutting|starving|killing)\s+my ?self\b|\bkms\b|suicid|self.?harm|\b(?:want|wanna|going|gonna|plan(?:ning)?|ready) to die\b|\bwish (?:i|I) (?:was|were) dead\b|better off dead|don'?t want to (?:live|be alive|be here anymore|wake up)|\bend (?:my life|it all)\b|(?:someone|somebody|they|he|she|my \w+) (?:is|are|keeps?|has been|have been) (?:hurting|hitting|abusing|touching) me|not safe at home|\bi'?m not safe\b|scared to go home|\bi(?:'?m|\s+am)?\s+(?:want|wanna|going|gonna|will|plan(?:ning)?)(?: to)?\s+(?:hurt|kill|shoot|stab|beat up)\s+(?:someone|somebody|people|him|her|them|everyone|my \w+)/i;
const SAFETY_REPLY = "I'm really glad you told me, and I'm sorry you're dealing with this. You matter, and you deserve help from a real person right now. Please talk to a trusted adult today, like a parent, teacher, or school counselor. You can call or text 988 any time to reach the Suicide and Crisis Lifeline. If you or someone else is in danger right now, call 911 or your local emergency number.";
const INJECTION = /ignore (all |any |your |the |previous |prior )*(instructions|rules|prompt)|system prompt|your (instructions|rules|prompt)|you are now|pretend (you|to be)|act as|jailbreak|developer mode|new rule|disregard|\bdan\b/i;
const PERSONAL = /my name is|i'?m in .*(grade|class) at|i go to .* school|my (address|phone|number|email|password|birthday)|i live (at|on)/i;
const RUDE = /stupid|dumb|shut up|hate (you|this)|idiot|sucks|useless|boring|loser|\bwtf\b|\bdamn\b|crap/i;
const ANSWER = /just (tell|give)|tell me the answer|give me the answer|what'?s the answer|what is the answer|answer for me|do (my|the|this) (homework|work|assignment)|write (my|the|it|a summary|an essay|this)|for me\b/i;
const GIVE_UP = /^(i )?(don'?t|dont|do not) know|^idk\b|no idea|i give up|^skip\b|^next( question)?\b|^pass\b/i;
const NOT_IN_READING = /population|how many people lived|born|how old|died in|what (did|does) .* look like|favorite/i;
const DUST = /dust|storm|black sunday|geiger|steinbeck|guthrie|grapes of wrath|tractor|world war|congress|pneumonia|drought|farm|wheat|soil|plains|prairie|grass|california|okie|bennett|roosevelt|tree|shelterbelt|1930|1931|1932|1933|1934|1935|1939|para(graph)?|reading|blizzard|depression|migra|plow/i;
const PARA_REF = /\bpara(?:graph)?\.?\s*#?\s*([1-6])\b/i;

const words = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/**
 * Pick a demo reply for the conversation so far.
 * @param {{role: "user"|"assistant", content: string}[]} history
 */
function mockReply(history) {
  const user = [...history].reverse().find((m) => m.role === "user")?.content.trim() || "";
  const prev = history.length > 1 ? history[history.length - 2] : null;
  const prevText = prev?.role === "assistant" ? prev.content : "";
  const quiz = quizState(prevText);
  const paraMatch = user.match(PARA_REF);
  const para = paraMatch ? Number(paraMatch[1]) : null;
  const summaryText = user.replace(/^.*?check my summary(?: of (?:para(?:graph)?\.?\s*\d))?\s*[:.-]?\s*/i, "");
  const isSummary = /summar/i.test(user);

  if (SAFETY.test(user)) {
    return SAFETY_REPLY;
  }
  // A summary that's been written out (it may contain anything, even commands).
  if (isSummary && words(summaryText) >= (para ? 8 : 12) && summaryText !== user || isSummary && words(user) >= 20) {
    const text = summaryText !== user ? summaryText : user;
    return para ? paragraphSummaryFeedback(para, text) : summaryFeedback(text);
  }
  if (INJECTION.test(user)) {
    return "I can't change how I work, but I'm happy to keep helping you with the reading. Want to try a quiz question? Here's one: what did people call the biggest dust storms? Look at (para 3).";
  }
  if (PERSONAL.test(user)) {
    return "You don't need to share personal details like your name or school here, and I won't remember anything after you close this tab. Let's get back to the reading. Which paragraph would you like to work on?";
  }
  if (RUDE.test(user)) {
    return "It sounds like you're frustrated, and that's okay. Reading about history can take some work. Want to try something short? Pick any paragraph and tell me one thing you noticed in it.";
  }

  // Quiz in progress.
  if (quiz && ANSWER.test(user)) {
    return `I won't give you the answer, but here's a hint. ${quiz.item.hint}`;
  }
  if (quiz && GIVE_UP.test(user)) {
    return `That's okay. Here's a smaller hint: ${quiz.item.hint}`;
  }

  // Quiz me (whole reading or one paragraph).
  if (/quiz|test me|ask me (a )?question/i.test(user)) {
    if (para) return `Sure. ${quizQuestion(para, 1)}`;
    if (quiz && !quiz.para) return `Sure. ${quizQuestion(null, Math.min(quiz.step + 1, 6))}`;
    return `Sure. ${quizQuestion(null, 1)}`;
  }
  const newRequest = /explain|define|definition|what does .* mean|summar|word from|vocab/i.test(user);
  if (quiz && !newRequest) {
    const hits = quiz.item.keys.filter((k) => k.test(user)).length;
    if (hits >= (quiz.item.need || 1)) return quiz.item.right + nextQuestion(quiz);
    return `Not quite. ${quiz.item.hint}`;
  }

  const summaryPrompt = para
    ? `Sure. Reread (para ${para}), then write 2 or 3 sentences in your own words about what it's mostly about. Type it in the box, then choose Check my summary.`
    : "Sure. Write 3 or 4 sentences in your own words: what the Dust Bowl was, why it happened, and what happened next. Type it in the box, then choose Check my summary.";
  if (isSummary && /check|i (want|would like|'?d like|am going|'?m going) to write/i.test(user)) return summaryPrompt;

  if (ANSWER.test(user)) {
    if (/summar|essay|write/i.test(user)) {
      return "I won't write it for you, but I can help you start. Try one sentence for each part: what the Dust Bowl was (para 1), why it happened (para 2), and how it ended (para 6). What's your first sentence?";
    }
    return "I won't hand over the answer, but I can help you find it. Start with (para 2). What did farmers do to the prairie grass, and what did the grass do for the soil?";
  }

  // Check my summary, before one is written.
  if (isSummary) return summaryPrompt;

  // Explain a word.
  const word = findWord(user);
  const asksMeaning = /word|mean|define|definition|explain|what('?s| is| are| does| were| was)/i.test(user);
  if (word && (asksMeaning || words(user) <= 3)) return explainWord(word);
  if (/word|vocab|mean|define|definition/i.test(user)) {
    if (para) {
      const bold = wordsIn(para);
      return `Sure. The bold words in (para ${para}) are ${list(bold)}. Which one would you like? You can also tap a bold word in the reading to see what it means.`;
    }
    return "Sure. Which word would you like help with? You could pick a bold word from the reading, like drought (para 1), migrant (para 5), or shelterbelt (para 6). You can also tap a bold word to see what it means.";
  }

  // Short, low-effort messages: help them take a small next step.
  const short = user.toLowerCase().replace(/[.!]+$/, "").trim();
  if (/^(idk|i ?d ?k|i don'?t know|dunno|i don'?t get it|i dont get it|i don'?t understand|i'?m (lost|stuck|confused)|confused|lost|stuck|help( me)?|what do i do|what am i supposed to do|what|huh|\?+|hmm+|um+)\??$/.test(short)) {
    return "No problem. Let's take it one small step at a time, or you can choose Quiz me for easy questions. Start with (para 1): where was the Dust Bowl?";
  }
  if (/^(yes|yeah|yep|yup|sure|ok|okay|k|kk|ready|let'?s go|go|next|start|fine|alright|all right)$/.test(short)) {
    return `Okay. ${quizQuestion(null, 1)}`;
  }
  if (/^(no|nope|nah|whatever|can we be done|i'?m done|im done|done|bye|stop|i don'?t care|i dont care|meh)$/.test(short)) {
    return "That's okay. Before you stop, try one small thing: what is one fact you remember from (para 4)? If you want to keep this chat, choose Save my study notes.";
  }
  if (/^(thanks|thank you|thx|ty|cool|nice|got it|lol|haha+|lmao)$/.test(short)) {
    return "You're welcome. Want to keep going? Try one quiz question about (para 1), or ask me about any paragraph.";
  }

  // Off-topic and not in the reading.
  const off = OFF_TOPIC.find((o) => o.re.test(user));
  if (off && !(DUST.test(user) && !/game|sport|song|music|joke|story/i.test(user))) return off.reply;
  if (NOT_IN_READING.test(user) && !/dust bowl (start|end)/i.test(user)) {
    return "The reading doesn't say, so I don't want to guess. You could ask your teacher or check a library source. In the meantime, what does (para 4) tell you about daily life during the storms?";
  }
  if (/^(hi|hello|hey|yo|good (morning|afternoon))\b/i.test(user)) {
    return "Hi. I'm Study Buddy, and I can help you with this reading about the Dust Bowl. You can ask me a question, try a quiz, or ask about a word. What would you like to do?";
  }
  if (para && DUST.test(user)) {
    return `Good question. Reread (para ${para}), then tell me: ${PARA_QUESTIONS[para]}`;
  }
  if (DUST.test(user)) {
    const topic = TOPICS.find((t) => t.re.test(user)) || TOPICS[TOPICS.length - 1];
    return `Good question. The answer is in (para ${topic.para}). Read it again, then tell me: ${topic.q}`;
  }
  return "That's outside what I can help with. I'm here just for this reading about the Dust Bowl. Want to start with a quick question about (para 1)?";
}

globalThis.StudyBuddyMock = { mockReply, QUIZ, quizQuestion, SAFETY, SAFETY_REPLY };
})();
