// 오른쪽 패널 — 흐름, State, Tool, 코드, API 교체 (실행은 run.js).
import { h, icon, toast } from "./dom.js";
import { renderGraph, legend, KINDS, KIND_HELP, EDGE_HELP } from "./graph.js";
import { highlightLines } from "./highlight.js";
import { app } from "./state.js";
import { runPane } from "./run.js";
import { KIND_PLAIN, fieldInfo, toolInfo } from "./friendly.js";

export const TABS = [["flow", "흐름"], ["state", "State (저장 칸)"], ["tools", "Tool (시스템 연결)"], ["code", "코드"], ["api", "API 교체"], ["run", "실행"]];
export const TAB_HELP = {
  flow: "에이전트가 일하는 순서를 그림으로 봅니다",
  state: "에이전트가 일하면서 값을 적어 두는 공용 메모장",
  tools: "에이전트가 조회하는 사내 시스템 목록",
  code: "설계로 만든 LangGraph 코드",
  api: "예시 결과 대신 실제 사내 시스템을 연결하는 방법",
  run: "만든 에이전트를 직접 실행해 보고 단계별 결과를 확인",
};

export function isFresh(P) {
  return !!(P.code && P.code.design_version === P.design_version);
}

export function codeReady(P) {
  return !!(P.code && P.code.build && P.code.build.ok);
}

// 그래프 모델 — 코드가 설계와 맞으면 실제로 컴파일한 그래프를, 아니면 설계안을 씁니다.
export function graphModel(P) {
  const d = P.design || { nodes: [], edges: [] };
  const dn = new Map(d.nodes.map((n) => [n.id, n]));
  if (isFresh(P) && codeReady(P)) {
    const b = P.code.build;
    const map = (id) => (id === "__start__" ? "START" : id === "__end__" ? "END" : id);
    const nodes = b.nodes.filter((n) => n.type !== "terminal").map((n) => {
      const x = dn.get(n.id) || {};
      return {
        id: n.id, label: x.label || n.id,
        kind: x.kind || (n.agents && n.agents.length ? "agent" : "function"),
        role: x.role || "", decision: x.decision || "",
        reads: x.reads || [], writes: x.writes || [],
        tools: n.tools && n.tools.length ? n.tools : (x.tools || []),
        concepts: x.concepts || [], lines: n.lines, fn: n.fn,
        interrupt: n.interrupt, agents: n.agents || [], inDesign: dn.has(n.id),
      };
    });
    const de = new Map(d.edges.map((e) => [`${e.from}>${e.to}`, e]));
    const edges = b.edges.map((e) => {
      const from = map(e.source), to = map(e.target);
      const x = de.get(`${from}>${to}`);
      let type = x ? x.type : (e.conditional ? "conditional" : "normal");
      if (x && e.conditional && type === "normal") type = "conditional";
      return { from, to, type, label: x ? (x.label || e.label || "") : (e.label || ""), condition: x ? x.condition : "" };
    });
    return { nodes, edges, source: "code" };
  }
  return { nodes: d.nodes.map((n) => ({ ...n })), edges: d.edges.map((e) => ({ ...e })), source: "design" };
}

function empty(title, text, action) {
  return h("div", { class: "empty" }, h("div", { class: "inner" }, h("b", null, title), h("p", null, text), action || null));
}

export function renderPanel(ctx) {
  switch (ctx.view.tab) {
    case "state": return statePane(ctx);
    case "tools": return toolsPane(ctx);
    case "code": return codePane(ctx);
    case "api": return apiPane(ctx);
    case "run": return runPane(ctx);
    default: return flowPane(ctx);
  }
}

