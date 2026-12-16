// 앱 시작점 — 사이드바, 화면 전환, 홈, 설정, 수업 개념, 사용 가이드.
import { h, append, clear, icon, toast, autoGrow } from "./dom.js";
import { api } from "./api.js";
import { app, hasKey, providerLabel, go } from "./state.js";
import { mountProject } from "./project.js";
import { mountLearn } from "./learn.js";

const sidebar = document.getElementById("sidebar");
const main = document.getElementById("main");
let unmount = null;

// ── 사이드바 ─────────────────────────────────────────────
function logo() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 22 22");
  svg.innerHTML = '<rect x="0.5" y="0.5" width="21" height="21" rx="5" fill="#161616"/>' +
    '<circle cx="11" cy="6" r="2" fill="#fff"/><circle cx="6.5" cy="15.5" r="2" fill="#fff"/><circle cx="15.5" cy="15.5" r="2" fill="#fff"/>' +
    '<path d="M11 8v2.5M11 10.5 7.4 13.8M11 10.5l3.6 3.3" stroke="#fff" stroke-width="1.3" fill="none" stroke-linecap="round"/>';
  return svg;
}

function renderSidebar() {
  clear(sidebar);
  const route = location.hash || "#/";
  const nav = (hash, ic, label) => h("a", { class: "side-item" + (route === hash || (hash !== "#/" && route.startsWith(hash + "/")) ? " on" : ""), href: hash }, icon(ic), label);
  const st = app.settings;
  const ok = hasKey();
  const list = app.projects.length
    ? app.projects.map((p) => h("a", { class: "side-proj" + (route === `#/p/${p.id}` ? " on" : ""), href: `#/p/${p.id}` },
      h("span", { class: "nm" }, p.name), h("span", { class: "st" }, p.example ? `예시 · ${p.stage_label}` : p.stage_label)))
    : h("div", { class: "side-empty" }, "아직 만든 에이전트가 없습니다");

  sidebar.append(
    h("div", { class: "brand" }, logo(), h("span", null, "에이전트 빌더")),
    h("button", { class: "side-new", onclick: () => go("#/") }, icon("plus"), "새 에이전트"),
    h("nav", { class: "side-nav" },
      nav("#/", "home", "홈"),
      nav("#/concepts", "book", "수업 개념"),
      nav("#/guide", "help", "사용 가이드")),
    h("div", { class: "side-sec" }, "내 에이전트"),
    h("div", { class: "side-list" }, list),
    h("div", { class: "side-foot" },
      h("button", { class: "side-settings", onclick: () => openSettings() },
        h("span", { class: "status-dot" + (ok ? " ok" : "") }),
        h("span", { class: "meta" },
          h("b", null, st ? providerLabel() : "설정"),
          h("span", null, ok ? `대화 ${st.chat_model[st.provider]} · 에이전트 ${st.agent_model[st.provider]}` : "API Key를 입력해 주세요")),
        icon("gear"))),
  );
}

async function refreshProjects() {
  try { app.projects = await api("/api/projects"); } catch { /* 목록만 못 불러온 경우 */ }
  renderSidebar();
}

// ── 화면 전환 ────────────────────────────────────────────
let learnView = null;   // 수업 개념 화면 (레슨·탭을 옮길 때는 다시 만들지 않고 갱신)

