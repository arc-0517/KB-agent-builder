// 실행 탭 — 만든 에이전트를 돌려 보고, 노드가 지나가는 순서와 Agent의 Tool 호출, 사람 확인(interrupt)을 보여 줍니다.
import { h, append, clear, icon, toast } from "./dom.js";
import { api, stream } from "./api.js";
import { renderGraph } from "./graph.js";
import { graphModel, isFresh, codeReady } from "./panels.js";
import { providerLabel } from "./state.js";
import { KIND_PLAIN, fieldInfo, toolInfo, won, parseMaybeJSON, valueEl, kvEl, chatEl } from "./friendly.js";

function newRun() {
  return { status: "idle", items: [], pending: [], paused: null, final: null, error: null, visited: [], active: null, draft: null, started: 0, ended: 0 };
}

const clip = (t, n) => { t = String(t ?? ""); return t.length > n ? t.slice(0, n) + " …" : t; };

// ── 입력 폼 ──────────────────────────────────────────────
function makeDraft(sample, design) {
  const info = fieldInfo(design);
  return Object.entries(sample || {}).map(([key, value]) => {
    const f = info.get(key);
    const isMsgs = Array.isArray(value) && value.length === 1 && value[0] && typeof value[0] === "object" && "content" in value[0];
    const kind = isMsgs ? "messages" : typeof value === "number" ? "number" : typeof value === "boolean" ? "bool" : typeof value === "string" ? "text" : "json";
    const filled = !(value === "" || value === 0 || value === false || value == null || (Array.isArray(value) && !value.length) || (typeof value === "object" && !Array.isArray(value) && !Object.keys(value).length));
    const main = f ? f.role === "input" : (isMsgs || filled);
    let text = "";
    if (kind === "messages") text = String(value[0].content ?? "");
    else if (kind === "number") text = Number(value).toLocaleString("ko-KR");
    else if (kind === "json") text = JSON.stringify(value);
    else if (kind === "text") text = value;
    return { key, kind, main, text, checked: value === true, label: info.label(key), money: info.isMoney(key, value),
      desc: f ? f.desc.replace(/^입력:\s*/, "") : "" };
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
    // 금액은 "1억 2,000만 원"처럼 읽어 줍니다
    let preview = null;
    if (f.kind === "number" && f.money) {
      preview = h("div", { class: "hint money" });
      const upd = () => {
        const n = Number(String(f.text).replace(/[,\s원]/g, ""));
        preview.textContent = Number.isFinite(n) && String(f.text).trim() ? `= ${won(n)}` : "";
      };
      input.addEventListener("input", upd);
      upd();
    }
    const title = f.kind === "messages" ? `${f.label && f.label !== "대화" ? f.label : "사용자 메시지"} (에이전트에게 보내는 말)` : f.label;
    const hint = f.desc && f.desc !== f.label && !f.desc.startsWith(f.label) ? f.desc : "";
    return h("div", { class: "field" },
      h("div", { class: "flabel" }, title, h("span", { class: "mono", title: "코드 속 칸 이름" }, f.key)),
      hint ? h("div", { class: "hint" }, hint) : null, input, preview);
  };
  const main = R.draft.filter((f) => f.main), rest = R.draft.filter((f) => !f.main);
  return h("div", { class: "run-form" },
    h("p", { class: "run-form-note" }, "에이전트에게 처음 넘겨줄 값입니다. 예시 값이 채워져 있으니 그대로 실행해도 되고, 바꿔서 결과가 어떻게 달라지는지 볼 수도 있습니다."),
    main.length ? main.map(mk) : h("p", { class: "muted small" }, "입력 칸이 없습니다."),
    rest.length ? h("details", null, h("summary", null, `처음부터 정해 둘 수 있는 나머지 값 (${rest.length}개, 보통은 그대로 두면 됩니다)`), rest.map(mk)) : null);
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
// 기록은 "쉬운 보기"로: 설계안의 한국어 이름·노드 설명을 쓰고, 코드 이름과 원본 값은 '자세히(개발자용)'에 접어 둡니다.

const OPTION_PLAIN = { yes: "승인", no: "반려", approve: "승인", approved: "승인", reject: "반려", rejected: "반려", true: "예", false: "아니오", ok: "확인" };
const optionText = (o) => {
  const raw = typeof o === "string" ? o : JSON.stringify(o);
  const plain = OPTION_PLAIN[String(raw).trim().toLowerCase()];
  return plain ? `${plain} (${raw})` : raw;
};

function argsEl(tc, design) {
  const t = toolInfo(design, tc.name);
  const names = new Map(t.args.map((a) => [a.name, a.desc || a.name]));
  const entries = Object.entries(tc.args || {});
  if (!entries.length) return null;
  return h("div", { class: "targs" }, entries.map(([k, v]) => h("span", { class: "arg" }, `${names.get(k) || k} `,
    h("b", null, typeof v === "number" ? v.toLocaleString("ko-KR") : typeof v === "string" ? clip(v, 80) : clip(JSON.stringify(v), 80)))));
}

// Agent 노드 안에서 일어난 일: 시스템 조회 요청 → 결과 → 정리
function agentActivity(g, fx) {
  const rows = [];
  for (const x of g.inner) {
    const u = x.update || {};
    const msgs = Array.isArray(u.messages) ? u.messages : [];
    if (x.node === "model") {
      for (const m of msgs) {
        if (m && m.tool_calls && m.tool_calls.length) {
          for (const tc of m.tool_calls) {
            const t = toolInfo(fx.design, tc.name);
            rows.push(h("div", { class: "act ask" },
              h("div", { class: "ah" }, h("span", { class: "ab" }, "요청"), h("b", null, t.label), h("span", { class: "muted" }, "에 조회를 요청했습니다")),
              argsEl(tc, fx.design)));
          }
        } else if (m && m.content) {
          rows.push(h("div", { class: "act say" }, h("div", { class: "ah" }, h("span", { class: "ab dark" }, "정리"), h("b", null, "AI 담당자의 정리")),
            h("div", { class: "txt" }, m.content)));
        }
      }
      if (u.structured_response) {
        rows.push(h("div", { class: "act say" }, h("div", { class: "ah" }, h("span", { class: "ab dark" }, "정리"), h("b", null, "AI 담당자가 정리한 값")),
          kvEl(u.structured_response, fx.info.label, (k, v) => fx.info.isMoney(k, v))));
      }
    } else if (x.node === "tools") {
      for (const m of msgs) {
        if (!m) continue;
        const t = toolInfo(fx.design, m.name);
        const emu = fx.emulated.has(m.name);
        rows.push(h("div", { class: "act res" },
          h("div", { class: "ah" }, h("span", { class: "ab" }, "결과"), h("b", null, t.label),
            emu ? h("span", { class: "tag line", title: "아직 실제 사내 시스템이 없어서, AI(LLMToolEmulator)가 시스템 설명을 보고 그럴듯하게 만든 예시 값입니다" }, "예시 결과 (Emulator)")
              : h("span", { class: "tag dark" }, "실제 시스템 결과")),
          valueEl(parseMaybeJSON(m.content))));
      }
    } else {
      rows.push(h("div", { class: "act" }, h("div", { class: "ah" }, h("b", null, fx.label(x.node))), kvEl(u, fx.info.label)));
    }
  }
  return rows.length ? h("div", { class: "acts" }, h("div", { class: "sec-t" }, "AI 담당자가 한 일"), rows) : null;
}

// 노드가 State에 적은 값 — 한국어 이름과 읽기 쉬운 값으로
function resultsEl(u, fx) {
  if (!u || typeof u !== "object") return null;
  const rows = [];
  for (const [k, v] of Object.entries(u)) {
    if (k === "logs") continue;     // 진행 메모로 따로 보여 줍니다
    if (k === "messages") {
      const ms = (Array.isArray(v) ? v : [v]).filter((m) => m && typeof m === "object" && m.content && !(m.tool_calls && m.tool_calls.length) && m._msg !== "tool");
      if (!ms.length) continue;
      rows.push(h("div", { class: "k" }, "대화에 남긴 말"), h("div", { class: "v" }, chatEl(ms)));
      continue;
    }
    rows.push(h("div", { class: "k" }, fx.info.label(k)), h("div", { class: "v" }, valueEl(v, { money: fx.info.isMoney(k, v), key: k })));
  }
  return rows.length ? h("div", { class: "res" }, h("div", { class: "sec-t" }, "이 단계에서 정한 값"), h("div", { class: "kvt" }, rows)) : null;
}

function notesEl(g) {
  const lines = g.logs.flatMap((l) => String(l).split("\n")).filter((l) => l.trim());
  const fromState = g.update && Array.isArray(g.update.logs) ? g.update.logs.map(String) : [];
  for (const l of fromState) if (!lines.includes(l)) lines.push(l);
  return lines.length ? h("div", { class: "notes" }, h("div", { class: "sec-t" }, "진행 메모"), h("ul", null, lines.map((l) => h("li", null, l)))) : null;
}

function devEl(g) {
  const raw = {};
  if (g.update) raw.update = g.update;
  if (g.inner.length) raw.inner = g.inner;
  return h("details", { class: "dev" }, h("summary", null, "자세히 (개발자용)"),
    h("div", { class: "small muted" }, `노드 이름: ${g.node}`),
    g.logs.length ? h("pre", null, g.logs.join("\n")) : null,
    Object.keys(raw).length ? h("pre", null, clip(JSON.stringify(raw, null, 1), 6000)) : null);
}

function stepBody(g, fx) {
  if (g.node === "__setup__") {
    return [h("div", { class: "tl-role" }, "에이전트 코드를 불러오며 준비한 내용입니다 (API Key 확인, 모델 준비 등)."), notesEl(g)];
  }
  const node = fx.node(g.node);
  return [
    node && node.role ? h("div", { class: "tl-role" }, node.role) : null,
    agentActivity(g, fx),
    g.answer !== undefined ? h("div", { class: "human-ans" }, icon("check", 14), "사람의 결정: ", h("b", null, optionText(g.answer))) : null,
    resultsEl(g.update, fx),
    notesEl(g),
    devEl(g),
  ];
}

function pauseCard(ctx, fx) {
  const ev = ctx.view.run.paused;
  const node = (ev.next || [])[0];
  const value = (ev.interrupts || [])[0];
  let message = "", options = [], extras = [];
  if (ev.static) {
    message = `'${fx.label(node)}' 단계를 실행하기 전에 멈추도록 설정되어 있습니다. 지금까지의 결과를 확인한 뒤 계속 실행하세요.`;
  } else if (value && typeof value === "object" && !Array.isArray(value)) {
    message = value.message || value.question || "";
    options = Array.isArray(value.options) ? value.options : [];
    extras = Object.entries(value).filter(([k]) => !["message", "question", "options"].includes(k));
    if (!message) message = "아래 내용을 확인하고 결정해 주세요.";
  } else if (value != null) {
    message = String(value);
  }
  const custom = h("input", { class: "input sm", placeholder: "선택지에 없는 답은 직접 입력" });
  const sendCustom = () => { const t = custom.value.trim(); if (t) resume(ctx, t); };
  custom.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) sendCustom(); });
  return h("div", { class: "pause-card" },
    h("div", { class: "pt" }, icon("alert"), "사람의 확인이 필요합니다"),
    h("div", { class: "ps" }, `'${fx.label(node)}' 단계에서 에이전트가 멈춰 담당자의 결정을 기다리고 있습니다.`),
    h("p", { class: "pm" }, message),
    extras.length ? h("div", { class: "pextra" }, kvEl(Object.fromEntries(extras), fx.info.label, (k, v) => fx.info.isMoney(k, v))) : null,
    ev.static
      ? h("button", { class: "btn primary", onclick: () => resume(ctx, null) }, icon("play", 14), "계속 실행")
      : [
        options.length ? h("div", { class: "pchoose" }, h("div", { class: "small muted" }, "결정을 골라 주세요"),
          h("div", { class: "chips" }, options.map((o) => h("button", { class: "chip big", onclick: () => resume(ctx, o) }, optionText(o))))) : null,
        h("div", { class: "row" }, custom, h("button", { class: "btn sm", onclick: sendCustom }, "답 보내기")),
      ],
    h("details", { class: "dev" }, h("summary", null, "어떻게 동작하나요? (개발자용)"),
      h("div", { class: "small muted" }, ev.static
        ? "interrupt_before로 멈춘 상태가 Checkpointer에 저장되어 있습니다. '계속 실행'은 invoke(None)으로 이어서 실행합니다."
        : "그래프가 interrupt()로 멈추고 Checkpointer(InMemorySaver)에 상태를 저장한 채 기다립니다. 답을 고르면 Command(resume=답)으로 멈춘 노드부터 이어서 실행합니다.")));
}