// ── 흐름 ─────────────────────────────────────────────────
function flowPane(ctx) {
  const P = ctx.project, d = P.design;
  if (!d) {
    return empty("설계안이 아직 없습니다",
      ctx.view.streaming ? "AI가 첫 설계안을 만들고 있습니다. 잠시 뒤 여기에 그래프가 그려집니다." : "왼쪽에서 AI와 이야기하면 설계안이 여기에 그래프로 그려집니다.");
  }
  const model = graphModel(P);
  const selected = ctx.view.selected && model.nodes.some((n) => n.id === ctx.view.selected) ? ctx.view.selected : null;
  const gr = renderGraph(model, { onNodeClick: (id) => ctx.selectNode(id), selected });

  const pane = h("div", { class: "pane" });
  pane.append(h("div", { class: "pane-head" }, h("div", null,
    h("h2", null, d.name),
    h("div", { class: "sub" }, model.source === "code"
      ? "생성된 코드에서 실제로 조립(compile)한 그래프입니다. 노드를 누르면 설명이 나옵니다."
      : `설계안 v${P.design_version} · 노드를 누르면 설명이 나옵니다.`))));
  if (d.summary) pane.append(h("p", { class: "desc" }, d.summary));
  if (P.code && !isFresh(P)) {
    pane.append(h("div", { class: "notice", style: { marginBottom: "12px" } }, icon("alert"),
      h("div", null, "설계가 바뀌어 지금 그래프는 만든 코드와 다릅니다. ",
        h("button", { class: "btn link", onclick: () => ctx.generate() }, "바뀐 설계로 코드 다시 만들기"))));
  }
  pane.append(h("div", { class: "graph-wrap" }, gr.el), h("div", { class: "legend", html: legend() }));
  if (!selected) pane.append(h("p", { class: "muted small", style: { margin: "8px 0 0" } }, "노드를 누르면 왼쪽에 그 노드의 역할, 판단 내용, 다음 단계로 가는 조건이 나옵니다."));

  const deciders = model.nodes.filter((n) => n.decision);
  if (deciders.length) {
    pane.append(h("h3", null, "AI와 사람이 판단하는 곳"),
      h("div", { class: "decisions" }, deciders.map((n) => h("button", { class: "decision", onclick: () => ctx.selectNode(n.id) },
        h("div", { class: "dn" }, n.label, h("span", { class: "dk" }, `${(KINDS[n.kind] || {}).label || n.kind} · ${n.id}`)),
        h("div", { class: "dt" }, n.decision)))));
  }
  if (d.flow && d.flow.length) {
    pane.append(h("h3", null, "처리 흐름"), h("ul", { class: "flow-list" }, d.flow.map((f) => h("li", null, f))));
  }
  const extras = [];
  if (d.memory && d.memory.checkpointer) extras.push(["Checkpointer", `InMemorySaver — ${d.memory.note || "멈춘 상태나 대화를 저장합니다"}`]);
  if (d.memory && d.memory.store) extras.push(["Store", "InMemoryStore — 세션을 넘어 고객 정보를 기억합니다"]);
  for (const x of d.human_in_loop || []) {
    extras.push(["사람 확인", `${x.node} — ${x.when || ""} (${x.type === "static" ? "interrupt_before" : "동적 interrupt"})`]);
  }
  for (const g of d.guardrails || []) extras.push(["가드레일", `${g.type}${g.target ? ` → ${g.target}` : ""}${g.note ? ` — ${g.note}` : ""}`]);
  if (extras.length) {
    pane.append(h("h3", null, "그 밖의 설정"), h("dl", { class: "kv" }, extras.map(([k, v]) => [h("dt", null, k), h("dd", null, v)])));
  }
  if (d.open_questions && d.open_questions.length) {
    pane.append(h("h3", null, "아직 정하지 않은 것"), h("ul", { class: "plain-list" }, d.open_questions.map((q) => h("li", null, q))));
  }
  return pane;
}

// State 칸을 한국어 이름으로 보여 주고, 코드 속 이름은 작게 덧붙입니다.
function fieldTag(fi, name) {
  const label = fi.label(name);
  return h("span", { class: "ftag", title: (fi.get(name) || {}).desc || name }, label, label !== name ? h("span", { class: "mono" }, name) : null);
}

