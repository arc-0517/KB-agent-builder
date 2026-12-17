// 실행 탭 — 만든 에이전트를 돌려 보고, 노드가 지나가는 순서와 Agent의 Tool 호출, 사람 확인(interrupt)을 보여 줍니다.
import { h, append, clear, icon, toast } from "./dom.js";
import { api, stream } from "./api.js";
import { renderGraph } from "./graph.js";
import { graphModel, isFresh, codeReady } from "./panels.js";
import { providerLabel } from "./state.js";

function newRun() {
  return { status: "idle", items: [], pending: [], paused: null, final: null, error: null, visited: [], active: null, draft: null, started: 0, ended: 0 };
}

const clip = (t, n) => { t = String(t ?? ""); return t.length > n ? t.slice(0, n) + " …" : t; };
const ROLE = { human: "사용자", ai: "AI", tool: "Tool", system: "시스템" };

// ── 입력 폼 ──────────────────────────────────────────────
function makeDraft(sample, design) {
  const fields = new Map(((design && design.state) || []).map((f) => [f.name, f]));
  return Object.entries(sample || {}).map(([key, value]) => {
    const f = fields.get(key);
    const isMsgs = Array.isArray(value) && value.length === 1 && value[0] && typeof value[0] === "object" && "content" in value[0];
    const kind = isMsgs ? "messages" : typeof value === "number" ? "number" : typeof value === "boolean" ? "bool" : typeof value === "string" ? "text" : "json";
    const filled = !(value === "" || value === 0 || value === false || value == null || (Array.isArray(value) && !value.length) || (typeof value === "object" && !Array.isArray(value) && !Object.keys(value).length));
    const main = f ? f.role === "input" : (isMsgs || filled);
    let text = "";
    if (kind === "messages") text = String(value[0].content ?? "");
    else if (kind === "number") text = Number(value).toLocaleString("ko-KR");
    else if (kind === "json") text = JSON.stringify(value);
    else if (kind === "text") text = value;
    return { key, kind, main, text, checked: value === true, desc: f ? f.desc.replace(/^입력:\s*/, "") : "" };
  });
}

function collectInput(R) {
  const out = {};
  for (const f of R.draft) {
    if (f.kind === "messages") out[f.key] = [{ role: "user", content: f.text }];
    else if (f.kind === "number") {
      const n = Number(String(f.text).replace(/[,\s원]/g, ""));
      if (Number.isNaN(n)) throw new Error(`${f.key}: 숫자를 입력해 주세요`);
      out[f.key] = n;
    } else if (f.kind === "bool") out[f.key] = f.checked;
    else if (f.kind === "json") {
      try { out[f.key] = JSON.parse(f.text || "null"); } catch { throw new Error(`${f.key}: 형식이 올바르지 않습니다 (JSON)`); }
    } else out[f.key] = f.text;
  }
  return out;
}

function buildForm(ctx) {
  const R = ctx.view.run;
  const mk = (f) => {
    let input;
    if (f.kind === "bool") {
      input = h("input", { type: "checkbox", checked: f.checked });
      input.addEventListener("change", () => { f.checked = input.checked; });
    } else {
      const long = f.kind === "messages" || f.kind === "json" || f.text.length > 40;
      input = long
        ? h("textarea", { class: "textarea" + (f.kind === "json" ? " mono" : ""), rows: f.kind === "messages" ? 3 : 2, value: f.text })
        : h("input", { class: "input", value: f.text, inputmode: f.kind === "number" ? "numeric" : null });
      input.addEventListener("input", () => { f.text = input.value; });
    }
    const title = f.kind === "messages" ? "사용자 메시지" : (f.desc || f.key);
    return h("div", { class: "field" }, h("div", { class: "flabel" }, title, h("span", { class: "mono" }, f.key)), input);
  };
  const main = R.draft.filter((f) => f.main), rest = R.draft.filter((f) => !f.main);
  return h("div", { class: "run-form" },
    main.length ? main.map(mk) : h("p", { class: "muted small" }, "입력 칸이 없습니다."),
    rest.length ? h("details", null, h("summary", null, `나머지 State 칸 초기값 (${rest.length}개)`), rest.map(mk)) : null);
}

