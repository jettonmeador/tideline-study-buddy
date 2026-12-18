// Study Buddy page script.
// The chat lives only in this page's memory: nothing is saved, and it is gone
// when the tab closes. The only thing kept (in sessionStorage, which the
// browser also clears when the tab closes) is a random ID so the Worker can
// count messages per visitor. It contains nothing about the student.
(function () {
"use strict";
const { WORKER_URL = "", MAX_MESSAGE_CHARS = 500, MAX_HISTORY_MESSAGES = 12 } = window.STUDY_BUDDY_CONFIG || {};
const { mockReply } = window.StudyBuddyMock;
const READING = window.StudyBuddyReading;

// Demo mode: no Worker set, or the page was opened with ?demo (handy for a
// teacher preview). The page also switches to Demo mode by itself when the
// live tutor can't be reached or its daily budget is used up (see send()).
const FORCED_DEMO = /[?&]demo(?:=(?:1|true|yes))?(?:&|$)/i.test(location.search);
const DEMO = !WORKER_URL || FORCED_DEMO;
const FALLBACK_MS = 2 * 60 * 1000; // try the live tutor again after this
let demoUntil = DEMO ? Infinity : 0; // Date.now() before this: answer with Demo mode
const usingDemo = () => Date.now() < demoUntil;
const $ = (sel, root = document) => root.querySelector(sel);

const els = {
  log: $("[data-log]"),
  list: $("[data-messages]"),
  form: $("[data-form]"),
  input: $("[data-input]"),
  count: $("[data-count]"),
  error: $("[data-error]"),
  errorText: $("[data-error-text]"),
  send: $("[data-send]"),
  starters: [...document.querySelectorAll("[data-starter]")],
  clear: $("[data-clear]"),
  announce: $("[data-announce]"),
  focus: $("[data-focus]"),
  easier: $("[data-easier]"),
  reading: $(".sb-reading"),
  tutor: $("#tutor"),
  card: $("[data-term-card]"),
  cardTitle: $("[data-term-title]"),
  cardDef: $("[data-term-def]"),
  cardPara: $("[data-term-para]"),
  cardAsk: $("[data-term-ask]"),
  cardClose: $("[data-term-close]"),
  saveNotes: $("[data-save-notes]"),
  notes: $("[data-notes]"),
};

let history = []; // { role: "user" | "assistant", content }
let busy = false;
let warnedAtLimit = false;
const lookedUp = new Map(); // bold words opened this visit, in order: key -> { term, para, def }

// ---------- Visitor ID (random, per tab) ------------------------------------
function visitorId() {
  const make = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
  try {
    let id = sessionStorage.getItem("studyBuddyVisitor");
    if (!id) { id = make(); sessionStorage.setItem("studyBuddyVisitor", id); }
    return id;
  } catch {
    return (visitorId.memo ||= make());
  }
}

// ---------- Screen reader announcements -------------------------------------
function announce(text) {
  // Clear first so the same words are announced again if they repeat.
  els.announce.textContent = "";
  window.setTimeout(() => { els.announce.textContent = text; }, 50);
}

// ---------- Messages ---------------------------------------------------------
const CITE = /\((?:para|paras|paragraph|paragraphs)\.?\s+\d(?:\s*(?:,|and|&|to|-|–)\s*\d)*\)/gi;

/** Put text into an element, turning (para 3) into a link to that paragraph. */
function renderText(el, text) {
  let last = 0;
  for (const m of text.matchAll(CITE)) {
    const n = Number(m[0].match(/\d/)[0]);
    if (m.index > last) el.append(text.slice(last, m.index));
    if (n >= 1 && n <= 6) {
      const a = document.createElement("a");
      a.href = `#para-${n}`;
      a.className = "sb-cite";
      a.dataset.cite = String(n);
      a.textContent = m[0];
      el.append(a);
    } else {
      el.append(m[0]);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) el.append(text.slice(last));
}

const NOTICE_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.5v4M8 11v.1"/></svg>';

function addMessage(kind, text, opts = {}) {
  const li = document.createElement("li");
  li.className = `sb-msg sb-msg--${kind}`;
  const who = document.createElement("p");
  who.className = "sb-msg__who";
  if (kind === "student") who.textContent = "You";
  else if (kind === "notice") who.innerHTML = `${NOTICE_ICON}<span>Message not sent</span>`;
  else if (kind === "status") who.innerHTML = `${NOTICE_ICON}<span>Sample replies for now</span>`;
  else {
    who.textContent = "Study Buddy";
    if (opts.demo) {
      const tag = document.createElement("span");
      tag.className = "sb-msg__demo";
      tag.textContent = "· Demo reply";
      who.append(tag);
    }
  }
  const body = document.createElement("p");
  body.className = "sb-msg__text";
  renderText(body, text);
  li.append(who, body);
  els.list.append(li);
  scrollLog();
  return li;
}

function addThinking() {
  const li = document.createElement("li");
  li.className = "sb-msg sb-msg--tutor";
  li.dataset.thinking = "";
  li.innerHTML = '<p class="sb-msg__who">Study Buddy</p><p class="sb-msg__text"><span class="tl-visually-hidden">Thinking</span><span class="sb-thinking" aria-hidden="true"><span></span><span></span><span></span></span></p>';
  els.list.append(li);
  scrollLog();
  return li;
}

function scrollLog() {
  els.log.scrollTop = els.log.scrollHeight;
}

// ---------- Getting a reply --------------------------------------------------
function recentHistory() {
  let msgs = history.slice(-MAX_HISTORY_MESSAGES).map(({ role, content }) => ({ role, content }));
  while (msgs.length && msgs[0].role !== "user") msgs = msgs.slice(1);
  return msgs;
}

async function demoReply(msgs) {
  await new Promise((r) => setTimeout(r, 500 + Math.random() * 500));
  return mockReply(msgs);
}

class TutorError extends Error {
  constructor(message, { status = 0, code = "" } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
  /** Problems with the live tutor itself (not with this message): use Demo mode instead. */
  get fallback() {
    if (this.status === 0) return true; // no connection or timed out
    if (this.status === 429 || this.status === 400 || this.status === 413) return false; // limits and bad messages
    return this.status >= 403; // site guard, budget, busy, not set up, Claude errors
  }
}

// ---------- Demo mode label and note ------------------------------------------
const DEMO_NOTES = {
  setup: "Study Buddy isn't connected yet, so you'll see sample replies. They show how the tutor works but won't always fit your question.",
  preview: "This is a preview with sample replies. Remove ?demo from the address to use the live tutor.",
  away: "The live tutor can't be reached right now, so you'll see sample replies. Study Buddy will try the live tutor again in a few minutes.",
  budget: "The live tutor is resting for the rest of today, so you'll see sample replies. They show how the tutor works but won't always fit your question.",
};

function showDemoMode(on, reason) {
  $("[data-mode-tag]").hidden = !on;
  $("[data-demo-note]").hidden = !on;
  if (on && reason) $("[data-demo-text]").textContent = DEMO_NOTES[reason];
}

/** Switch to sample replies after a live-tutor problem. */
function fallBack(err) {
  const budget = err.code === "budget";
  demoUntil = budget ? Infinity : Date.now() + FALLBACK_MS;
  showDemoMode(true, budget ? "budget" : "away");
  const text = budget
    ? "The live tutor is resting for the rest of today. You'll see sample replies instead, labeled Demo reply."
    : "Study Buddy can't reach the live tutor right now. You'll see sample replies for a few minutes, labeled Demo reply.";
  addMessage("status", text);
  return text;
}

async function workerReply(msgs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  let res;
  try {
    res = await fetch(WORKER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitorId: visitorId(), messages: msgs }),
      signal: controller.signal,
    });
  } catch {
    throw new TutorError("Study Buddy couldn't connect. Check your internet connection and try again.", { status: 0, code: "network" });
  } finally {
    clearTimeout(timer);
  }
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok || typeof data.reply !== "string") {
    throw new TutorError(data.message || "Study Buddy couldn't answer just now. Try again in a moment.", { status: res.status, code: data.error || "" });
  }
  return data.reply;
}