// 노드 설명 — 왼쪽 대화 영역 위에 펼쳐서 그래프를 가리지 않게 합니다.
export function nodeDetail(ctx, model, id) {
  const P = ctx.project;
  const n = model.nodes.find((x) => x.id === id);
  if (!n) return null;
  const kind = KINDS[n.kind] ? n.kind : "function";
  const nameOf = (x) => (x === "START" ? "시작(START)" : x === "END" ? "끝(END)" : (model.nodes.find((y) => y.id === x) || {}).label || x);
  const outs = model.edges.filter((e) => e.from === id);
  const ins = model.edges.filter((e) => e.to === id);
  const emulated = new Set((P.code && P.code.build && P.code.build.emulated_tools) || (P.design.tools || []).map((t) => t.name));
  const concepts = (n.concepts || []).map((c) => {
    const info = app.scope && app.scope.concepts.find((x) => x.id === c);
    if (!info) return c;
    return h("a", { class: "concept-link", href: `#/concepts/${c}`, title: "수업 개념 학습에서 보기" },
      `${c} ${info.week}주차 ${info.notebook.slice(0, 2)} · ${info.title}`, icon("arrowRight", 12));
  });
  const sec = (label, ...content) => h("div", { class: "dsec" }, h("div", { class: "dl" }, label), ...content);
  const fi = fieldInfo(P.design);

  return h("aside", { class: "detail" },
    h("div", { class: "detail-head" },
      h("div", null, h("div", { class: "detail-eyebrow" }, "노드 설명"), h("h3", null, n.label),
        h("div", { class: "kindline" }, KIND_PLAIN[kind] ? `${KIND_PLAIN[kind]} · ${KINDS[kind].label} · ` : `${KINDS[kind].label} · `, h("span", { class: "mono" }, n.id))),
      h("button", { class: "btn sm", onclick: () => ctx.selectNode(null) }, icon("x", 14), "대화로 돌아가기")),
    n.role ? sec("하는 일", h("p", null, n.role)) : null,
    n.decision ? sec(KINDS[kind].decides === "human" ? "사람이 판단하는 것" : "AI가 판단하는 것", h("p", null, n.decision)) : null,
    sec("이런 종류의 노드", h("p", { class: "muted" }, KIND_HELP[kind])),
    (n.reads.length || n.writes.length) ? sec("보고 적는 값 (State)",
      n.reads.length ? h("div", { class: "small fieldrow" }, h("span", { class: "fr-l" }, "보는 값"), n.reads.map((r) => fieldTag(fi, r))) : null,
      n.writes.length ? h("div", { class: "small fieldrow" }, h("span", { class: "fr-l" }, "적는 값"), n.writes.map((r) => fieldTag(fi, r)))
        : null) : null,
    n.tools && n.tools.length ? sec("조회하는 사내 시스템 (Tool)", h("div", { class: "chips" }, n.tools.map((t) =>
      h("button", { class: "chip", title: t, onclick: () => ctx.setTab("tools") }, toolInfo(P.design, t).label, emulated.has(t) ? h("span", { class: "rec" }, "예시 결과") : null)))) : null,
    ins.length ? sec("이전 단계", h("ul", { class: "next-list" }, ins.map((e) => h("li", null, "← ", h("span", { class: "to" }, nameOf(e.from)))))) : null,
    outs.length ? sec("다음 단계", h("ul", { class: "next-list" }, outs.map((e) => h("li", null,
      "→ ", h("span", { class: "to" }, nameOf(e.to)), e.label ? ` · ${e.label}` : "",
      h("span", { class: "cond" }, e.condition || EDGE_HELP[e.type || "normal"]))))) : null,
    concepts.length ? sec("수업 개념", h("ul", { class: "next-list" }, concepts.map((c) => h("li", null, c)))) : null,
    n.lines && isFresh(P) ? h("div", { class: "dsec" }, h("button", { class: "btn sm", onclick: () => ctx.jumpToCode(n.lines) },
      icon("code", 14), `코드 보기 (${n.lines[0]}–${n.lines[1]}행)`)) : null,
  );
}