// ── 실행 흐름 ────────────────────────────────────────────
async function start(ctx) {
  const R = ctx.view.run;
  let input;
  try { input = collectInput(R); } catch (e) { toast(e.message); return; }
  Object.assign(R, { status: "running", items: [], pending: [], paused: null, final: null, error: null, visited: [], active: null, started: Date.now(), ended: 0, focus: null });
  // 실행을 시작하면 입력값은 접어서 그래프와 기록을 넓게 보여 줍니다
  if (ctx.view.runRefs && ctx.view.runRefs.form) ctx.view.runRefs.form.open = false;
  refresh(ctx, true);
  await consume(ctx, `/api/projects/${ctx.project.id}/run`, { input });
}

async function resume(ctx, value) {
  const R = ctx.view.run;
  const waiting = R.items.find((x) => !x.done);
  if (waiting) waiting.answer = value === null ? "계속 실행" : value;
  R.status = "running";
  R.paused = null;
  refresh(ctx, true);
  await consume(ctx, `/api/projects/${ctx.project.id}/run/resume`, { value });
}

async function stop(ctx) {
  const R = ctx.view.run;
  if (ctx.view.runAbort) ctx.view.runAbort.abort();
  try { await api(`/api/projects/${ctx.project.id}/run/stop`, { method: "POST" }); } catch { /* 이미 끝남 */ }
  R.status = "stopped";
  R.active = null;
  R.ended = Date.now();
  refresh(ctx);
}

async function consume(ctx, url, body) {
  const R = ctx.view.run;
  const ctrl = new AbortController();
  ctx.view.runAbort = ctrl;
  try {
    await stream(url, body, (ev) => onEvent(ctx, ev), ctrl.signal);
  } catch (e) {
    R.status = "error";
    R.error = { error: e.message };
  }
  if (R.status === "running" && !ctrl.signal.aborted) {
    R.status = "error";
    R.error = R.error || { error: "실행이 중간에 끊겼습니다. 다시 실행해 주세요." };
  }
  refresh(ctx);
}

function newGroup(R, node) {
  const g = { node, update: null, inner: [], logs: R.pending.splice(0), done: false };
  R.items.push(g);
  return g;
}

function onEvent(ctx, ev) {
  const R = ctx.view.run;
  switch (ev.type) {
    case "started": {
      // 코드를 불러오며 찍힌 출력(API Key 로딩, 모델 준비 등)은 노드와 따로 보여 줍니다
      if (R.pending.length) {
        const g = newGroup(R, "__setup__");
        g.done = true;
      }
      break;
    }
    case "log": {
      const g = R.items.find((x) => !x.done);
      if (g) g.logs.push(ev.text); else R.pending.push(ev.text);
      break;
    }
    case "step": {
      if (!ev.ns || !ev.ns.length) {
        let g = R.items.find((x) => x.node === ev.node && !x.done);
        if (!g) g = newGroup(R, ev.node);
        g.update = ev.update;
        g.done = true;
        R.visited.push(ev.node);
        if (R.active === ev.node) R.active = null;
      } else {
        const parent = String(ev.ns[0]).split(":")[0];
        let g = R.items.find((x) => x.node === parent && !x.done);
        if (!g) g = newGroup(R, parent);
        if (ev.update && (typeof ev.update !== "object" || Object.keys(ev.update).length)) g.inner.push({ node: ev.node, update: ev.update });
        R.active = parent;
      }
      break;
    }
    case "paused": {
      R.status = "paused";
      R.paused = ev;
      const node = (ev.next || [])[0];
      if (node && !R.items.some((x) => x.node === node && !x.done)) newGroup(R, node);
      R.active = node || null;
      break;
    }
    case "done":
      R.status = "done"; R.final = ev.state; R.active = null; R.ended = Date.now();
      break;
    case "error":
      R.status = "error"; R.error = ev; R.ended = Date.now();
      break;
    case "stopped":
      R.status = "stopped"; R.active = null;
      break;
    default:
      return;
  }
  refresh(ctx);
}

// ── 화면 ─────────────────────────────────────────────────
function fmtArgs(args) {
  if (!args || typeof args !== "object") return "";
  return Object.entries(args).map(([k, v]) => `${k}=${typeof v === "string" ? `"${clip(v, 40)}"` : clip(JSON.stringify(v), 40)}`).join(", ");
}

