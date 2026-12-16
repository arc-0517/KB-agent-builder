// AI 튜터 패널 — 수업 개념 화면 오른쪽에 붙습니다. 질문하면 수업 자료를 근거로 답합니다.
// 대화 상태는 이 모듈이 들고 있어서, 개념 페이지를 옮겨 다녀도 대화와 진행 중인 답변이 이어집니다.
import { h, append, clear, icon, toast, autoGrow, fmtTime } from "./dom.js";
import { api, stream } from "./api.js";
import { app, hasKey } from "./state.js";
import { richEl } from "./md.js";

const T = {
  loaded: false,
  messages: [],
  streaming: false,
  streamText: "",
  status: "",
  sources: [],
  pending: null,     // 보낸 질문 (답이 오기 전 화면에 표시)
  error: "",
  abort: null,
  draft: "",
};
const views = new Set();   // 지금 화면에 붙어 있는 패널들
const notify = () => views.forEach((v) => v.render());

async function load() {
  if (T.loaded) return;
  try {
    const r = await api("/api/tutor");
    T.messages = r.messages || [];
    T.loaded = true;
    notify();
  } catch (e) { T.error = e.message; notify(); }
}

export async function ask(text, ctx = {}) {
  text = String(text || "").trim();
  if (!text) return;
  if (T.streaming) { toast("답변을 받는 중입니다. 끝난 뒤에 다시 물어봐 주세요."); return; }
  if (!hasKey()) { app.hooks.openSettings("AI 튜터를 쓰려면 AI 제공사와 API Key가 필요합니다."); return; }
  T.streaming = true;
  T.streamText = "";
  T.status = "수업 자료에서 찾는 중";
  T.sources = [];
  T.error = "";
  T.pending = { role: "user", content: text, concept: ctx.conceptId || null, ts: Date.now() / 1000 };
  T.abort = new AbortController();
  views.forEach((v) => v.open && v.open());
  notify();
  let finished = false;
  try {
    await stream("/api/tutor/chat", { content: text, concept_id: ctx.conceptId || null }, (ev) => {
      if (ev.type === "status") T.status = ev.text;
      else if (ev.type === "sources") T.sources = ev.sources || [];
      else if (ev.type === "delta") { T.streamText += ev.text; T.status = ""; }
      else if (ev.type === "done") {
        T.messages.push(ev.user, ev.message);
        finished = true;
      } else if (ev.type === "error") {
        T.error = ev.error;
        if (ev.restore) T.draft = ev.restore;
        finished = true;
      }
      notify();
    }, T.abort.signal);
    if (!finished && T.abort && !T.abort.signal.aborted) T.error = "답변이 중간에 끊겼습니다. 다시 물어봐 주세요.";
  } catch (e) {
    T.error = e.message;
    T.draft = text;
  } finally {
    if (T.abort && T.abort.signal.aborted && T.streamText) {
      // 멈춘 답변도 화면에는 남겨 둡니다 (저장은 하지 않음)
      T.messages.push(T.pending, { role: "assistant", content: T.streamText + "\n\n_(답변을 멈췄습니다)_", sources: T.sources, ts: Date.now() / 1000, local: true });
    }
    T.streaming = false;
    T.pending = null;
    T.streamText = "";
    T.status = "";
    T.abort = null;
    notify();
  }
}

function stop() { if (T.abort) T.abort.abort(); }

async function reset() {
  if (T.streaming) return;
  if (T.messages.length && !confirm("튜터와 나눈 대화를 모두 지울까요?")) return;
  try {
    await api("/api/tutor", { method: "DELETE" });
    T.messages = [];
    T.error = "";
    notify();
  } catch (e) { toast(e.message); }
}