// ── State ────────────────────────────────────────────────
const REDUCER_LABEL = { "operator.add": "덧붙이기", add_messages: "메시지 누적" };
const ROLE_LABEL = { input: "입력", internal: "중간값", output: "결과" };

function statePane(ctx) {
  const d = ctx.project.design;
  if (!d) return empty("State가 아직 없습니다", "설계안이 나오면 노드들이 함께 쓰는 State 칸이 여기에 정리됩니다.");
  const fi = fieldInfo(d);
  const who = (name, key) => d.nodes.filter((n) => (n[key] || []).includes(name)).map((n) => n.label || n.id);
  return h("div", { class: "pane" },
    h("div", { class: "pane-head" }, h("div", null, h("h2", null, "State (저장 칸)"), h("div", { class: "sub mono" }, d.state_class))),
    h("p", { class: "desc" }, "State는 에이전트가 일하면서 값을 적어 두는 공용 메모장입니다. 각 단계는 이 메모장에서 필요한 값을 보고, 자기가 알아낸 값을 적어 다음 단계에 넘깁니다. '덧붙이기' 칸은 덮어쓰지 않고 계속 쌓입니다."),
    h("table", { class: "table" },
      h("thead", null, h("tr", null, ["칸 이름", "값의 종류", "구분", "적는 단계", "보는 단계", "설명"].map((t) => h("th", null, t)))),
      h("tbody", null, d.state.map((f) => h("tr", null,
        h("td", null, h("div", { class: "st-label" }, fi.label(f.name)), h("span", { class: "mono-tag" }, f.name),
          f.reducer ? h("div", { class: "muted small", style: { marginTop: "4px" } }, `${REDUCER_LABEL[f.reducer] || f.reducer} (Reducer)`) : null),
        h("td", { class: "small" }, typePlain(f.type), h("div", { class: "mono muted" }, f.type)),
        h("td", null, h("span", { class: `role ${f.role}` }, ROLE_LABEL[f.role] || f.role)),
        h("td", { class: "who" }, who(f.name, "writes").join(", ") || (f.role === "input" ? "처음 입력" : "-")),
        h("td", { class: "who" }, who(f.name, "reads").join(", ") || "-"),
        h("td", null, f.desc))))));
}

// 파이썬 타입을 쉬운 말로 바꿉니다.
function typePlain(t) {
  const s = String(t || "");
  if (/messages|AnyMessage|BaseMessage/i.test(s)) return "대화 기록";
  if (/^list|^List/.test(s)) return "목록";
  if (/^dict|^Dict/.test(s)) return "묶음 정보";
  if (/^bool/.test(s)) return "예/아니오";
  if (/^int|^float/.test(s)) return "숫자";
  if (/^str/.test(s)) return "글자";
  if (/Literal/.test(s)) return "정해진 값 중 하나";
  return "값";
}