function setBusy(on) {
  busy = on;
  for (const b of [els.send, ...els.starters]) {
    if (on) b.setAttribute("aria-disabled", "true");
    else b.removeAttribute("aria-disabled");
  }
}

async function send(text) {
  text = text.trim();
  if (busy) return;
  if (!text) return showError("Type a message first.");
  if (text.length > MAX_MESSAGE_CHARS) return showError(`Keep your message under ${MAX_MESSAGE_CHARS} characters.`);
  hideError();
  closeAbout();

  const sent = addMessage("student", text);
  history.push({ role: "user", content: text });
  els.input.value = "";
  updateCount();
  autoGrow();

  setBusy(true);
  const thinking = addThinking();
  announce("Study Buddy is thinking.");
  try {
    const msgs = recentHistory();
    let reply;
    let demo = usingDemo();
    if (demo) {
      reply = await demoReply(msgs);
    } else {
      try {
        reply = await workerReply(msgs);
        if (demoUntil && !DEMO) { // the live tutor is back after a fallback
          demoUntil = 0;
          showDemoMode(false);
        }
      } catch (err) {
        if (!(err instanceof TutorError) || !err.fallback) throw err;
        const said = fallBack(err);
        announce(said);
        demo = true;
        reply = await demoReply(msgs);
      }
    }
    thinking.remove();
    addMessage("tutor", reply, { demo });
    history.push({ role: "assistant", content: reply, demo });
    announce(`Study Buddy says: ${reply}`);
  } catch (err) {
    thinking.remove();
    sent.remove();
    history.pop(); // keep the conversation in student, tutor order
    // Give the student their words back so nothing they typed is lost.
    els.input.value = text;
    updateCount();
    autoGrow();
    const msg = err instanceof TutorError ? err.message : "Something went wrong. Try again.";
    addMessage("notice", `${msg} Your message is back in the box.`);
    announce(`Message not sent. ${msg} Your message is back in the box.`);
  } finally {
    setBusy(false);
  }
}