// ── 패널 ─────────────────────────────────────────────────
// ctx(): { conceptId, conceptTitle } — 지금 읽고 있는 개념
export function mountTutor(container, ctx) {
  const root = h("aside", { class: "tutor" });
  const list = h("div", { class: "tutor-list" });
  const input = h("textarea", { rows: 1, placeholder: "수업 내용에 대해 무엇이든 물어보세요" });
  const fit = autoGrow(input, 180);
  input.value = T.draft;
  input.addEventListener("input", () => { T.draft = input.value; });
  let composing = false;
  input.addEventListener("compositionstart", () => { composing = true; });
  input.addEventListener("compositionend", () => { composing = false; });
  const send = () => {
    const text = input.value.trim();
    if (!text || T.streaming) return;
    input.value = "";
    T.draft = "";
    fit();
    ask(text, { conceptId: ctx().conceptId });
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !composing && !e.isComposing) { e.preventDefault(); send(); }
  });
  const sendBtn = h("button", { class: "send-btn", type: "button", "aria-label": "보내기" });
  sendBtn.addEventListener("click", () => (T.streaming ? stop() : send()));

  const head = h("div", { class: "tutor-head" });
  const keyNote = h("div", { class: "tutor-key" });
  root.append(head, list, h("div", { class: "tutor-foot" }, keyNote,
    h("div", { class: "composer-box" }, input, sendBtn),
    h("div", { class: "tutor-hint" }, "Enter 보내기 · Shift+Enter 줄바꿈")));

  let lastCount = -1;
  let lastHist = "";
  let wasStreaming = false;
  const hist = h("div", { class: "tutor-hist" });
  const live = h("div", { class: "tutor-live" });
  list.append(hist, live);

  function sourceChips(sources) {
    if (!sources || !sources.length) return null;
    return h("div", { class: "t-sources" },
      h("div", { class: "t-sources-h" }, "참고한 수업 자료"),
      sources.map((s) => h("a", { class: "t-src", href: `#/concepts/${s.cid}`, title: `${s.label} ${s.lesson} › ${s.title}` },
        h("span", { class: "t-src-l" }, s.label), h("span", { class: "t-src-t" }, s.title))));
  }

  function bubble(m) {
    if (m.role === "user") {
      return h("div", { class: "tmsg user" }, h("div", { class: "bubble" }, m.content));
    }
    return h("div", { class: "tmsg ai" },
      richEl(m.content, { cls: "t-body" }),
      sourceChips(m.sources),
      h("div", { class: "t-meta" }, m.model ? `${m.model} · ` : "", fmtTime(m.ts)));
  }

  function emptyState(c) {
    return h("div", { class: "tutor-empty" },
      h("div", { class: "te-title" }, c.conceptId ? `${c.conceptTitle}에 대해 물어보세요` : "수업 내용에 대해 물어보세요"),
      h("p", null, "질문하면 1~2주차 수업 노트북에서 근거를 찾아, 어느 주차·노트북·섹션에서 배웠는지와 코드를 함께 알려 드립니다."),
      h("p", { class: "muted small" }, "예: \"조건부 엣지의 path_map은 왜 필요한가요?\""));
  }

  function render() {
    const c = ctx();
    const st = app.settings;
    clear(head);
    append(head, [
      h("div", { class: "tutor-title" },
        h("b", null, "AI 튜터"),
        h("span", { class: "tutor-model" }, st && hasKey() ? `${st.provider === "openai" ? "GPT" : "Claude"} · ${st.chat_model[st.provider]}` : "설정 필요")),
      h("div", { class: "tutor-ctx" },
        c.conceptId ? h("span", { class: "ctx-chip" }, icon("book", 12), `${c.conceptId} ${c.conceptTitle}`) : h("span", { class: "ctx-chip muted" }, "전체 과정"),
        h("button", { class: "icon-btn", type: "button", title: "새 대화", "aria-label": "새 대화", disabled: T.streaming || !T.messages.length, onclick: reset }, icon("trash", 14))),
    ]);

    const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    const count = T.messages.length;
    const histKey = `${count}|${T.loaded}|${T.streaming}|${c.conceptId}`;
    if (histKey !== lastHist) {          // 지난 대화는 바뀔 때만 다시 그립니다
      clear(hist);
      if (!T.loaded && !T.error) hist.append(h("div", { class: "tutor-loading" }, h("span", { class: "spin" })));
      else if (!count && !T.streaming) hist.append(emptyState(c));
      append(hist, T.messages.map(bubble));
      lastHist = histKey;
    }
    clear(live);
    if (T.streaming) {
      live.append(bubble(T.pending));
      live.append(h("div", { class: "tmsg ai" },
        T.streamText ? richEl(T.streamText, { cls: "t-body caret" }) : null,
        T.status ? h("div", { class: "stream-status" }, h("span", { class: "spin" }), T.status) : null,
        sourceChips(T.sources)));
    }
    if (T.error) live.append(h("div", { class: "err" }, icon("alert"), h("div", null, T.error)));
    if (atBottom || count !== lastCount || (T.streaming && !wasStreaming)) list.scrollTop = list.scrollHeight;
    lastCount = count;
    wasStreaming = T.streaming;

    clear(keyNote);
    if (!hasKey()) {
      keyNote.append(h("div", { class: "notice" }, icon("alert"),
        h("div", null, "AI 튜터는 설정한 AI(GPT 또는 Claude)로 답합니다. ",
          h("button", { class: "btn link", onclick: () => app.hooks.openSettings() }, "API Key 설정"))));
    }
    input.disabled = !hasKey();
    clear(sendBtn);
    sendBtn.append(icon(T.streaming ? "stop" : "arrowUp", 16));
    sendBtn.setAttribute("aria-label", T.streaming ? "멈추기" : "보내기");
    if (T.draft && !input.value) { input.value = T.draft; fit(); }
  }

  const view = { render, open: null };
  views.add(view);
  container.append(root);
  render();
  load();
  return {
    el: root,
    render,
    focus: () => input.focus(),
    setOpen: (fn) => { view.open = fn; },
    destroy: () => { views.delete(view); root.remove(); },
  };
}