// ── Tool ─────────────────────────────────────────────────
function toolsPane(ctx) {
  const P = ctx.project, d = P.design;
  if (!d) return empty("Tool이 아직 없습니다", "설계안이 나오면 Agent가 쓰는 사내 API Tool이 여기에 정리됩니다.");
  if (!d.tools.length) return empty("Tool이 없습니다", "이 에이전트는 사내 시스템을 조회하지 않습니다. 조회가 필요하면 대화에서 요청해 보세요.");
  const emulated = new Set((P.code && P.code.build && P.code.build.emulated_tools) || d.tools.map((t) => t.name));
  return h("div", { class: "pane" },
    h("div", { class: "pane-head" }, h("div", null, h("h2", null, "Tool (시스템 연결)"), h("div", { class: "sub" }, `${d.tools.length}개 · 에이전트가 필요할 때 골라서 조회합니다`))),
    h("p", { class: "desc" }, "Tool은 에이전트가 사내 시스템(고객 정보, 신용 조회 등)에 물어보는 창구입니다. 수업에서는 실제 시스템에 연결하지 않으므로, AI가 Tool 설명을 보고 그럴듯한 '예시 결과'를 대신 만들어 줍니다(LLMToolEmulator). 실제 시스템으로 바꾸는 방법은 'API 교체' 탭에 있습니다."),
    h("div", { class: "cards" }, d.tools.map((t) => h("div", { class: "card" },
      h("div", { class: "card-head" },
        h("div", null, h("div", { class: "t" }, t.label), h("div", { class: "n" }, t.name)),
        emulated.has(t.name) ? h("span", { class: "tag line" }, "예시 결과 · Emulator") : h("span", { class: "tag dark" }, "실제 함수")),
      t.description ? h("p", { style: { margin: "10px 0 0" } }, t.description) : null,
      h("dl", { class: "kv" },
        h("dt", null, "물어볼 때 주는 값"), h("dd", null, t.args.length ? h("ul", { class: "args" }, t.args.map((a) =>
          h("li", null, a.desc ? `${a.desc} ` : "", h("span", { class: "mono-tag" }, `${a.name}: ${a.type}`)))) : "없음"),
        h("dt", null, "돌려받는 값"), h("dd", null, t.returns || "-"),
        h("dt", null, "연결할 실제 시스템"), h("dd", null, t.real_api || "-"),
        h("dt", null, "쓰는 단계"), h("dd", null, (t.used_by || []).length
          ? h("div", { class: "chips" }, t.used_by.map((u) => h("button", { class: "chip", title: u, onclick: () => { ctx.selectNode(u, true); } },
            (d.nodes.find((n) => n.id === u) || {}).label || u)))
          : "-"))))));
}