// ---------- Form, starters, and the message box ------------------------------
function showError(text) {
  els.errorText.textContent = text;
  els.error.hidden = false;
  els.input.setAttribute("aria-invalid", "true");
  els.input.setAttribute("aria-describedby", "message-hint message-error");
  els.input.focus();
}

/** If the About box is open, tuck it away when a message is sent so the chat has room. */
function closeAbout() {
  const about = $(".sb-about");
  if (about && about.open) about.open = false;
}

function hideError() {
  els.error.hidden = true;
  els.input.removeAttribute("aria-invalid");
  els.input.setAttribute("aria-describedby", "message-hint");
}

function updateCount() {
  const n = els.input.value.length;
  els.count.textContent = `${n} / ${MAX_MESSAGE_CHARS}`;
  if (n >= MAX_MESSAGE_CHARS && !warnedAtLimit) {
    warnedAtLimit = true;
    announce(`You've reached the ${MAX_MESSAGE_CHARS} character limit.`);
  }
  if (n < MAX_MESSAGE_CHARS) warnedAtLimit = false;
}

function autoGrow() {
  els.input.style.height = "auto";
  els.input.style.height = `${els.input.scrollHeight}px`;
}

els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  send(els.input.value);
});

els.input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    send(els.input.value);
  }
});

els.input.addEventListener("input", () => {
  updateCount();
  autoGrow();
  if (!els.error.hidden && els.input.value.trim()) hideError();
});

const wordCount = (s) => (s.trim() ? s.trim().split(/\s+/).length : 0);

// "Work on": the whole reading, or one paragraph.
const focusPara = () => (els.focus && els.focus.value ? Number(els.focus.value) : null);

/** The message each starter sends, given what's typed and the "Work on" choice. */
function starterMessage(kind, typed, n) {
  if (kind === "quiz") return n ? `Quiz me on paragraph ${n}.` : "Quiz me on the reading.";
  if (kind === "word") {
    if (typed && wordCount(typed) <= 3) return `Explain the word "${typed.replace(/["“”]/g, "")}".`;
    return n ? `Can you explain a word from paragraph ${n}?` : "Can you explain a word from the reading?";
  }
  if (kind === "summary") {
    if (wordCount(typed) >= (n ? 8 : 12)) return n ? `Check my summary of paragraph ${n}: ${typed}` : `Check my summary: ${typed}`;
    return n ? `I want to write a summary of paragraph ${n}. Can you check it?` : "I want to write a summary. Can you check it?";
  }
  return "";
}

els.starters.forEach((btn) => btn.addEventListener("click", () => {
  if (busy) return;
  send(starterMessage(btn.dataset.starter, els.input.value.trim(), focusPara()));
}));

els.clear.addEventListener("click", () => {
  if (history.length && !window.confirm("Clear the chat? It can't be brought back. To keep it, choose Cancel, then Save my study notes.")) return;
  document.querySelectorAll(".sb-msg:not([data-greeting])").forEach((li) => li.remove());
  history = [];
  hideError();
  announce("Chat cleared.");
  els.input.focus();
});

// ---------- Citation links: jump to the paragraph and back --------------------
let backBtn;
let citedTimer;

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function showBackButton() {
  if (!backBtn) {
    backBtn = document.createElement("a");
    backBtn.href = "#tutor";
    backBtn.className = "tl-btn tl-btn--primary sb-back";
    backBtn.textContent = "Back to Study Buddy";
    backBtn.addEventListener("click", (e) => {
      e.preventDefault();
      backBtn.hidden = true;
      els.input.focus({ preventScroll: true });
      els.input.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    });
    document.body.append(backBtn);
  }
  backBtn.hidden = false;
}