function finalCard(ctx, fx) {
  const R = ctx.view.run;
  const st = R.final || {};
  const d = ctx.project.design;
  let keys = ((d && d.state) || []).filter((f) => f.role === "output").map((f) => f.name).filter((k) => k in st);
  if (!keys.length) keys = ["answer", "result", "final_answer", "response", "final_report"].filter((k) => k in st);
  const secs = R.ended && R.started ? ((R.ended - R.started) / 1000).toFixed(1) : null;
  // 지나온 단계 요약 (사람의 결정 포함)
  const path = R.items.filter((g) => g.no).map((g) => h("span", { class: "pstep" }, h("i", null, g.no), fx.label(g.node),
    g.answer !== undefined ? h("em", null, ` · ${optionText(g.answer)}`) : null));
  const others = Object.fromEntries(Object.entries(st).filter(([k]) => !keys.includes(k) && k !== "messages" && k !== "logs"));
  return h("div", { class: "final" },
    h("div", { class: "ft" }, icon("check", 15), "최종 결과", secs ? h("span", { class: "muted", style: { fontWeight: 400 } }, ` · ${secs}초 걸림`) : null),
    path.length ? h("div", { class: "fpath" }, h("span", { class: "small muted" }, "지나온 단계"),
      h("div", { class: "psteps" }, path.flatMap((p, i) => (i ? [h("span", { class: "parr" }, "→"), p] : [p])))) : null,
    keys.map((k) => {
      const v = st[k];
      const long = typeof v === "string" && v.length > 40;
      return h("div", { class: "out" + (long ? " letter" : "") }, h("div", { class: "k" }, fx.info.label(k)),
        h("div", { class: "v" }, long ? v : valueEl(v, { money: fx.info.isMoney(k, v), key: k })));
    }),
    Object.keys(others).length ? h("details", null, h("summary", null, "중간에 정한 다른 값도 보기"),
      h("div", { class: "kvt" }, Object.entries(others).map(([k, v]) => [h("div", { class: "k" }, fx.info.label(k)), h("div", { class: "v" }, valueEl(v, { money: fx.info.isMoney(k, v), key: k }))]))) : null,
    h("details", { class: "dev" }, h("summary", null, "전체 State 보기 (개발자용)"), h("pre", null, JSON.stringify(st, null, 1))));
}