function innerItems(x, emulated) {
  const u = x.update || {};
  const msgs = Array.isArray(u.messages) ? u.messages : [];
  const out = [];
  if (x.node === "model") {
    for (const m of msgs) {
      if (m && m.tool_calls && m.tool_calls.length) {
        out.push(h("div", { class: "tl-inner" }, h("div", { class: "ih" }, h("b", null, "Agent 판단"), "Tool 호출",
          m.tool_calls.map((tc) => h("span", { class: "mono-tag" }, `${tc.name}(${fmtArgs(tc.args)})`)))));
      } else if (m && m.content) {
        out.push(h("div", { class: "tl-inner" }, h("div", { class: "ih" }, h("b", null, "Agent 답변")), h("pre", null, clip(m.content, 700))));
      }
    }
    if (u.structured_response) {
      out.push(h("div", { class: "tl-inner" }, h("div", { class: "ih" }, h("b", null, "구조화 결과"), h("span", { class: "muted" }, "response_format")),
        h("pre", null, JSON.stringify(u.structured_response, null, 1))));
    }
  } else if (x.node === "tools") {
    for (const m of msgs) {
      if (!m) continue;
      out.push(h("div", { class: "tl-inner" }, h("div", { class: "ih" }, h("b", null, `${m.name || "Tool"} 결과`),
        emulated.has(m.name) ? h("span", { class: "tag line" }, "Emulator 응답") : h("span", { class: "tag dark" }, "실제 함수 실행")),
      h("pre", null, clip(m.content, 900))));
    }
  } else {
    out.push(h("div", { class: "tl-inner" }, h("div", { class: "ih" }, h("b", null, x.node)), h("pre", null, clip(JSON.stringify(u, null, 1), 600))));
  }
  return out;
}

function valueText(k, v) {
  if (k === "messages" && Array.isArray(v)) {
    return v.map((m) => (m && typeof m === "object" && "content" in m ? `${ROLE[m._msg] || m._msg || m.role || ""}: ${m.content}` : JSON.stringify(m))).join("\n");
  }
  if (Array.isArray(v) && v.every((x) => typeof x === "string")) return v.map((x) => `· ${x}`).join("\n");
  if (typeof v === "string") return v;
  if (typeof v === "number") return v.toLocaleString("ko-KR");
  return JSON.stringify(v);
}

function updateView(u) {
  if (!u || typeof u !== "object") return null;
  const rows = [];
  for (const [k, v] of Object.entries(u)) rows.push(h("span", { class: "k" }, k), h("span", { class: "v" }, clip(valueText(k, v), 600)));
  return rows.length ? h("div", { class: "upd" }, rows) : null;
}

function pauseCard(ctx, label) {
  const ev = ctx.view.run.paused;
  const node = (ev.next || [])[0];
  const value = (ev.interrupts || [])[0];
  let message = "", options = [], extras = [];
  if (ev.static) {
    message = `${label(node)} 노드를 실행하기 전에 멈추도록(interrupt_before) 설정되어 있습니다. 지금까지의 State를 확인하고 계속 실행하세요.`;
  } else if (value && typeof value === "object" && !Array.isArray(value)) {
    message = value.message || value.question || "";
    options = Array.isArray(value.options) ? value.options : [];
    extras = Object.entries(value).filter(([k]) => !["message", "question", "options"].includes(k));
    if (!message) message = JSON.stringify(value);
  } else if (value != null) {
    message = String(value);
  }
  const custom = h("input", { class: "input sm", placeholder: "직접 입력해 답하기" });
  const sendCustom = () => { const t = custom.value.trim(); if (t) resume(ctx, t); };
  custom.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) sendCustom(); });
  return h("div", { class: "pause-card" },
    h("div", { class: "pt" }, icon("alert"), `${label(node)}에서 멈췄습니다 — 사람의 확인이 필요합니다`),
    h("p", { class: "pm" }, message),
    extras.length ? h("dl", { class: "kv", style: { marginTop: "0", marginBottom: "12px" } }, extras.map(([k, v]) => [h("dt", null, k), h("dd", null, clip(valueText(k, v), 300))])) : null,
    ev.static
      ? h("button", { class: "btn primary", onclick: () => resume(ctx, null) }, icon("play", 14), "계속 실행")
      : [
        options.length ? h("div", { class: "chips" }, options.map((o) => h("button", { class: "chip", onclick: () => resume(ctx, o) }, typeof o === "string" ? o : JSON.stringify(o)))) : null,
        h("div", { class: "row" }, custom, h("button", { class: "btn sm", onclick: sendCustom }, "답 보내기")),
      ],
    h("div", { class: "small muted", style: { marginTop: "10px" } },
      ev.static ? "Checkpointer에 저장된 상태에서 invoke(None)으로 이어서 실행합니다."
        : "그래프는 Checkpointer(InMemorySaver)에 상태를 저장하고 기다립니다. 답을 고르면 Command(resume=답)으로 멈춘 노드부터 이어서 실행합니다."));
}

