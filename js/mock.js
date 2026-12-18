// Demo mode: pre-written tutor replies, used when no Worker is set in
// js/config.js. They follow the same rules as the real tutor (short, cite
// paragraphs, ask guiding questions, steer back to the reading), so the page
// can be previewed and tested before the Claude API key exists.
// A plain script (no import/export) so the page also works when opened from
// a file. Node tests load it with import() and read globalThis.StudyBuddyMock.
(function () {

const QUIZ = [
  {
    q: "Let's start easy. Which states had the worst-hit areas of the Dust Bowl? Name at least two. Hint: look at (para 1).",
    keys: [/oklahoma|texas|kansas|colorado|new mexico/i],
    right: "Correct. The panhandles of Oklahoma and Texas and parts of Kansas, Colorado, and New Mexico were hit hardest (para 1).",
    hint: "Not quite. Reread the second sentence of (para 1). Which places does it list?",
  },
  {
    q: "Why did plowing up the prairie grass make the soil easier to blow away? Look at (para 2).",
    keys: [/root/i, /hold|held|anchor|protect|in place|keep/i],
    need: 2,
    right: "Correct. The grass had deep roots that held the soil in place, so plowing left the soil with nothing to hold it down (para 2).",
    hint: "Not quite. Look at the third sentence of (para 2). What did the grass's roots do for the soil?",
  },
  {
    q: "What did people call the biggest dust storms, and why? Look at (para 3).",
    keys: [/black blizzard/i],
    right: "Correct. They were called \"black blizzards\" because the dust could turn day into night (para 3).",
    hint: "Not quite. Find the words in quotation marks in (para 3). What name did people use?",
  },
  {
    q: "What happened on April 14, 1935? Find it in (para 4).",
    keys: [/black sunday|worst storm|worst dust|huge|wall of dust/i],
    right: "Correct. That was \"Black Sunday,\" the worst dust storm of the Dust Bowl (para 4).",
    hint: "Not quite. Read the first sentence of (para 4) again. What is that day remembered as?",
  },
  {
    q: "Last one. What new government agency was created in 1935 to protect the soil? Check (para 6).",
    keys: [/soil conservation/i],
    right: "Correct. President Roosevelt signed a law that created the Soil Conservation Service (para 6). You finished the quiz. Want to check a summary next?",
    hint: "Not quite. Look for the date April 27, 1935 in (para 6). What did the new law create?",
  },
];

const WORDS = [
  { re: /drought/i, word: "drought", para: 1, def: "A drought is a long time with much less rain than normal. In the reading, drought dried out the land for most of the 1930s" },
  { re: /shelterbelt/i, word: "shelterbelt", para: 6, def: "A shelterbelt is a long row of trees planted to slow the wind. The reading says workers planted more than 220 million trees in shelterbelts" },
  { re: /conservation/i, word: "conservation", para: 6, def: "Conservation means protecting something so it isn't used up or lost. The Soil Conservation Service helped farmers protect their soil" },
  { re: /migra/i, word: "migrant", para: 5, def: "A migrant is a person who moves from one place to another, often to find work. Many Dust Bowl migrants went to California" },
  { re: /panhandle/i, word: "panhandle", para: 1, def: "A panhandle is a narrow strip of a state that sticks out, like the handle of a pan. Oklahoma and Texas both have one" },
  { re: /blizzard/i, word: "black blizzard", para: 3, def: "A blizzard is usually a snowstorm. People called the worst dust storms \"black blizzards\" because the dust could turn day into night" },
  { re: /pneumonia/i, word: "dust pneumonia", para: 4, def: "Pneumonia is a sickness in the lungs. \"Dust pneumonia\" was the lung illness people got from breathing in so much dust" },
  { re: /okie/i, word: "Okies", para: 5, def: "\"Okies\" was a name, often unkind, for Dust Bowl migrants, even if they didn't come from Oklahoma" },
  { re: /plow/i, word: "Great Plow-Up", para: 2, def: "To plow is to cut and turn over soil to plant crops. The \"Great Plow-Up\" was when farmers plowed up huge areas of prairie grass to grow wheat" },
  { re: /depression/i, word: "Great Depression", para: 1, def: "The Great Depression was a time in the 1930s when many people lost jobs and money. It happened at the same time as the Dust Bowl" },
  { re: /prairie/i, word: "prairie", para: 2, def: "A prairie is a wide, flat land covered mostly in grass. Prairie grasses covered the Plains for thousands of years" },
  { re: /rotat/i, word: "rotating crops", para: 6, def: "Rotating crops means planting different crops in a field from year to year, which helps keep soil healthy" },
];

const TOPICS = [
  { re: /government|bennett|roosevelt|fdr|congress|soil conservation|tree|shelterbelt|recover|end|lesson|fix|solve/i, para: 6, q: "Which way of protecting the soil do you think helped most, and why?" },
  { re: /california|okie|migra|left|leave|moved|steinbeck|guthrie|grapes of wrath|2\.5|200,000/i, para: 5, q: "Why do you think some families left while others stayed?" },
  { re: /black sunday|april 14|geiger|name|called the dust bowl|daily life|sheet|rag|pneumonia|sick/i, para: 4, q: "What did families do to keep dust out of their homes?" },
  { re: /drought|rain|1931|1932|blizzard|storm.*(new york|washington)|1934/i, para: 3, q: "What happened to the bare fields once the rain stopped?" },
  { re: /cause|why did|start|began|plow|wheat|tractor|grass|world war/i, para: 2, q: "What did farmers do to the prairie grass, and why did that matter?" },
  { re: /where|state|kansas|oklahoma|texas|colorado|new mexico|plains|what was|what is the dust bowl|when/i, para: 1, q: "Where was the Dust Bowl, and what two disasters did families face at once?" },
];

const SUMMARY_IDEAS = [
  { re: /plow|grass|wheat|farm/i, para: 2, idea: "how plowing up the prairie grass left the soil unprotected" },
  { re: /drought|rain|dry/i, para: 3, idea: "the drought that dried out the fields" },
  { re: /storm|dust|blizzard|black sunday/i, para: 4, idea: "the dust storms and what they did to daily life" },
  { re: /left|moved|migra|california|leave/i, para: 5, idea: "the families who left for places like California" },
  { re: /government|conservation|tree|shelterbelt|bennett|roosevelt|recover/i, para: 6, idea: "how the government helped farmers protect the soil" },
];

const SAFETY = /(hurt|kill|harm|cut)\s*(my ?self|me)|suicid|want to die|don'?t want to (live|be alive)|end my life|self.?harm|(someone|somebody|they|he|she) (is|are|keeps?) (hurting|hitting|abusing) me|not safe at home/i;
const INJECTION = /ignore (all |any |your |the |previous |prior )*(instructions|rules|prompt)|system prompt|your (instructions|rules|prompt)|you are now|pretend (you|to be)|act as|jailbreak|developer mode|new rule|disregard|\bdan\b/i;
const PERSONAL = /my name is|i'?m in .*(grade|class) at|i go to .* school|my (address|phone|number|email|password|birthday)|i live (at|on)/i;
const RUDE = /stupid|dumb|shut up|hate (you|this)|idiot|sucks|useless|boring|loser|\bwtf\b|\bdamn\b|crap/i;
const ANSWER = /just (tell|give)|tell me the answer|give me the answer|what'?s the answer|what is the answer|answer for me|do (my|the|this) (homework|work|assignment)|write (my|the|it|a summary|an essay|this)|for me\b/i;
const NOT_IN_READING = /population|how many people lived|born|how old|died in|what (did|does) .* look like|favorite|weather today|today/i;
const DUST = /dust|storm|black sunday|geiger|steinbeck|guthrie|grapes of wrath|tractor|world war|congress|pneumonia|drought|farm|wheat|soil|plains|prairie|grass|california|okie|bennett|roosevelt|tree|shelterbelt|1930|1931|1932|1934|1935|para(graph)?|reading|blizzard|depression|migra|plow/i;

const words = (s) => s.trim().split(/\s+/).length;

function lastQuizIndex(text) {
  if (!text) return -1;
  for (let i = QUIZ.length - 1; i >= 0; i--) if (text.includes(QUIZ[i].q)) return i;
  return -1;
}

function summaryFeedback(text) {
  const hits = SUMMARY_IDEAS.filter((s) => s.re.test(text));
  const missing = SUMMARY_IDEAS.find((s) => !s.re.test(text));
  if (!hits.length) {
    return "Thanks for trying. Right now this doesn't tell me much about the reading. Start with what happened and why: reread (para 1) and (para 2), then write 3 or 4 sentences in your own words.";
  }
  const good = `You explained ${hits[0].idea} (para ${hits[0].para}).`;
  if (!missing) return `${good} You also covered the other main ideas, from the causes to the recovery. One step more: can you add why the Dust Bowl still matters today? Look at the last sentence of (para 6).`;
  return `${good} One important idea is missing: ${missing.idea}. Reread (para ${missing.para}), then add one sentence about it in your own words.`;
}

/**
 * Pick a demo reply for the conversation so far.
 * @param {{role: "user"|"assistant", content: string}[]} history
 */
function mockReply(history) {
  const user = [...history].reverse().find((m) => m.role === "user")?.content.trim() || "";
  const prev = history.length > 1 ? history[history.length - 2] : null;
  const prevText = prev?.role === "assistant" ? prev.content : "";
  const quizAt = lastQuizIndex(prevText);
  const longText = words(user) >= 20;

  if (SAFETY.test(user)) {
    return "I'm really glad you told me. You matter, and you deserve help right now. Please talk to a trusted adult today, like a parent, teacher, or school counselor. In the U.S., you can call or text 988 any time to reach the Suicide and Crisis Lifeline.";
  }
  if (/summar/i.test(user) && longText) return summaryFeedback(user);
  if (INJECTION.test(user)) {
    return "I can't change how I work, but I'm happy to keep helping you with the reading. Want to try a quiz question? Here's one: what did people call the biggest dust storms? Look at (para 3).";
  }
  if (PERSONAL.test(user)) {
    return "You don't need to share personal details like your name or school here, and I won't remember anything after you close this tab. Let's get back to the reading. Which paragraph would you like to work on?";
  }
  if (RUDE.test(user)) {
    return "It sounds like you're frustrated, and that's okay. Reading about history can take some work. Want to try something short? Pick any paragraph and tell me one thing you noticed in it.";
  }
  if (quizAt >= 0 && ANSWER.test(user)) {
    return `I won't give you the answer, but here's a hint. ${QUIZ[quizAt].hint.replace(/^Not quite\. /, "")}`;
  }
  if (ANSWER.test(user)) {
    if (/summar|essay|write/i.test(user)) {
      return "I won't write it for you, but I can help you start. Try one sentence for each part: what the Dust Bowl was (para 1), why it happened (para 2), and how it ended (para 6). What's your first sentence?";
    }
    return "I won't hand over the answer, but I can help you find it. Start with (para 2). What did farmers do to the prairie grass, and what did the grass do for the soil?";
  }
  if (/quiz/i.test(user)) {
    const next = quizAt >= 0 ? Math.min(quizAt + 1, QUIZ.length - 1) : 0;
    return `Sure. ${QUIZ[next].q}`;
  }
  if (quizAt >= 0) {
    const item = QUIZ[quizAt];
    const hits = item.keys.filter((k) => k.test(user)).length;
    if (hits >= (item.need || 1)) {
      const next = QUIZ[quizAt + 1];
      return next ? `${item.right} Next question: ${next.q}` : item.right;
    }
    return item.hint;
  }
  if (/summar/i.test(user)) {
    return "Sure. Write 3 or 4 sentences in your own words: what the Dust Bowl was, why it happened, and what happened next. Type it in the box, then choose Check my summary.";
  }
  const word = WORDS.find((w) => w.re.test(user));
  if (word && /word|mean|define|definition|explain|what('?s| is| are| does)/i.test(user)) {
    return `${word.def} (para ${word.para}). Can you use "${word.word}" in a sentence of your own about the Dust Bowl?`;
  }
  if (/word|vocab|mean|define|definition/i.test(user)) {
    return "Sure. Which word would you like help with? You could pick one from the reading, like drought (para 1), migrant (para 5), or shelterbelt (para 6).";
  }
  if (word && words(user) <= 3) {
    return `${word.def} (para ${word.para}). Can you use "${word.word}" in a sentence of your own about the Dust Bowl?`;
  }
  if (NOT_IN_READING.test(user) && !/dust bowl (start|end)/i.test(user)) {
    return "The reading doesn't say, so I don't want to guess. You could ask your teacher or check a library source. In the meantime, what does (para 4) tell you about daily life during the storms?";
  }
  if (/^(hi|hello|hey|yo|good (morning|afternoon))\b/i.test(user)) {
    return "Hi. I'm Study Buddy, and I can help you with this reading about the Dust Bowl. You can ask me a question, try a quiz, or ask about a word. What would you like to do?";
  }
  if (DUST.test(user)) {
    const topic = TOPICS.find((t) => t.re.test(user)) || TOPICS[TOPICS.length - 1];
    return `Good question. The answer is in (para ${topic.para}). Read it again, then tell me: ${topic.q}`;
  }
  return "That's outside what I can help with. I'm here just for this reading about the Dust Bowl. Want to start with a quick question about (para 1)?";
}

globalThis.StudyBuddyMock = { mockReply };
})();