function errorCard(ctx) {
  const e = ctx.view.run.error || {};
  return h("div", { class: "err" }, icon("alert"),
    h("div", { style: { flex: 1, minWidth: 0 } },
      h("div", null, h("b", null, "실행 중 오류가 났습니다 "), e.error || ""),
      h("div", { class: "small muted", style: { marginTop: "4px" } }, "설계 대화에 이 오류를 붙여 넣고 고쳐 달라고 하거나, '코드 다시 만들기'를 눌러 보세요."),
      e.line ? h("button", { class: "btn link", onclick: () => ctx.jumpToCode([e.line, e.line]) }, `코드 ${e.line}행 보기`) : null,
      e.traceback ? h("details", null, h("summary", null, "자세한 오류 내용 (개발자용)"), h("pre", null, e.traceback)) : null));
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
  const design = P.design || {};
  const fx = {
    design, emulated, label,
    info: fieldInfo(design),
    node: (id) => (design.nodes || []).find((n) => n.id === id) || model.nodes.find((n) => n.id === id),
  };
  clear(log);
  log.append(h("div", { class: "run-col-title" }, "단계별 결과", h("span", { class: "muted" }, "번호 = 그래프의 실행 순서")));
  if (R.status === "idle") {
    log.append(h("div", { class: "run-howto" },
      h("b", null, "이렇게 보시면 됩니다"),
      h("ol", null,
        h("li", null, "위의 입력값을 확인하고 ", h("b", null, "실행"), "을 누릅니다."),
        h("li", null, "에이전트가 그래프를 따라 한 단계씩 일을 처리합니다. 왼쪽 그래프에서 지금 어느 단계인지 보입니다."),
        h("li", null, "여기에 단계마다 ", h("b", null, "무슨 일을 했고 어떤 값을 정했는지"), "가 카드로 쌓입니다. 시스템 조회는 '요청 → 결과'로 보여 줍니다."),
        h("li", null, "사람의 확인이 필요한 단계에서는 멈추고 결정을 묻습니다. 마지막에 ", h("b", null, "최종 결과"), "가 나옵니다.")),
      h("div", { class: "small muted" }, "그래프의 단계를 누르면 그 단계의 결과로 이동합니다. 코드 이름과 원본 값은 카드의 '자세히 (개발자용)'에 있습니다.")));
    return;
  }
  const ul = h("ul", { class: "timeline steps" });
  R.items.forEach((g, idx) => {
    const waiting = !g.done && R.status === "paused";
    const st = g.done ? "done" : (waiting ? "waiting" : (R.status === "running" ? "running" : "stopped"));
    const kind = (fx.node(g.node) || {}).kind;
    const li = h("li", { class: st, "data-idx": idx, "data-node": g.node },
      g.no ? h("span", { class: "tl-no" }, g.no) : h("span", { class: "bullet" }),
      h("div", { class: "tl-head" }, h("b", null, label(g.node)),
        kind && KIND_PLAIN[kind] ? h("span", { class: "kchip" }, KIND_PLAIN[kind]) : null,
        st === "running" ? h("span", { class: "muted small" }, "처리 중…") : null,
        waiting ? h("span", { class: "tag dark" }, "사람 확인 대기") : null),
      h("div", { class: "tl-body" }, stepBody(g, fx)));
    if (g.node !== "__setup__") {
      li.addEventListener("mouseenter", () => refs.gr && refs.gr.select(g.node));
      li.addEventListener("mouseleave", () => refs.gr && refs.gr.select(null));
    }
    ul.append(li);
  });
  if (R.pending.length) ul.append(h("li", null, h("span", { class: "bullet" }), h("div", { class: "logs" }, R.pending.join("\n"))));
  if (R.status === "running" && !R.items.some((x) => !x.done)) {
    ul.append(h("li", { class: "running" }, h("span", { class: "bullet" }), h("div", { class: "tl-head" }, h("span", { class: "muted small" }, "다음 단계를 처리하는 중…"))));
  }
  log.append(ul);
  if (R.status === "paused" && R.paused) log.append(pauseCard(ctx, fx));
  if (R.status === "done") log.append(finalCard(ctx, fx));
  if (R.status === "error") log.append(errorCard(ctx));
  if (R.status === "stopped") log.append(h("p", { class: "muted small" }, "실행을 중지했습니다."));
  if (scrollEnd || nearEnd) log.scrollTop = log.scrollHeight;
}

function inputSummary(R) {
  const main = R.draft.filter((f) => f.main);
  const t = main.map((f) => `${f.kind === "messages" ? "메시지" : f.label}: ${clip(f.money ? won(Number(String(f.text).replace(/[,\s원]/g, ""))) : f.text, 24)}`).join(" · ");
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