function finalCard(ctx) {
  const R = ctx.view.run;
  const st = R.final || {};
  const d = ctx.project.design;
  let keys = ((d && d.state) || []).filter((f) => f.role === "output").map((f) => f.name).filter((k) => k in st);
  if (!keys.length) keys = ["answer", "result", "final_answer", "response", "final_report"].filter((k) => k in st);
  const secs = R.ended && R.started ? ((R.ended - R.started) / 1000).toFixed(1) : null;
  return h("div", { class: "final" },
    h("div", { class: "ft" }, "실행 완료", secs ? h("span", { class: "muted", style: { fontWeight: 400 } }, ` · ${secs}초`) : null),
    keys.map((k) => h("div", { class: "out" }, h("div", { class: "k" }, k), h("div", { class: "v" }, valueText(k, st[k])))),
    h("details", null, h("summary", null, "전체 State 보기"), h("pre", null, JSON.stringify(st, null, 1))));
}

function errorCard(ctx) {
  const e = ctx.view.run.error || {};
  return h("div", { class: "err" }, icon("alert"),
    h("div", { style: { flex: 1, minWidth: 0 } },
      h("div", null, h("b", null, "실행 중 오류 "), e.error || ""),
      e.line ? h("button", { class: "btn link", onclick: () => ctx.jumpToCode([e.line, e.line]) }, `코드 ${e.line}행 보기`) : null,
      e.traceback ? h("details", null, h("summary", null, "자세한 오류 내용"), h("pre", null, e.traceback)) : null));
}

// 노드 실행마다 번호를 붙입니다 (그래프 배지와 오른쪽 기록이 같은 번호를 씁니다)
function numberItems(R) {
  let n = 0;
  for (const g of R.items) g.no = g.node === "__setup__" ? null : ++n;
  return n;
}

function jumpToItem(ctx, nodeId, label) {
  const refs = ctx.view.runRefs;
  const R = ctx.view.run;
  const idx = R.items.map((g, i) => (g.node === nodeId ? i : -1)).filter((i) => i >= 0).pop();
  if (refs.gr) refs.gr.select(nodeId);
  if (idx === undefined) { toast(`${label(nodeId)}: 아직 실행되지 않은 노드입니다`); return; }
  const li = refs.log.querySelector(`li[data-idx="${idx}"]`);
  if (!li) return;
  li.scrollIntoView({ block: "start", behavior: "smooth" });
  li.classList.remove("flash");
  void li.offsetWidth;
  li.classList.add("flash");
}

function scrollLogTo(ctx, sel) {
  const el = ctx.view.runRefs.log.querySelector(sel);
  if (el) el.scrollIntoView({ block: "start", behavior: "smooth" });
}

function statusBar(ctx, label, steps) {
  const R = ctx.view.run;
  const secs = R.ended && R.started ? ((R.ended - R.started) / 1000).toFixed(1) : null;
  const goBtn = (text, sel) => h("button", { class: "btn sm", onclick: () => scrollLogTo(ctx, sel) }, text);
  switch (R.status) {
    case "running":
      return h("div", { class: "run-status running" }, h("span", { class: "spin" }),
        h("span", null, R.active ? [h("b", null, label(R.active)), " 실행 중"] : "다음 노드로 넘어가는 중"));
    case "paused": {
      const node = (R.paused && (R.paused.next || [])[0]) || R.active;
      return h("div", { class: "run-status paused" }, icon("alert"),
        h("span", null, h("b", null, label(node)), "에서 멈춤 — 사람 확인 대기"), goBtn("답하러 가기", ".pause-card"));
    }
    case "done":
      return h("div", { class: "run-status done" }, icon("check", 14),
        h("span", null, h("b", null, "실행 완료"), ` · ${steps}단계${secs ? ` · ${secs}초` : ""}`), goBtn("결과 보기", ".final"));
    case "error":
      return h("div", { class: "run-status error" }, icon("alert"), h("span", null, h("b", null, "오류로 멈춤")), goBtn("오류 보기", ".err"));
    case "stopped":
      return h("div", { class: "run-status" }, h("span", null, "실행을 중지했습니다"));
    default:
      return h("div", { class: "run-status" }, h("span", { class: "muted" }, "실행 전 — 입력값을 확인하고 실행을 누르세요"));
  }
}