els.log.addEventListener("click", (e) => {
  const link = e.target.closest("[data-cite]");
  if (!link) return;
  e.preventDefault();
  const para = document.getElementById(`para-${link.dataset.cite}`);
  if (!para) return;
  document.querySelectorAll(".sb-para.is-cited").forEach((p) => p.classList.remove("is-cited"));
  para.classList.add("is-cited");
  const behavior = reducedMotion() ? "auto" : "smooth";
  const scroller = para.closest(".sb-reading");
  if (scroller && getComputedStyle(scroller).overflowY === "auto") {
    // Wide screens: only the reading pane scrolls, the page stays put.
    const top = para.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    scroller.scrollTo({ top: Math.max(0, top - scroller.clientHeight / 4), behavior });
  } else {
    para.scrollIntoView({ block: "center", behavior });
  }
  para.focus({ preventScroll: true });
  clearTimeout(citedTimer);
  citedTimer = setTimeout(() => para.classList.remove("is-cited"), 6000);
  showBackButton();
});

// ---------- Easier reading ---------------------------------------------------
function setLevel(easier, quiet) {
  document.querySelectorAll(".sb-para__text").forEach((el) => {
    el.hidden = (el.dataset.level === "easier") !== easier;
  });
  if (!quiet) announce(easier ? "Easier reading is on. The paragraph numbers are the same." : "Easier reading is off. Showing the standard reading.");
}

els.easier.addEventListener("change", () => {
  closeTermCard(false);
  setLevel(els.easier.checked);
});

// ---------- Bold words: a short definition card -------------------------------
let openTerm = null;

const isPhone = () => window.matchMedia("(max-width: 640px)").matches;
const isDesktopLayout = () => getComputedStyle(els.reading).overflowY === "auto";

function placeCard(btn) {
  const card = els.card;
  card.style.left = "";
  card.style.top = "";
  if (isPhone()) return; // a sheet along the bottom of the screen (CSS)
  const r = btn.getBoundingClientRect();
  const gap = 8;
  const margin = 16;
  const left = Math.min(Math.max(margin, r.left), window.innerWidth - card.offsetWidth - margin);
  let top = r.bottom + gap;
  if (top + card.offsetHeight > window.innerHeight - margin) top = Math.max(margin, r.top - card.offsetHeight - gap);
  card.style.left = `${Math.round(left)}px`;
  card.style.top = `${Math.round(top)}px`;
}

function openTermCard(btn) {
  const key = btn.dataset.term;
  const g = READING.glossary[key];
  if (!g) return;
  if (openTerm) openTerm.setAttribute("aria-expanded", "false");
  openTerm = btn;
  btn.setAttribute("aria-expanded", "true");
  els.card.dataset.term = key;
  els.cardTitle.textContent = g.term;
  els.cardDef.textContent = g.def;
  els.cardPara.textContent = `Paragraph ${g.para}`;
  lookedUp.set(key, g);
  els.card.hidden = false;
  placeCard(btn);
  els.card.focus({ preventScroll: true });
}

function closeTermCard(returnFocus = true) {
  if (els.card.hidden) return;
  els.card.hidden = true;
  const btn = openTerm;
  openTerm = null;
  if (btn) {
    btn.setAttribute("aria-expanded", "false");
    if (returnFocus) btn.focus({ preventScroll: true });
  }
}

els.reading.addEventListener("click", (e) => {
  const btn = e.target.closest(".sb-term");
  if (!btn) return;
  if (openTerm === btn && !els.card.hidden) closeTermCard();
  else openTermCard(btn);
});

els.cardClose.addEventListener("click", () => closeTermCard());

els.cardAsk.addEventListener("click", () => {
  const g = READING.glossary[els.card.dataset.term];
  closeTermCard(false);
  if (!g) return;
  if (busy) {
    announce("Study Buddy is still answering. Try again in a moment.");
    return;
  }
  if (!isDesktopLayout()) els.tutor.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
  els.input.focus({ preventScroll: true });
  send(`What does "${g.term}" mean in (para ${g.para})?`);
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.card.hidden) {
    e.preventDefault();
    closeTermCard();
  }
});

document.addEventListener("pointerdown", (e) => {
  if (els.card.hidden) return;
  if (els.card.contains(e.target) || e.target.closest(".sb-term")) return;
  closeTermCard(false);
});

els.card.addEventListener("focusout", (e) => {
  const to = e.relatedTarget;
  if (!to || els.card.contains(to) || to === openTerm) return;
  closeTermCard(false);
});

