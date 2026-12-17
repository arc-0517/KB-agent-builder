// 프로젝트 화면 — 왼쪽은 설계 대화, 오른쪽은 흐름·State·Tool·코드·API 교체·실행 패널.
import { h, clear, icon, toast, autoGrow, fmtTime } from "./dom.js";
import { api, stream } from "./api.js";
import { md } from "./md.js";
import { app, hasKey, go } from "./state.js";
import { renderPanel, TABS, TAB_HELP, nodeDetail, graphModel } from "./panels.js";

const INTAKE_LABELS = [
  ["users", "사용하는 사람"], ["io", "입력과 결과"], ["systems", "사내 시스템"],
  ["approval", "사람 확인"], ["memory", "기억"], ["rules", "규칙"],
];

export function mountProject(root, pid) {
  const view = {
    pid, project: null, tab: "flow", selected: null,
    streaming: false, streamText: "", streamStatus: "", chatError: null, abort: null,
    generating: false, genSteps: [], genError: null, genAbort: null,
    newFlow: false, codeFocus: null, run: null, runAbort: null, runRefs: null, runChat: false,
    disposed: false, pollTimer: null,
  };

  const header = h("div", { class: "p-head" });
  const list = h("div", { class: "chat-list" });
  const readyBox = h("div");
  const ta = h("textarea", { rows: 1, placeholder: "설계에 대한 의견이나 질문을 적어 주세요" });
  const fit = autoGrow(ta);
  const sendBtn = h("button", { class: "send-btn", "aria-label": "보내기" }, icon("arrowUp"));
  const composer = h("div", { class: "composer" },
    h("div", { class: "composer-box" }, ta, sendBtn),
    h("div", { class: "hint" }, "Enter 보내기 · Shift+Enter 줄바꿈"));
  const inspector = h("div", { class: "inspector", hidden: true });
  const chat = h("section", { class: "chat" }, list, readyBox, composer, inspector);
  const panel = h("section", { class: "panel" });
  const pBody = h("div", { class: "p-body" }, chat, panel);
  const wrap = h("div", { style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 } },
    header, pBody);
  root.append(wrap);

  const ctx = {
    view,
    get project() { return view.project; },
    setTab(t) {
      view.tab = t;
      if (t === "flow") view.newFlow = false;
      if (t !== "code") view.codeFocus = null;
      renderPanelArea();
    },
    selectNode(id, switchTab = false) {
      if (switchTab) view.tab = "flow";
      view.selected = id && view.selected === id && !switchTab ? null : id;
      renderPanelArea();
    },
    jumpToCode(lines) {
      view.codeFocus = lines;
      view.tab = "code";
      renderPanelArea();
    },
    generate: () => generate(),
    rerender: () => renderPanelArea(),
    // 실행 탭에서는 설계 대화를 접어 그래프와 결과를 넓게 봅니다
    toggleRunChat() {
      view.runChat = !view.runChat;
      renderPanelArea();
    },
  };

  // ── 입력창 ─────────────────────────────────────────────
  const submit = () => {
    const t = ta.value.trim();
    if (!t || view.streaming || view.generating) return;
    ta.value = "";
    fit();
    sendChat({ content: t });
  };
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submit();
    }
  });
  sendBtn.addEventListener("click", submit);

  // ── 그리기 ─────────────────────────────────────────────
  function renderAll() {
    renderHeader();
    renderChat();
    renderReady();
    renderComposerState();
    renderPanelArea();
  }

  function genButton() {
    const P = view.project;
    let label = "이 설계로 코드 만들기", primary = true;
    if (P.code) {
      if (P.stage === "stale") label = "바뀐 설계로 다시 만들기";
      else { label = "코드 다시 만들기"; primary = false; }
    }
    const b = h("button", { class: "btn sm" + (primary ? " primary" : ""), disabled: !P.design || view.generating || view.streaming },
      view.generating ? h("span", { class: "spin" }) : icon("code", 14), view.generating ? "코드 만드는 중" : label);
    b.addEventListener("click", generate);
    return b;
  }

  function renderHeader() {
    const P = view.project;
    clear(header);
    const name = h("button", { class: "p-name", title: "이름 바꾸기" }, P.name);
    name.addEventListener("click", () => {
      const inp = h("input", { class: "input sm p-name-input", value: P.name });
      const done = async (save) => {
        const v = inp.value.trim();
        if (save && v && v !== P.name) {
          try { view.project = await api(`/api/projects/${pid}`, { method: "PATCH", body: { name: v } }); app.hooks.refreshProjects(); }
          catch (e) { toast(e.message); }
        }
        renderHeader();
      };
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.isComposing) done(true);
        if (e.key === "Escape") done(false);
      });
      inp.addEventListener("blur", () => done(true));
      name.replaceWith(inp);
      inp.focus();
      inp.select();
    });
    const stageLabel = view.generating ? "코드 작성 중" : P.stage_label;
    const del = h("button", { class: "icon-btn", title: "이 에이전트 삭제", "aria-label": "삭제" }, icon("trash"));
    del.addEventListener("click", async () => {
      if (!confirm(`'${P.name}'을(를) 삭제할까요? 대화 기록과 코드가 모두 지워집니다.`)) return;
      try {
        await api(`/api/projects/${pid}`, { method: "DELETE" });
        await app.hooks.refreshProjects();
        go("#/");
      } catch (e) { toast(e.message); }
    });
    header.append(
      h("div", { class: "p-title" }, name, h("span", { class: `stage ${P.stage}` }, stageLabel)),
      h("div", { class: "p-actions" }, genButton(), del));
  }

  function scrollChat(force = false) {
    const near = list.scrollHeight - list.scrollTop - list.clientHeight < 140;
    if (force || near) list.scrollTop = list.scrollHeight;
  }

  function intakeCard(m) {
    const it = view.project.intake || {};
    if (!it.goal) return h("div", { class: "msg user" }, h("div", { class: "bubble" }, m.content));
    const rows = INTAKE_LABELS.filter(([k]) => it[k]);
    return h("div", { class: "msg intake" },
      h("div", { class: "ih" }, "요구사항"),
      h("p", { class: "goal" }, it.goal),
      rows.length ? h("dl", null, rows.map(([k, l]) => [h("dt", null, l), h("dd", null, it[k])])) : null);
  }

  function userMsg(m) {
    const answers = m.answers || [];
    const text = m.text !== undefined ? m.text : (answers.length ? "" : m.content);
    return h("div", { class: "msg user" },
      h("div", { class: "bubble" },
        answers.length ? h("ul", { class: "answers" }, answers.map((a) =>
          h("li", null, h("span", { class: "aq" }, a.question), h("span", { class: "aa" }, a.answer)))) : null,
        text ? h("div", { class: answers.length ? "utext" : "" }, text) : null));
  }

  function questionCard(questions) {
    const answers = {};
    const sendA = h("button", { class: "btn primary sm", disabled: true }, "답변 보내기");
    const update = () => { sendA.disabled = !Object.values(answers).some((x) => x); };
    const groups = questions.map((q) => {
      const custom = h("input", { class: "input sm custom", placeholder: "직접 입력", hidden: true });
      const chips = h("div", { class: "chips" });
      const pick = (val, chipEl) => {
        answers[q.id] = val;
        chips.querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c === chipEl));
        update();
      };
      for (const o of q.options) {
        const c = h("button", { class: "chip", type: "button" }, o, q.recommended === o ? h("span", { class: "rec" }, "추천") : null);
        c.addEventListener("click", () => { custom.hidden = true; pick(o, c); });
        chips.append(c);
      }
      const other = h("button", { class: "chip ghost", type: "button" }, "직접 입력");
      other.addEventListener("click", () => { custom.hidden = false; custom.focus(); pick(custom.value.trim(), other); });
      custom.addEventListener("input", () => { answers[q.id] = custom.value.trim(); update(); });
      chips.append(other);
      return { q, chips, el: h("div", { class: "q" }, h("div", { class: "qt" }, q.question), chips, custom) };
    });
    const useRec = h("button", { class: "btn link small", type: "button" }, "추천안으로 모두 고르기");
    useRec.addEventListener("click", () => {
      for (const g of groups) {
        if (!g.q.recommended) continue;
        answers[g.q.id] = g.q.recommended;
        g.chips.querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c.firstChild && c.firstChild.textContent === g.q.recommended));
      }
      update();
    });
    sendA.addEventListener("click", () => {
      const arr = questions.map((q) => ({ question: q.question, answer: answers[q.id] || "" })).filter((a) => a.answer);
      const extra = ta.value.trim();
      ta.value = "";
      fit();
      sendChat({ content: extra, answers: arr });
    });
    return h("div", { class: "qcard" }, groups.map((g) => g.el),
      h("div", { class: "qfoot" }, questions.some((q) => q.recommended) ? useRec : h("span"),
        h("div", { style: { display: "flex", alignItems: "center", gap: "10px" } },
          h("span", { class: "muted small" }, "덧붙일 말은 아래 입력창에"), sendA)));
  }

  function aiMsg(m, isLast) {
    const el = h("div", { class: "msg ai" },
      h("div", { class: "who" }, "설계 파트너", m.ts ? h("span", null, fmtTime(m.ts)) : null),
      h("div", { class: "body", html: md(m.reply) }));
    if (m.design_changed) {
      el.append(h("button", { class: "design-note", onclick: () => ctx.setTab("flow") }, icon("flow", 14), `설계안 v${m.design_version} 반영 · 흐름 보기`));
    }
    if (isLast && m.questions && m.questions.length && !view.streaming && !view.generating) el.append(questionCard(m.questions));
    return el;
  }

  function streamBubble() {
    view.streamBody = h("div", { class: "body" });
    view.streamStatusEl = h("div", { class: "stream-status" });
    updateStream();
    return h("div", { class: "msg ai" }, h("div", { class: "who" }, "설계 파트너"), view.streamBody, view.streamStatusEl);
  }

  function updateStream() {
    if (!view.streamBody) return;
    view.streamBody.innerHTML = md(view.streamText);
    if (view.streamText && !view.streamStatus) {
      const last = view.streamBody.querySelector("p:last-child, li:last-child") || view.streamBody;
      last.append(h("span", { class: "caret" }));
    }
    clear(view.streamStatusEl);
    const status = view.streamStatus || (view.streamText ? (view.waitingAI ? "AI가 이어서 쓰는 중" : "")
      : (view.project.design ? "설계안을 검토하는 중" : "요구사항을 읽고 첫 설계안을 만드는 중"));
    if (status) view.streamStatusEl.append(h("span", { class: "spin" }), h("span", { class: "dots" }, status));
    scrollChat();
  }

  function renderChat() {
    clear(list);
    const msgs = view.project.messages;
    msgs.forEach((m, i) => {
      if (m.role === "user") list.append(m.intake ? intakeCard(m) : userMsg(m));
      else list.append(aiMsg(m, i === msgs.length - 1));
    });
    if (view.streaming) list.append(streamBubble());
    else if (view.chatError) {
      list.append(h("div", { class: "err" }, icon("alert"), h("div", null, view.chatError, " ",
        msgs.length && msgs[msgs.length - 1].role === "user"
          ? h("button", { class: "btn link", onclick: () => sendChat(null) }, "다시 시도") : null)));
    } else if (msgs.length && msgs[msgs.length - 1].role === "user") {
      list.append(h("div", { class: "notice" }, icon("alert"), h("div", null, "아직 답을 받지 못했습니다. ",
        h("button", { class: "btn link", onclick: () => sendChat(null) }, "응답 받기"))));
    }
    scrollChat(true);
  }

  function renderReady() {
    clear(readyBox);
    const P = view.project;
    if (P.design && P.status === "ready" && !view.streaming && !view.generating && (!P.code || P.stage === "stale")) {
      readyBox.append(h("div", { class: "ready-bar" },
        h("span", null, P.code ? "설계가 바뀌었습니다. 바뀐 설계로 코드를 다시 만들 수 있습니다." : "설계가 정리되었습니다. 이제 코드를 만들 수 있습니다."),
        h("button", { class: "btn primary sm", onclick: generate }, icon("code", 14), P.code ? "다시 만들기" : "이 설계로 코드 만들기")));
    }
  }

  function renderComposerState() {
    const busy = view.streaming || view.generating;
    sendBtn.disabled = busy;
    ta.placeholder = view.generating ? "코드를 만드는 중입니다…" : (view.project && view.project.code
      ? "바꾸고 싶은 점을 적으면 설계를 고칩니다 (코드는 다시 만들어야 반영됩니다)"
      : "설계에 대한 의견이나 질문을 적어 주세요");
  }

  function renderPanelArea() {
    if (!view.project) return;
    const prevBody = panel.querySelector(".panel-body");
    const keepScroll = prevBody && panel.dataset.tab === view.tab ? prevBody.scrollTop : 0;
    clear(panel);
    const tabs = h("div", { class: "tabs", role: "tablist" }, TABS.map(([id, label]) => {
      const b = h("button", { class: "tab" + (view.tab === id ? " on" : ""), role: "tab", title: TAB_HELP[id] || "" }, label,
        id === "flow" && view.newFlow ? h("span", { class: "new", title: "설계안이 바뀌었습니다" }) : null);
      b.addEventListener("click", () => ctx.setTab(id));
      return b;
    }));
    pBody.classList.toggle("run-wide", view.tab === "run" && !view.runChat);
    const body = h("div", { class: `panel-body tab-${view.tab}` });
    body.append(renderPanel(ctx));
    panel.append(tabs, body);
    panel.dataset.tab = view.tab;
    renderInspector();
    if (view.tab === "code" && view.codeFocus) {
      const line = body.querySelector(`.cl[data-n="${view.codeFocus[0]}"]`);
      if (line) requestAnimationFrame(() => line.scrollIntoView({ block: "center" }));
    } else if (keepScroll) {
      body.scrollTop = keepScroll;
    }
  }

  // 노드를 고르면 대화 영역 위에 노드 설명을 펼칩니다 (그래프는 오른쪽에 그대로)
  function renderInspector() {
    clear(inspector);
    const P = view.project;
    const detail = view.tab === "flow" && view.selected && P.design ? nodeDetail(ctx, graphModel(P), view.selected) : null;
    inspector.hidden = !detail;
    if (detail) {
      inspector.append(detail);
      inspector.scrollTop = 0;
    }
  }

  // ── 설계 대화 ──────────────────────────────────────────
  async function sendChat(payload) {
    if (view.streaming || view.generating) return;
    if (!hasKey()) { app.hooks.openSettings("설계 대화를 하려면 AI 제공사와 API Key가 필요합니다."); return; }
    const P = view.project;
    if (payload && (payload.content || (payload.answers && payload.answers.length))) {
      P.messages.push({ role: "user", text: payload.content || "", answers: payload.answers || [], content: payload.content || "", ts: Date.now() / 1000 });
    }
    view.streaming = true;
    view.streamText = "";
    view.streamStatus = "";
    view.chatError = null;
    renderHeader(); renderChat(); renderReady(); renderComposerState();
    if (!P.design) renderPanelArea();

    const ctrl = new AbortController();
    view.abort = ctrl;
    let restore = null, gotTurn = false;
    // 답을 쓰다가 1.5초 넘게 글자가 오지 않으면 멈춘 게 아니라 기다리는 중임을 알립니다
    let lastDelta = Date.now();
    view.waitingAI = false;
    const waitTimer = setInterval(() => {
      const wait = view.streaming && !!view.streamText && !view.streamStatus && Date.now() - lastDelta > 1500;
      if (wait !== view.waitingAI) { view.waitingAI = wait; updateStream(); }
    }, 400);
    try {
      await stream(`/api/projects/${pid}/chat`, payload || {}, (ev) => {
        if (view.disposed) return;
        if (ev.type === "delta") { lastDelta = Date.now(); view.waitingAI = false; view.streamText += ev.text; view.streamStatus = ""; updateStream(); }
        else if (ev.type === "status") { view.streamStatus = ev.text; updateStream(); }
        else if (ev.type === "turn") {
          gotTurn = true;
          const hadDesign = !!view.project.design;
          view.project = ev.project;
          if (ev.message.design_changed) {
            if (!hadDesign || view.tab === "flow") { view.tab = "flow"; view.newFlow = false; }
            else view.newFlow = true;
            if (view.selected && !(ev.project.design.nodes || []).some((n) => n.id === view.selected)) view.selected = null;
          }
        } else if (ev.type === "error") { view.chatError = ev.error; restore = ev.restore; }
      }, ctrl.signal);
    } catch (e) {
      view.chatError = e.message;
    }
    clearInterval(waitTimer);
    view.waitingAI = false;
    if (view.disposed) return;
    view.streaming = false;
    view.abort = null;
    view.streamBody = null;
    if (!gotTurn) {
      try { view.project = await api(`/api/projects/${pid}`); } catch { /* 그대로 둠 */ }
      if (restore) { ta.value = restore; fit(); }
    }
    renderAll();
    app.hooks.refreshProjects();
  }

  // ── 코드 만들기 ────────────────────────────────────────
  async function generate() {
    const P = view.project;
    if (!P.design || view.generating || view.streaming) return;
    if (!hasKey()) { app.hooks.openSettings("코드를 만들려면 AI 제공사와 API Key가 필요합니다."); return; }
    if (P.code && !confirm("지금 코드를 새로 만든 코드로 바꿉니다. 계속할까요?")) return;
    view.generating = true;
    view.genSteps = [];
    view.genError = null;
    view.tab = "code";
    view.codeFocus = null;
    renderAll();
    const ctrl = new AbortController();
    view.genAbort = ctrl;
    try {
      await stream(`/api/projects/${pid}/generate`, {}, (ev) => {
        if (view.disposed) return;
        if (ev.type === "step") {
          const i = view.genSteps.findIndex((s) => s.id === ev.id);
          if (i >= 0) view.genSteps[i] = ev; else view.genSteps.push(ev);
          if (view.tab === "code") renderPanelArea();
        } else if (ev.type === "done") {
          view.project = ev.project;
          view.run = null;
          toast(ev.project.code.ok ? "코드를 만들었습니다" : "코드를 만들었지만 확인할 문제가 남았습니다");
        } else if (ev.type === "error") {
          view.genError = ev.error;
        }
      }, ctrl.signal);
    } catch (e) {
      view.genError = e.message;
    }
    if (view.disposed) return;
    view.generating = false;
    view.genAbort = null;
    renderAll();
    app.hooks.refreshProjects();
  }

  function pollGenerating() {
    view.pollTimer = setTimeout(async () => {
      if (view.disposed) return;
      try {
        const p = await api(`/api/projects/${pid}`);
        if (!p.generating) {
          view.project = p;
          view.generating = false;
          renderAll();
          app.hooks.refreshProjects();
          return;
        }
      } catch { /* 다시 시도 */ }
      pollGenerating();
    }, 3000);
  }

  // ── 시작 ───────────────────────────────────────────────
  (async () => {
    if (!app.scope) api("/api/scope").then((s) => { app.scope = s; }).catch(() => {});
    try {
      view.project = await api(`/api/projects/${pid}`);
    } catch (e) {
      clear(wrap);
      wrap.append(h("div", { class: "empty" }, h("div", { class: "inner" }, h("b", null, "프로젝트를 열 수 없습니다"), h("p", null, e.message),
        h("button", { class: "btn", onclick: () => go("#/") }, "홈으로"))));
      return;
    }
    if (view.disposed) return;
    if (view.project.generating) {
      view.generating = true;
      view.tab = "code";
      view.genSteps = [{ id: "bg", label: "다른 화면에서 시작한 코드 만들기가 진행 중입니다", state: "active" }];
      pollGenerating();
    }
    renderAll();
    const msgs = view.project.messages;
    if (msgs.length === 1 && msgs[0].role === "user" && !view.generating) {
      if (hasKey()) sendChat(null);
    }
  })();

  return () => {
    view.disposed = true;
    if (view.abort) view.abort.abort();
    if (view.genAbort) view.genAbort.abort();
    if (view.runAbort) view.runAbort.abort();
    clearTimeout(view.pollTimer);
  };
}