function refresh(ctx, scrollEnd = false) {
  const refs = ctx.view.runRefs;
  if (!refs || !refs.pane.isConnected) return;
  const R = ctx.view.run;
  const P = ctx.project;
  const model = graphModel(P);
  const label = (id) => (id === "__setup__" ? "코드 불러오기" : (model.nodes.find((n) => n.id === id) || {}).label || id);
  const emulated = new Set((P.code.build && P.code.build.emulated_tools) || []);
  const log = refs.log;
  const nearEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 160;
  const steps = numberItems(R);

  // 그래프 — 실행 순서 번호, 지금 실행 중인 노드, 사람 확인을 기다리는 노드를 표시합니다
  const order = new Map();
  for (const g of R.items) if (g.no) order.set(g.node, [...(order.get(g.node) || []), g.no]);
  const pausedNode = R.status === "paused" ? ((R.paused && (R.paused.next || [])[0]) || R.active) : null;
  const prevTop = refs.graphBox.scrollTop, prevLeft = refs.graphBox.scrollLeft;
  clear(refs.graphBox);
  const gr = renderGraph(model, { compact: true, onNodeClick: (id) => jumpToItem(ctx, id, label) });
  gr.el.style.minWidth = `${Math.round(gr.layout.width * 0.6)}px`;
  gr.highlight({ visited: R.visited, active: R.active, done: R.status === "done", paused: pausedNode, order });
  refs.graphBox.append(gr.el);
  refs.graphBox.scrollTop = prevTop;
  refs.graphBox.scrollLeft = prevLeft;
  refs.gr = gr;
  // 지금 실행 중인 노드(없으면 마지막으로 지난 노드)가 바뀌면 그 노드가 보이도록 그래프를 스크롤합니다
  const focusId = R.active || (R.status === "done" ? "END" : R.visited[R.visited.length - 1]);
  if (focusId && focusId !== R.focus) {
    R.focus = focusId;
    const fn = gr.layout.nodes.find((n) => n.id === focusId);
    if (fn) {
      requestAnimationFrame(() => {
        const box = refs.graphBox;
        const scale = gr.el.getBoundingClientRect().width / gr.layout.width || 1;
        const top = fn.y * scale - box.clientHeight / 2;
        box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      });
    }
  }
  clear(refs.status);
  refs.status.append(statusBar(ctx, label, steps));

  // 버튼
  clear(refs.actions);
  const busy = R.status === "running";
  append(refs.actions, [
    h("button", { class: "btn primary", disabled: busy || R.status === "paused", onclick: () => start(ctx) },
      busy ? h("span", { class: "spin" }) : icon("play", 14), busy ? "실행 중" : (R.status === "idle" ? "실행" : "다시 실행")),
    busy || R.status === "paused" ? h("button", { class: "btn", onclick: () => stop(ctx) }, icon("stop", 14), "중지") : null,
    h("button", { class: "btn ghost sm", disabled: busy, onclick: () => { R.draft = null; ctx.rerender(); } }, "입력 되돌리기"),
    h("span", { class: "muted" }, `실행하면 ${providerLabel(P.code.provider)} API를 호출합니다 (요금 발생).`)]);

  // 진행 기록 — 번호는 그래프의 번호와 같습니다
  clear(log);
  log.append(h("div", { class: "run-col-title" }, "실행 기록", h("span", { class: "muted" }, "번호 = 그래프의 실행 순서")));
  if (R.status === "idle") {
    log.append(h("p", { class: "muted small" },
      "실행하면 노드가 지나가는 순서대로 여기에 기록됩니다. Agent 노드 안에서는 어떤 Tool을 왜 불렀고 Emulator가 무엇을 돌려줬는지도 보입니다. ",
      "그래프의 노드를 누르면 그 노드의 결과로 이동하고, 기록에 마우스를 올리면 그래프에서 해당 노드가 표시됩니다."));
    return;
  }
  const ul = h("ul", { class: "timeline" });
  R.items.forEach((g, idx) => {
    const waiting = !g.done && R.status === "paused";
    const st = g.done ? "done" : (waiting ? "waiting" : (R.status === "running" ? "running" : "stopped"));
    const li = h("li", { class: st, "data-idx": idx, "data-node": g.node },
      g.no ? h("span", { class: "tl-no" }, g.no) : h("span", { class: "bullet" }),
      h("div", { class: "tl-head" }, h("b", null, label(g.node)), g.node === "__setup__" ? null : h("span", { class: "mono" }, g.node),
        st === "running" ? h("span", { class: "muted small" }, "실행 중") : null,
        waiting ? h("span", { class: "tag dark" }, "사람 확인 대기") : null),
      h("div", { class: "tl-body" },
        g.logs.length ? h("div", { class: "logs" }, g.logs.join("\n")) : null,
        g.inner.map((x) => innerItems(x, emulated)),
        g.answer !== undefined ? h("div", { class: "small" }, "사람의 답: ", h("b", null, typeof g.answer === "string" ? g.answer : JSON.stringify(g.answer))) : null,
        updateView(g.update)));
    if (g.node !== "__setup__") {
      li.addEventListener("mouseenter", () => refs.gr && refs.gr.select(g.node));
      li.addEventListener("mouseleave", () => refs.gr && refs.gr.select(null));
    }
    ul.append(li);
  });
  if (R.pending.length) ul.append(h("li", null, h("span", { class: "bullet" }), h("div", { class: "logs" }, R.pending.join("\n"))));
  if (R.status === "running" && !R.items.some((x) => !x.done)) {
    ul.append(h("li", { class: "running" }, h("span", { class: "bullet" }), h("div", { class: "tl-head" }, h("span", { class: "muted small" }, "다음 노드 실행 중"))));
  }
  log.append(ul);
  if (R.status === "paused" && R.paused) log.append(pauseCard(ctx, label));
  if (R.status === "done") log.append(finalCard(ctx));
  if (R.status === "error") log.append(errorCard(ctx));
  if (R.status === "stopped") log.append(h("p", { class: "muted small" }, "실행을 중지했습니다."));
  if (scrollEnd || nearEnd) log.scrollTop = log.scrollHeight;
}

