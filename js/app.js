// Study Buddy page script.
// The chat lives only in this page's memory: nothing is saved, and it is gone
// when the tab closes. The only thing kept (in sessionStorage, which the
// browser also clears when the tab closes) is a random ID so the Worker can
// count messages per visitor. It contains nothing about the student.
(function () {
"use strict";
const { WORKER_URL = "", MAX_MESSAGE_CHARS = 500, MAX_HISTORY_MESSAGES = 12 } = window.STUDY_BUDDY_CONFIG || {};
const { mockReply } = window.StudyBuddyMock;

const DEMO = !WORKER_URL;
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
};

let history = []; // { role: "user" | "assistant", content }
let busy = false;
let warnedAtLimit = false;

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

function addMessage(kind, text) {
  const li = document.createElement("li");
  li.className = `sb-msg sb-msg--${kind}`;
  const who = document.createElement("p");
  who.className = "sb-msg__who";
  if (kind === "student") who.textContent = "You";
  else if (kind === "notice") who.innerHTML = `${NOTICE_ICON}<span>Message not sent</span>`;
  else {
    who.textContent = "Study Buddy";
    if (DEMO) {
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
  let msgs = history.slice(-MAX_HISTORY_MESSAGES);
  while (msgs.length && msgs[0].role !== "user") msgs = msgs.slice(1);
  return msgs;
}

async function demoReply(msgs) {
  await new Promise((r) => setTimeout(r, 500 + Math.random() * 500));
  return mockReply(msgs);
}

class TutorError extends Error {}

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
    throw new TutorError("Study Buddy couldn't connect. Check your internet connection and try again.");
  } finally {
    clearTimeout(timer);
  }
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok || typeof data.reply !== "string") {
    throw new TutorError(data.message || "Study Buddy couldn't answer just now. Try again in a moment.");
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

  addMessage("student", text);
  history.push({ role: "user", content: text });
  els.input.value = "";
  updateCount();
  autoGrow();

  setBusy(true);
  const thinking = addThinking();
  announce("Study Buddy is thinking.");
  try {
    const msgs = recentHistory();
    const reply = DEMO ? await demoReply(msgs) : await workerReply(msgs);
    thinking.remove();
    addMessage("tutor", reply);
    history.push({ role: "assistant", content: reply });
    announce(`Study Buddy says: ${reply}`);
  } catch (err) {
    thinking.remove();
    history.pop(); // keep the conversation in student, tutor order
    const msg = err instanceof TutorError ? err.message : "Something went wrong. Try again.";
    addMessage("notice", msg);
    announce(`Message not sent. ${msg}`);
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

els.starters.forEach((btn) => btn.addEventListener("click", () => {
  if (busy) return;
  const typed = els.input.value.trim();
  const kind = btn.dataset.starter;
  if (kind === "quiz") return send("Quiz me on the reading.");
  if (kind === "word") {
    if (typed && wordCount(typed) <= 3) return send(`Explain the word "${typed.replace(/["“”]/g, "")}".`);
    return send("Can you explain a word from the reading?");
  }
  if (kind === "summary") {
    if (wordCount(typed) >= 12) return send(`Check my summary: ${typed}`);
    return send("I want to write a summary. Can you check it?");
  }
}));

els.clear.addEventListener("click", () => {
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

// ---------- Start ------------------------------------------------------------
if (DEMO) {
  $("[data-demo-note]").hidden = false;
  $("[data-mode-tag]").hidden = false;
}
updateCount();
})();