function route() {
  const hash = location.hash || "#/";
  const lm = hash.match(/^#\/concepts(?:\/([\w-]+))?(?:\/(\w+))?(?:\/([\w.]+))?\/?$/);
  if (lm) {
    const parts = { cid: lm[1] || null, tab: lm[2] || null, sid: lm[3] || null };
    if (learnView) { learnView.update(parts); renderSidebar(); return; }
    if (unmount) { unmount(); unmount = null; }
    clear(main);
    learnView = mountLearn(main, parts);
    unmount = () => { if (learnView) learnView.destroy(); learnView = null; };
    renderSidebar();
    return;
  }
  if (unmount) { unmount(); unmount = null; }
  clear(main);
  const m = hash.match(/^#\/p\/([\w-]+)/);
  if (m) unmount = mountProject(main, m[1]);
  else if (hash === "#/guide") renderGuide();
  else renderHome();
  renderSidebar();
}

// ── 홈 ───────────────────────────────────────────────────
const EXAMPLES = [
  ["대출 한도 상담", "고객이 대출 한도를 물으면 신용점수와 한도를 조회해 안내하고, 1억 원 이상은 심사역 승인을 받는 상담 에이전트"],
  ["민원 답변 초안", "고객 민원을 유형별로 분류하고, 유형에 맞는 답변 초안을 쓴 뒤 품질 기준을 통과할 때까지 다듬는 에이전트"],
  ["해외송금 이상거래 확인", "해외송금 요청이 오면 고객 거래 이력과 이상거래 규칙을 조회하고, 의심 거래는 담당자 확인을 받은 뒤 처리하는 에이전트"],
  ["상품 약관 비교", "고객이 고른 예금·적금 상품 여러 개의 약관 요약을 각각 조회해 비교하고 추천 의견을 쓰는 에이전트"],
  ["카드 혜택 상담", "카드 혜택을 상담하면서 고객이 말한 소비 패턴과 선호를 기억해 다음 상담에도 반영하는 챗봇"],
];

const INTAKE_FIELDS = [
  { key: "name", label: "에이전트 이름", type: "input", placeholder: "예: 대출 한도 상담 에이전트" },
  { key: "users", label: "사용하는 사람", hint: "누가 쓰는지에 따라 말투와 확인 단계가 달라집니다.", type: "chips", multi: true,
    options: ["영업점 직원", "고객", "심사역", "본부 담당자"] },
  { key: "io", label: "입력과 결과", hint: "무엇을 받아서 무엇을 돌려주나요? State의 입력·결과 칸이 됩니다.", type: "input",
    placeholder: "예: 고객번호와 문의 → 한도 안내문" },
  { key: "systems", label: "연결할 사내 시스템", hint: "Tool이 됩니다. 지금은 LLMToolEmulator가 결과를 대신 만들고, 나중에 실제 API로 바꿉니다.", type: "input",
    placeholder: "예: 고객정보(CIF), 신용평가(CB), 여신 시스템" },
  { key: "approval", label: "사람의 확인이 필요한 순간", hint: "Human-in-the-Loop(interrupt)으로 그래프를 멈추는 지점입니다.", type: "chips",
    options: ["필요 없음", "금액이 클 때", "최종 발송 전", "AI가 판단하기 어려울 때"] },
  { key: "memory", label: "기억해야 할 것", hint: "대화를 이어가거나 고객 정보를 기억하려면 Memory를 씁니다.", type: "chips",
    options: ["필요 없음", "대화 이어가기", "고객별 정보 기억"] },
  { key: "rules", label: "지켜야 할 규칙", hint: "금지 표현, 개인정보 처리 같은 가드레일이 됩니다.", type: "input",
    placeholder: "예: 주민번호는 가리기, 금리를 확정적으로 약속하지 않기" },
];

function renderHome() {
  const values = {};
  const goal = h("textarea", { placeholder: "만들고 싶은 에이전트의 업무 흐름을 적어 주세요.\n예: 고객 문의를 분류해서 한도 문의는 신용 정보를 조회해 안내하고, 큰 금액은 심사역 승인을 받는다.", rows: 3 });
  autoGrow(goal, 260);
  const more = h("div", { class: "more", hidden: true });
  const toggle = h("button", { class: "toggle-more", type: "button" }, "세부 항목", icon("chevronDown", 14));
  toggle.addEventListener("click", () => { more.hidden = !more.hidden; toggle.classList.toggle("open", !more.hidden); });

  for (const f of INTAKE_FIELDS) {
    const field = h("div", { class: "field" }, h("div", { class: "flabel" }, f.label), f.hint ? h("div", { class: "hint" }, f.hint) : null);
    if (f.type === "input") {
      const inp = h("input", { class: "input", placeholder: f.placeholder });
      inp.addEventListener("input", () => { values[f.key] = inp.value; });
      field.append(inp);
    } else {
      const picked = new Set();
      const extra = h("input", { class: "input sm", placeholder: "직접 입력 (선택)" });
      const sync = () => { values[f.key] = [...picked, extra.value.trim()].filter(Boolean).join(", "); };
      const chips = h("div", { class: "chips" }, f.options.map((o) => {
        const c = h("button", { class: "chip", type: "button" }, o);
        c.addEventListener("click", () => {
          if (f.multi) { picked.has(o) ? picked.delete(o) : picked.add(o); }
          else { const had = picked.has(o); picked.clear(); if (!had) picked.add(o); }
          chips.querySelectorAll(".chip").forEach((el) => el.classList.toggle("on", picked.has(el.textContent)));
          sync();
        });
        return c;
      }));
      extra.addEventListener("input", sync);
      field.append(chips, extra);
    }
    more.append(field);
  }

  const startBtn = h("button", { class: "btn primary", type: "button" }, "설계 시작", icon("arrowRight", 14));
  const start = async () => {
    const text = goal.value.trim();
    if (!text) { goal.focus(); toast("만들고 싶은 에이전트를 먼저 적어 주세요"); return; }
    if (!hasKey()) { openSettings("설계를 시작하려면 AI 제공사와 API Key가 필요합니다."); return; }
    startBtn.disabled = true;
    try {
      const p = await api("/api/projects", { method: "POST", body: { goal: text, ...values } });
      await refreshProjects();
      go(`#/p/${p.id}`);
    } catch (e) {
      toast(e.message);
      startBtn.disabled = false;
    }
  };
  startBtn.addEventListener("click", start);
  goal.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); start(); }
  });

  const exampleBtn = h("button", { class: "btn link", type: "button" }, "예시 프로젝트 열기 (대출 한도 상담)");
  exampleBtn.addEventListener("click", async () => {
    exampleBtn.disabled = true;
    exampleBtn.textContent = "예시를 불러오는 중…";
    try {
      const p = await api("/api/examples/loan_limit_consult", { method: "POST" });
      await refreshProjects();
      go(`#/p/${p.id}`);
    } catch (e) {
      toast(e.message);
      exampleBtn.disabled = false;
      exampleBtn.textContent = "예시 프로젝트 열기 (대출 한도 상담)";
    }
  });

  main.append(h("div", { class: "home" }, h("div", { class: "home-inner" },
    h("h1", null, "어떤 에이전트를 만들까요?"),
    h("p", { class: "lead" }, "업무 흐름을 적으면 AI가 1~2주차에 배운 개념으로 설계를 제안합니다. 대화로 다듬은 뒤 LangGraph 코드로 만듭니다."),
    !hasKey() ? h("div", { class: "notice home-warn" }, icon("alert"),
      h("div", null, "먼저 AI 제공사(GPT 또는 Claude)와 API Key를 설정해 주세요. ",
        h("button", { class: "btn link", onclick: () => openSettings() }, "설정 열기"))) : null,
    h("div", { class: "compose" }, goal, more, h("div", { class: "compose-bar" }, toggle, startBtn)),
    h("div", { class: "examples" }, EXAMPLES.map(([label, text]) =>
      h("button", { class: "chip", type: "button", onclick: () => { goal.value = text; goal.dispatchEvent(new Event("input")); goal.focus(); } }, label))),
    h("div", { class: "home-foot" }, "API Key 없이 먼저 둘러보려면 ", exampleBtn),
  )));
  setTimeout(() => goal.focus(), 50);
}