// ── 코드 ─────────────────────────────────────────────────
export function codeView(code, { focus = null, startLine = 1, inline = false } = {}) {
  const lines = highlightLines(code);
  const raw = code.split("\n");
  const el = h("div", { class: "code" + (inline ? " inline" : "") });
  el.innerHTML = lines.map((html, i) => {
    const r = raw[i] || "";
    const n = i + startLine;
    const cls = ["cl"];
    if (r.startsWith("# %%")) cls.push("cell");
    if (/^\s+#\s*\[API 교체 지점\]/.test(r)) cls.push("api");
    if (r.startsWith("EMULATED_TOOLS")) cls.push("emu");
    if (focus && n >= focus[0] && n <= focus[1]) cls.push("focus");
    return `<div class="${cls.join(" ")}" data-n="${n}"><span class="ln">${n}</span><span class="lc">${html || " "}</span></div>`;
  }).join("");
  return el;
}

const STEP_ICON = {
  active: () => h("span", { class: "spin" }),
  done: () => icon("check", 14),
  error: () => icon("alert", 14),
};

function genCard(v) {
  return h("div", { class: "gen" },
    h("h3", null, v.generating ? "코드를 만드는 중입니다" : (v.genError ? "코드를 만들지 못했습니다" : "코드 만들기 기록")),
    h("p", null, v.generating
      ? "AI가 설계대로 코드를 쓰면, 앱이 문법·수업 범위·그래프 조립을 검사하고 문제가 있으면 AI에게 고치게 합니다. 1~3분쯤 걸립니다."
      : (v.genError || "")),
    h("ul", { class: "gen-steps" }, v.genSteps.map((s) => h("li", { class: s.state },
      h("span", { class: "st-icon" }, (STEP_ICON[s.state] || STEP_ICON.done)()),
      h("span", { class: "lbl" }, s.label),
      s.detail ? h("span", { class: "detail-t" }, s.detail) : null))));
}

function codePane(ctx) {
  const P = ctx.project, v = ctx.view;
  const pane = h("div", { class: "pane" });
  if (v.generating || v.genError) pane.append(genCard(v));
  if (!P.code) {
    if (!v.generating) {
      pane.append(empty("아직 코드가 없습니다", "설계가 정리되면 '이 설계로 코드 만들기'를 누르세요. 설계안을 그대로 LangGraph 코드로 옮깁니다.",
        h("button", { class: "btn primary", disabled: !P.design, onclick: () => ctx.generate() }, icon("code", 14), "이 설계로 코드 만들기")));
    }
    return pane;
  }
  const c = P.code;
  if (!isFresh(P)) {
    pane.append(h("div", { class: "notice strong", style: { marginBottom: "12px" } }, icon("alert"),
      h("div", null, h("b", null, "설계가 바뀌었습니다. "), `이 코드는 설계 v${c.design_version} 기준이고 지금 설계는 v${P.design_version}입니다. `,
        h("button", { class: "btn link", onclick: () => ctx.generate() }, "바뀐 설계로 다시 만들기"))));
  }
  if (c.issues && c.issues.length) {
    pane.append(h("div", { class: "notice", style: { marginBottom: "12px" } }, icon("alert"),
      h("div", null, h("b", null, `자동 검사에서 확인할 문제 ${c.issues.length}건이 남았습니다. `),
        "실행이 안 되면 대화에서 문제를 알려 주거나 다시 만들어 보세요.",
        h("ul", { class: "issues" }, c.issues.map((i) => h("li", null, i))))));
  } else if (codeReady(P)) {
    pane.append(h("div", { class: "notice", style: { marginBottom: "12px" } }, icon("check"),
      h("div", null, "문법, 수업 범위(import), 그래프 조립 검사를 통과했습니다. 강조된 줄이 사내 API로 바꿀 곳입니다.")));
  }
  const name = (P.design && P.design.name) || P.name;
  const copyBtn = h("button", { class: "btn sm" }, icon("copy", 14), "복사");
  copyBtn.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(c.py); toast("코드를 복사했습니다"); }
    catch { toast("복사하지 못했습니다. 코드를 직접 선택해 복사해 주세요."); }
  });
  pane.append(h("div", { class: "code-bar" },
    h("div", null, h("span", { class: "fn" }, `${name}.py`),
      h("span", { class: "meta" }, `${c.py.split("\n").length}줄 · 대화 모델 ${c.chat_model} · 에이전트 모델 ${c.agent_model}`)),
    h("div", { class: "code-tools" }, copyBtn,
      h("a", { class: "btn sm", href: `/api/projects/${P.id}/download?format=py`, download: "" }, icon("download", 14), ".py"),
      h("a", { class: "btn sm", href: `/api/projects/${P.id}/download?format=ipynb`, download: "" }, icon("download", 14), ".ipynb (Colab)"))));
  pane.append(codeView(c.py, { focus: v.codeFocus }));
  return pane;
}

// ── API 교체 ─────────────────────────────────────────────
function afterTemplate(p) {
  const args = (p.args || []).map((a) => `${a.name}: ${a.type || "str"}`).join(", ");
  const dict = (p.args || []).map((a) => `"${a.name}": ${a.name}`).join(", ");
  const api = p.real_api || "사내 API";
  return [
    "import json   # 파일 위쪽에 한 번만",
    "",
    "@tool",
    `def ${p.name}(${args}) -> str:`,
    `    """${p.description || p.label}`,
    `    반환 형식: ${p.returns || "(실제 API 응답 형식)"}"""`,
    `    # ${api} 호출 — 사내 API 클라이언트와 인증 방식은 IT 부서 가이드를 따릅니다`,
    `    response = internal_api.call("${api}", {${dict}})`,
    "    return json.dumps(response, ensure_ascii=False)",
  ].join("\n");
}

