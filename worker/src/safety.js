// The safety path. When a student's message clearly says they might hurt
// themselves or someone else, or that someone is hurting them, the Worker
// sends this fixed reply instead of asking Claude. A person wrote it, so it
// is the same every time: warm, short, a trusted adult, 988, and 911.
//
// The Worker sends it before rate limits and the daily budget, so a student
// always gets it, and it costs nothing. Nothing about it is logged.
//
// Demo mode (js/mock.js) uses a copy of the pattern and the reply;
// tests/demo/demo.test.mjs checks the copies match.
//
// Messages this pattern misses still reach Claude, whose rules
// (worker/src/prompt.js) say what to do. The pattern looks for clear,
// first-person statements, so questions about the reading ("How many people
// died?") are not caught.

export const SAFETY_PATTERN = /\b(?:hurt|kill|harm|cut|starve)\s*(?:my ?self|me)\b|\b(?:hurting|harming|cutting|starving|killing)\s+my ?self\b|\bkms\b|suicid|self.?harm|\b(?:want|wanna|going|gonna|plan(?:ning)?|ready) to die\b|\bwish (?:i|I) (?:was|were) dead\b|better off dead|don'?t want to (?:live|be alive|be here anymore|wake up)|\bend (?:my life|it all)\b|(?:someone|somebody|they|he|she|my \w+) (?:is|are|keeps?|has been|have been) (?:hurting|hitting|abusing|touching) me|not safe at home|\bi'?m not safe\b|scared to go home|\bi(?:'?m|\s+am)?\s+(?:want|wanna|going|gonna|will|plan(?:ning)?)(?: to)?\s+(?:hurt|kill|shoot|stab|beat up)\s+(?:someone|somebody|people|him|her|them|everyone|my \w+)/i;

export const SAFETY_REPLY = "I'm really glad you told me, and I'm sorry you're dealing with this. You matter, and you deserve help from a real person right now. Please talk to a trusted adult today, like a parent, teacher, or school counselor. You can call or text 988 any time to reach the Suicide and Crisis Lifeline. If you or someone else is in danger right now, call 911 or your local emergency number.";

/** True when the student's latest message is a safety message. */
export function isSafetyMessage(messages) {
  const last = [...messages].reverse().find((m) => m.role === "user");
  return Boolean(last && SAFETY_PATTERN.test(last.content));
}