function inputSummary(R) {
  const main = R.draft.filter((f) => f.main);
  const t = main.map((f) => `${f.kind === "messages" ? "메시지" : f.key}: ${clip(f.text, 24)}`).join(" · ");
  return clip(t, 120);
}

export function runPane(ctx) {
  const P = ctx.project, v = ctx.view;
  const empty = (t, p) => h("div", { class: "empty" }, h("div", { class: "inner" }, h("b", null, t), h("p", null, p)));
  if (!P.code) return empty("아직 코드가 없습니다", "코드를 만들면 여기에서 에이전트를 직접 실행해 볼 수 있습니다.");
  if (!codeReady(P)) return empty("실행할 수 없습니다", "그래프 조립 검사를 통과하지 못했습니다. '코드' 탭에서 문제를 확인하고 코드를 다시 만들어 보세요.");
  if (!v.run) v.run = newRun();
  const R = v.run;
  if (!R.draft) R.draft = makeDraft(P.code.build.sample_input, P.design);
  R.focus = null;

  const pane = h("div", { class: "pane run-pane" });
  const status = h("div");
  const graphBox = h("div", { class: "run-graph" });
  const actions = h("div", { class: "run-actions" });
  const log = h("div", { class: "run-log" });
  const form = h("details", { class: "run-input", open: R.status === "idle" },
    h("summary", null, h("b", null, "입력값"), h("span", { class: "muted" }, inputSummary(R))),
    buildForm(ctx));
  const chatBtn = h("button", { class: "btn ghost sm", onclick: () => ctx.toggleRunChat() },
    v.runChat ? "그래프·결과 넓게 보기" : "설계 대화 펼치기");
  append(pane, [
    h("div", { class: "pane-head" }, h("div", null, h("h2", null, "실행해 보기"),
      h("div", { class: "sub" }, `에이전트 모델 ${P.code.agent_model} · 사내 API Tool 결과는 LLMToolEmulator가 만듭니다`)), chatBtn),
    !isFresh(P) ? h("div", { class: "notice", style: { marginBottom: "12px" } }, icon("alert"), "설계가 바뀌었습니다. 지금 실행하는 것은 이전 설계로 만든 코드입니다.") : null,
    form, actions,
    h("div", { class: "run-split" },
      h("div", { class: "run-graph-col" }, status, graphBox,
        h("div", { class: "run-legend" }, "번호 = 실행 순서 · 검은 노드 = 지나간 노드 · 노드를 누르면 그 결과로 이동")),
      log)]);
  v.runRefs = { pane, graphBox, actions, log, status, form, gr: null };
  queueMicrotask(() => refresh(ctx));
  return pane;
}