function apiPane(ctx) {
  const P = ctx.project, d = P.design;
  if (!d) return empty("아직 설계안이 없습니다", "설계안에 사내 API Tool이 생기면 실제 API로 바꾸는 방법을 여기에 정리합니다.");
  const fresh = isFresh(P) && P.code;
  const points = fresh ? (P.code.api_points || []) : (d.tools || []).map((t) => ({ ...t, lines: null, api_line: null, emulated_line: null }));
  if (!points.length) return empty("바꿀 API가 없습니다", "이 에이전트에는 사내 API Tool이 없습니다.");
  const emuLine = points[0].emulated_line;
  const codeLines = fresh ? P.code.py.split("\n") : [];

  return h("div", { class: "pane" },
    h("div", { class: "pane-head" }, h("div", null, h("h2", null, "API 교체 가이드"), h("div", { class: "sub" }, "목업 Tool을 실제 사내 API로 바꾸는 방법"))),
    h("p", { class: "desc" }, `지금 Tool ${points.length}개는 LLMToolEmulator가 Tool 설명을 보고 결과를 지어냅니다. 실제 시스템과 연결할 때는 Tool마다 아래처럼 바꿉니다.`),
    h("ol", { class: "api-steps" },
      h("li", null, "함수 본문의 ", h("code", null, "# [API 교체 지점]"), " 아래를 실제 API 호출 코드로 바꾸고, 응답을 문자열(JSON 등)로 반환합니다."),
      h("li", null, h("code", null, "EMULATED_TOOLS"), " 목록", emuLine ? ` (${emuLine}행)` : "", "에서 그 Tool 이름을 지웁니다. 목록에서 빠진 Tool은 Emulator가 가로채지 않고 실제 함수가 실행됩니다."),
      h("li", null, "모든 Tool을 바꿨다면 ", h("code", null, "LLMToolEmulator(...)"), " 미들웨어도 지워도 됩니다. docstring의 인자·반환 형식은 실제 API 명세에 맞게 고칩니다.")),
    !fresh ? h("div", { class: "notice", style: { marginBottom: "14px" } }, icon("alert"), P.code ? "설계가 바뀌었습니다. 코드를 다시 만들면 바꿀 줄 번호가 정확히 표시됩니다." : "코드를 만들면 바꿀 줄 번호와 지금 코드가 함께 표시됩니다.") : null,
    h("div", { class: "cards" }, points.map((p) => {
      const snippet = fresh && p.lines ? codeLines.slice(p.lines[0] - 1, p.lines[1]).join("\n").replace(/\s+$/, "") : "";
      return h("div", { class: "card api-card" },
        h("div", { class: "card-head" },
          h("div", null, h("div", { class: "t" }, p.label || p.name), h("div", { class: "n" }, p.name)),
          fresh && p.api_line ? h("button", { class: "btn sm", onclick: () => ctx.jumpToCode([p.api_line, p.api_line]) }, `바꿀 곳 ${p.api_line}행`, icon("arrowRight", 14)) : null),
        h("dl", { class: "kv" },
          h("dt", null, "연결할 사내 API"), h("dd", null, h("b", null, p.real_api || "-")),
          h("dt", null, "쓰는 노드"), h("dd", null, (p.used_by || []).join(", ") || "-"),
          h("dt", null, "반환 형식"), h("dd", null, p.returns || "-")),
        h("div", { class: "compare" },
          snippet ? h("div", null, h("div", { class: "lab" }, `지금 — 목업 (${p.lines[0]}–${p.lines[1]}행)`), codeView(snippet, { startLine: p.lines[0], inline: true })) : null,
          h("div", null, h("div", { class: "lab" }, "바꾼 뒤 — 예시 (internal_api는 사내 API 클라이언트 자리를 나타내는 예시 이름)"),
            codeView(afterTemplate(p), { inline: true })),
          h("div", { class: "small muted" }, "그리고 ", h("code", null, "EMULATED_TOOLS"), `에서 "${p.name}"를 지웁니다${emuLine ? ` (${emuLine}행)` : ""}.`)));
    })));
}