// ── 설정 ─────────────────────────────────────────────────
function openSettings(reason) {
  const cur = app.settings;
  if (!cur) return;
  const st = {
    provider: cur.provider,
    models: {},          // 연결 확인으로 불러온 모델 목록
    rec: {},
    chat: { ...cur.chat_model },
    agent: { ...cur.agent_model },
    keys: { openai: "", anthropic: "" },
    msg: {},
  };
  const root = document.getElementById("modal-root");
  const overlay = h("div", { class: "overlay" });
  const close = () => { overlay.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  overlay.addEventListener("mousedown", (e) => { if (e.target === overlay) close(); });

  const body = h("div", { class: "modal-body" });
  const saveBtn = h("button", { class: "btn primary" }, "저장");

  function modelOptions(kind) {
    const p = st.provider;
    const loaded = st.models[p];
    const list = loaded ? loaded.slice() : cur.fallback_models[p][kind].slice();
    const value = st[kind][p];
    if (value && !list.includes(value)) list.unshift(value);
    const rec = st.rec[p] && st.rec[p][kind];
    return list.map((m) => h("option", { value: m, selected: m === value }, m + (m === rec ? "  (추천)" : "")));
  }

  function render() {
    clear(body);
    const p = st.provider;
    const keyInput = h("input", {
      class: "input", type: "password", autocomplete: "off", spellcheck: "false",
      placeholder: cur.has_key[p] ? (cur.key_from_env[p] ? "환경 변수의 키를 쓰는 중" : `저장됨 ${cur.key_masked[p]}`) : (p === "openai" ? "sk-..." : "sk-ant-..."),
      value: st.keys[p],
    });
    keyInput.addEventListener("input", () => { st.keys[p] = keyInput.value.trim(); });
    const testBtn = h("button", { class: "btn", type: "button" }, "연결 확인");
    const msg = st.msg[p];
    const msgEl = msg ? h("div", { class: "test-msg" + (msg.ok ? "" : " bad") }, msg.ok ? icon("check", 14) : icon("alert", 14), msg.text) : null;
    testBtn.addEventListener("click", () => test(p));

    const chatSel = h("select", { class: "select" }, modelOptions("chat"));
    chatSel.addEventListener("change", () => { st.chat[p] = chatSel.value; });
    const agentSel = h("select", { class: "select" }, modelOptions("agent"));
    agentSel.addEventListener("change", () => { st.agent[p] = agentSel.value; });
    if (!st.chat[p]) st.chat[p] = chatSel.value;
    if (!st.agent[p]) st.agent[p] = agentSel.value;

    append(body, [
      reason ? h("div", { class: "notice", style: { marginTop: "8px" } }, icon("alert"), reason) : null,
      h("div", { class: "field" }, h("div", { class: "flabel" }, "AI 제공사"),
        h("div", { class: "hint" }, "앱과 대화하는 AI, 그리고 만든 에이전트가 쓸 AI입니다."),
        h("div", { class: "chips" }, Object.entries(cur.providers).map(([k, v]) =>
          h("button", { class: "chip" + (k === p ? " on" : ""), type: "button", onclick: () => { st.provider = k; render(); } }, v.label)))),
      h("div", { class: "field" }, h("label", null, "API Key"),
        h("div", { class: "key-row" }, keyInput, testBtn), msgEl),
      h("div", { class: "field" }, h("label", null, "대화 모델"),
        h("div", { class: "hint" }, "설계 대화와 코드 작성에 씁니다. 큰 모델일수록 설계와 코드가 꼼꼼합니다."), chatSel),
      h("div", { class: "field" }, h("label", null, "에이전트 코드 모델"),
        h("div", { class: "hint" }, "만든 에이전트가 실행할 때 쓰는 모델입니다 (노드의 LLM, Agent, LLMToolEmulator). 실습에는 작은 모델이면 충분합니다."), agentSel),
      h("div", { class: "privacy" }, "API Key는 이 컴퓨터의 data/settings.json에만 저장되고, 고른 AI 회사로만 전송됩니다."),
    ]);
  }

  async function test(p) {
    st.msg[p] = { ok: true, text: "확인하는 중…" };
    render();
    try {
      const r = await api("/api/settings/test", { method: "POST", body: { provider: p, api_key: st.keys[p] || null } });
      if (r.ok) {
        st.models[p] = r.models;
        st.rec[p] = r.recommended;
        if (!r.models.includes(st.chat[p])) st.chat[p] = r.recommended.chat;
        if (!r.models.includes(st.agent[p])) st.agent[p] = r.recommended.agent;
        st.msg[p] = { ok: true, text: `연결되었습니다. 쓸 수 있는 모델 ${r.models.length}개` };
      } else {
        st.msg[p] = { ok: false, text: r.error };
      }
    } catch (e) {
      st.msg[p] = { ok: false, text: e.message };
    }
    render();
  }

  saveBtn.addEventListener("click", async () => {
    saveBtn.disabled = true;
    const p = st.provider;
    try {
      app.settings = await api("/api/settings", {
        method: "POST",
        body: { provider: p, api_key: st.keys[p] || null, chat_model: st.chat[p], agent_model: st.agent[p] },
      });
      renderSidebar();
      close();
      toast("설정을 저장했습니다");
      if ((location.hash || "#/") === "#/") route();
    } catch (e) {
      toast(e.message);
      saveBtn.disabled = false;
    }
  });

  overlay.append(h("div", { class: "modal", role: "dialog", "aria-modal": "true" },
    h("div", { class: "modal-head" }, h("h2", null, "설정"), h("button", { class: "icon-btn", onclick: close, "aria-label": "닫기" }, icon("x"))),
    body,
    h("div", { class: "modal-foot" }, h("span"), h("div", { style: { display: "flex", gap: "8px" } },
      h("button", { class: "btn", onclick: close }, "취소"), saveBtn))));
  root.append(overlay);
  render();
  if (cur.has_key[st.provider]) test(st.provider);
}

// ── 사용 가이드 ─────────────────────────────────────────
function renderGuide() {
  const step = (t, p) => h("li", null, h("b", null, t), h("p", null, p));
  main.append(h("div", { class: "page" }, h("div", { class: "page-inner" },
    h("h1", null, "사용 가이드"),
    h("p", { class: "lead" }, "요구사항을 적고, AI와 설계를 다듬고, 코드로 만들어 실행해 보는 순서입니다."),
    h("ol", { class: "steps" },
      step("설정", "왼쪽 아래 설정에서 GPT 또는 Claude를 고르고 API Key를 넣은 뒤 '연결 확인'을 누릅니다. 대화 모델은 설계·코드 작성용, 에이전트 코드 모델은 만든 에이전트가 실행할 때 쓰는 모델입니다."),
      step("요구사항 적기", "홈에서 만들고 싶은 에이전트의 업무 흐름을 적습니다. '세부 항목'을 열어 사용자, 사내 시스템, 사람 확인 시점, 기억할 것, 규칙을 적으면 설계가 더 정확해집니다."),
      step("설계 대화", "AI가 노드·엣지·State로 첫 설계안을 제안하고, 오른쪽 '흐름' 탭에 그래프로 그립니다. 질문에는 선택지를 눌러 답하고, 바꾸고 싶은 점은 아래 입력창에 적습니다."),
      step("흐름 이해하기", "노드를 누르면 그 노드가 하는 일, AI가 판단하는 내용, 읽고 쓰는 State 칸, 다음 단계로 가는 조건, 해당 수업 개념이 나옵니다. 검은 점이 있는 노드가 AI가 판단하는 곳입니다."),
      step("코드 만들기", "설계가 정리되면 '이 설계로 코드 만들기'를 누릅니다. AI가 코드를 쓰고, 앱이 문법·수업 범위·그래프 조립을 검사해 문제가 있으면 AI에게 고치게 합니다."),
      step("실행해 보기", "'실행' 탭에서 입력을 바꿔 에이전트를 돌려 봅니다. 노드가 지나가는 순서, Agent의 Tool 호출과 Emulator 응답, 사람 확인(interrupt) 화면을 차례로 볼 수 있습니다. 실행하면 API 요금이 듭니다."),
      step("API 교체 지점 확인", "'API 교체' 탭에 실제 사내 API로 바꿀 함수와 줄 번호가 나옵니다. 함수 본문을 실제 호출로 바꾸고 EMULATED_TOOLS에서 이름을 지우면 됩니다."),
      step("내려받기", "'코드' 탭에서 .py 또는 .ipynb(Colab용 노트북)로 받습니다. 노트북은 수업 노트북과 같은 순서(환경 설정 → Tool → State → 노드 → 그래프 → 실행)로 되어 있습니다.")),
    h("h2", null, "수업 개념 읽기와 AI 튜터"),
    h("ol", { class: "steps" },
      step("개념 고르기", "왼쪽 '수업 개념'에서 1주차(LangChain) 6개, 2주차(LangGraph) 9개 개념 중 하나를 고릅니다."),
      step("읽기", "개념마다 한 페이지에 그림, 개념 설명, 핵심 용어, 단계별 코드 설명, 주의할 점이 차례로 나옵니다. 아래의 '이전·다음 개념'으로 순서대로 읽을 수 있습니다."),
      step("AI 튜터에게 묻기", "오른쪽 AI 튜터는 설정한 GPT(또는 Claude)로 답합니다. 질문하면 1~2주차 수업 노트북에서 근거를 찾아, 어느 주차·노트북·섹션에서 배웠는지와 코드를 함께 알려 줍니다.")),
    h("h2", null, "알아 두기"),
    h("ul", { class: "plain-list" },
      h("li", null, "설계를 바꾸면 이미 만든 코드는 '설계 변경됨'으로 표시됩니다. 다시 만들기를 누르면 바뀐 설계로 새로 씁니다."),
      h("li", null, "만든 에이전트와 대화 기록은 이 컴퓨터의 data 폴더에만 저장됩니다."),
      h("li", null, "AI가 만든 코드는 실습용입니다. 실제 업무에 쓰기 전에는 반드시 담당 부서의 검토를 받으세요.")),
  )));
}

// ── 시작 ─────────────────────────────────────────────────
app.hooks.refreshProjects = refreshProjects;
app.hooks.openSettings = openSettings;
app.hooks.renderSidebar = renderSidebar;

async function boot() {
  try {
    app.settings = await api("/api/settings");
  } catch (e) {
    main.append(h("div", { class: "empty" }, h("div", { class: "inner" }, h("b", null, "앱 서버에 연결하지 못했습니다"), h("p", null, e.message))));
    return;
  }
  await refreshProjects();
  window.addEventListener("hashchange", route);
  route();
  if (!hasKey() && !sessionStorage.getItem("settings-shown")) {
    sessionStorage.setItem("settings-shown", "1");
    openSettings("처음 오셨네요. 앱이 쓸 AI 제공사와 API Key를 먼저 설정해 주세요.");
  }
}

boot();