// Keep the card next to its word while the reading scrolls; close it once the word is out of view.
els.reading.addEventListener("scroll", () => {
  if (!openTerm || els.card.hidden || isPhone()) return;
  const r = openTerm.getBoundingClientRect();
  const pane = els.reading.getBoundingClientRect();
  if (r.bottom < pane.top || r.top > pane.bottom) closeTermCard(false);
  else placeCard(openTerm);
}, { passive: true });
window.addEventListener("resize", () => { if (openTerm) placeCard(openTerm); });

// ---------- Save my study notes (a printable page, made on this device) -------
const NOTES_MESSAGE_MAX = 240; // characters; longer messages are shortened on the sheet
const NOTES_MESSAGE_SHORT = 120; // used only when the page is very full

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function buildNotes() {
  const sheet = els.notes;
  sheet.replaceChildren();
  const date = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  sheet.append(
    el("h1", null, "My study notes: The Dust Bowl"),
    el("p", "sb-notes__meta", `Made with Study Buddy on ${date}. Reading: ${els.easier.checked ? "Easier reading" : "standard reading"}. Made on this device. Nothing was uploaded.`),
  );
  const name = el("p", "sb-notes__name");
  name.append(el("span", null, "Name:"), el("span", "sb-notes__line"));
  sheet.append(name);

  // Words looked up
  sheet.append(el("h2", null, "Words I looked up"));
  if (lookedUp.size) {
    const dl = el("dl", "sb-notes__words");
    for (const g of lookedUp.values()) {
      const pair = el("div", "sb-notes__word");
      pair.append(el("dt", null, `${g.term} (paragraph ${g.para}): `), el("dd", null, g.def));
      dl.append(pair);
    }
    sheet.append(dl);
  } else {
    sheet.append(el("p", null, "You didn't look up any words this time. Tap a bold word in the reading to see what it means."));
  }

  // The chat: the most recent messages that fit on one page
  sheet.append(el("h2", null, "My conversation with Study Buddy"));
  const ol = el("ol", "sb-notes__chat");
  for (const m of history) {
    let text = m.content;
    if (text.length > NOTES_MESSAGE_MAX) text = `${text.slice(0, NOTES_MESSAGE_MAX - 1).trimEnd()}…`;
    const li = el("li");
    li.append(el("span", "sb-notes__who", `${m.role === "user" ? "You" : m.demo ? "Study Buddy (sample reply)" : "Study Buddy"}: `), document.createTextNode(text));
    ol.append(li);
  }
  if (!history.length) sheet.append(el("p", null, "You haven't chatted with Study Buddy yet."));
  const trimmed = el("p", "sb-notes__note", "Some messages are left out or shortened, so your notes fit on one page.");
  trimmed.hidden = true;
  sheet.append(trimmed, ol);
  sheet.append(el("h2", null, "One thing I learned"), el("p", "sb-notes__write"), el("p", "sb-notes__write"));

  // Lay the sheet out at printed-page width and drop the oldest messages
  // until it fits on one page.
  sheet.classList.add("is-measuring");
  const cm = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--print-area-height")) || 24;
  const maxHeight = (cm * 96) / 2.54;
  const tooTall = () => sheet.scrollHeight > maxHeight;
  // 1. Drop the oldest messages, but keep the latest question and answer.
  while (tooTall() && ol.children.length > 2) {
    ol.firstElementChild.remove();
    trimmed.hidden = false;
  }
  // 2. Still too long: shorten what's left.
  if (tooTall()) {
    for (const li of ol.children) {
      const text = li.lastChild;
      if (text.textContent.length > NOTES_MESSAGE_SHORT) text.textContent = `${text.textContent.slice(0, NOTES_MESSAGE_SHORT - 1).trimEnd()}…`;
    }
    trimmed.hidden = false;
  }
  while (tooTall() && ol.firstElementChild) ol.firstElementChild.remove();
  sheet.classList.remove("is-measuring");
}

els.saveNotes.addEventListener("click", () => {
  closeTermCard(false);
  buildNotes();
  announce("Your study notes are ready. Choose Save as PDF or a printer.");
  window.print();
});
window.addEventListener("beforeprint", buildNotes);

// ---------- Sources: open the list when a link points to it -------------------
function openSources() {
  if (location.hash !== "#sources") return;
  const sources = document.getElementById("sources");
  if (!sources) return;
  sources.open = true;
  sources.scrollIntoView({ block: "start" });
  sources.querySelector("summary").focus({ preventScroll: true });
}
window.addEventListener("hashchange", openSources);

// ---------- Start ------------------------------------------------------------
if (DEMO) showDemoMode(true, FORCED_DEMO && WORKER_URL ? "preview" : "setup");
openSources();
if (els.easier.checked) setLevel(true, true); // the browser may restore the switch
updateCount();
})();
