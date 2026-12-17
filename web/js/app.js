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
// 비전공자도 쓸 수 있게: 예시 시나리오로 한 번에 채우기 → 업무 순서대로 적기 → 빠진 내용 체크리스트 → (선택) 세부 항목
const SCENARIOS = [
  {
    title: "대출 한도 상담", sub: "조회 → 금액이 크면 심사역 승인 → 안내",
    goal: "1. 고객이 대출 한도를 물어보면\n2. 고객정보와 신용점수를 조회해서 대출 가능 한도를 계산하고\n3. 희망 금액이 1억 원 이상이면 심사역의 승인을 받은 뒤\n4. 고객에게 한도 안내문을 써 준다.\n대출과 관계없는 문의는 고객센터로 안내한다.",
    fields: { name: "대출 한도 상담 에이전트", users: ["영업점 직원"], io: "고객번호, 희망 금액, 고객 문의 → 한도 안내문", systems: "고객정보(CIF), 신용평가(CB), 여신 한도 산출",
      approval: "금액이 클 때", memory: "필요 없음", rules: "금리·한도를 확정적으로 약속하지 않기, 주민번호는 가리기" },
  },
  {
    title: "카드 분실 신고", sub: "본인 확인 → 카드 정지 → 해외 사용이면 상담원 확인",
    goal: "1. 고객이 카드 분실을 신고하면\n2. 고객정보를 조회해 본인 확인을 하고\n3. 카드를 정지한 뒤 재발급 방법을 안내한다.\n4. 최근 해외 사용 내역이 있으면 상담원의 확인을 받는다.",
    fields: { name: "카드 분실 신고 에이전트", users: ["고객"], io: "고객 메시지, 고객번호 → 정지 처리 결과와 재발급 안내", systems: "고객정보, 카드 관리 시스템, 해외 승인 내역 조회",
      approval: "AI가 판단하기 어려울 때", memory: "필요 없음", rules: "카드번호는 끝 4자리만 보여 주기" },
  },
  {
    title: "민원 답변 초안", sub: "유형 분류 → 초안 작성 → 품질 평가 반복",
    goal: "1. 고객 민원이 들어오면 유형(수수료, 서비스, 기타)을 분류하고\n2. 민원 이력을 조회해서\n3. 유형에 맞는 답변 초안을 쓴 뒤\n4. 공감 표현·처리 일정·연락처가 들어갔는지 평가해서 통과할 때까지 다시 쓴다.\n5. 최종 발송 전에 담당자가 확인한다.",
    fields: { name: "민원 답변 초안 에이전트", users: ["본부 담당자"], io: "민원 내용, 고객번호 → 답변 초안", systems: "민원 이력 조회, 답변 규정 검색",
      approval: "최종 발송 전", memory: "필요 없음", rules: "책임을 단정하지 않기, 공감 표현 넣기" },
  },
  {
    title: "예금 상품 추천", sub: "질문으로 정보 모으기 → 상품 조회 → 추천",
    goal: "1. 고객이 예금 상품을 물어보면 나이와 가입 목적을 물어보고\n2. 상품 목록을 조회해서 맞는 상품 2~3개를 고른 뒤\n3. 우대 금리 조건은 매뉴얼에서 찾아 함께 알려 준다.\n대화를 이어가며 고객이 앞에서 한 말을 기억한다.",
    fields: { name: "예금 상품 추천 에이전트", users: ["고객"], io: "고객 질문 → 추천 상품 2~3개와 이유", systems: "예금 상품 목록 조회, 우대금리 매뉴얼 검색",
      approval: "필요 없음", memory: "대화 이어가기", rules: "수익률을 보장한다고 말하지 않기" },
  },
];

// 적은 글에 이런 내용이 있는지 가볍게 확인합니다 (막지는 않습니다)
const CHECKS = [
  { label: "무엇이 들어오는지", ex: "예: 고객이 한도를 물어보면", re: /문의|요청|신청|질문|물어|신고|들어오|받으면|받아|접수/ },
  { label: "어떤 정보를 조회하는지", ex: "예: 신용점수를 조회해서", re: /조회|검색|찾아|확인해|불러|계산/ },
  { label: "경우에 따라 달라지는 것", ex: "예: 1억 원 이상이면 / 유형에 따라", re: /경우|따라|이상|이하|넘으면|아니면|이면|으면|하면/ },
  { label: "사람이 확인하는 순간", ex: "예: 심사역의 승인을 받는다 (없으면 생략)", re: /승인|담당자|심사역|상담원|사람|검토|확인을 받|확인한다/ },
  { label: "최종 결과", ex: "예: 안내문을 써 준다", re: /안내|답변|작성|추천|보고|알려|요약|초안|써 준|정리/ },
];

const INTAKE_FIELDS = [
  { key: "name", label: "에이전트 이름", type: "input", placeholder: "예: 대출 한도 상담 에이전트" },
  { key: "users", label: "누가 쓰나요?", hint: "쓰는 사람에 따라 말투와 확인 단계가 달라집니다. 여러 개 골라도 됩니다.", type: "chips", multi: true,
    options: ["영업점 직원", "고객", "심사역", "본부 담당자"] },
  { key: "io", label: "무엇을 받아서 무엇을 돌려주나요?", hint: "처음에 받는 정보 → 마지막에 돌려줄 결과", term: "State의 입력·결과 칸", type: "input",
    placeholder: "예: 고객번호와 문의 → 한도 안내문" },
  { key: "systems", label: "조회하거나 처리할 사내 시스템", hint: "지금은 실제 시스템 대신 AI가 그럴듯한 예시 결과를 만들어 줍니다. 나중에 실제 시스템으로 바꿀 수 있습니다.", term: "Tool · LLMToolEmulator", type: "input",
    placeholder: "예: 고객정보(CIF), 신용평가(CB), 여신 시스템" },
  { key: "approval", label: "사람이 확인해야 하는 순간", hint: "이 순간에 에이전트가 멈추고 담당자의 결정을 기다립니다.", term: "Human-in-the-Loop · interrupt", type: "chips",
    options: ["필요 없음", "금액이 클 때", "최종 발송 전", "AI가 판단하기 어려울 때"] },
  { key: "memory", label: "기억해야 할 것", hint: "앞에서 한 대화를 이어가거나, 고객별 정보를 다음 상담에도 쓰려면 고릅니다.", term: "Memory", type: "chips",
    options: ["필요 없음", "대화 이어가기", "고객별 정보 기억"] },
  { key: "rules", label: "꼭 지켜야 할 규칙", hint: "하면 안 되는 말, 개인정보 처리 같은 안전 규칙입니다.", term: "가드레일", type: "input",
    placeholder: "예: 주민번호는 가리기, 금리를 확정적으로 약속하지 않기" },
];

function renderHome() {
  const values = {};
  const setters = {};
  const goal = h("textarea", {
    placeholder: "에이전트가 할 일을 업무 순서대로 적어 주세요.\n\n예)\n1. 고객이 대출 한도를 물어보면\n2. 신용점수를 조회해서 한도를 계산하고\n3. 1억 원 이상이면 심사역의 승인을 받은 뒤\n4. 고객에게 안내문을 써 준다.",
    rows: 6,
  });
  autoGrow(goal, 320);
  const more = h("div", { class: "more", hidden: true });
  const toggle = h("button", { class: "toggle-more", type: "button" }, "더 자세히 알려 주기 (선택)", icon("chevronDown", 14));
  const setMore = (open) => { more.hidden = !open; toggle.classList.toggle("open", open); };
  toggle.addEventListener("click", () => setMore(more.hidden));

  for (const f of INTAKE_FIELDS) {
    const field = h("div", { class: "field" },
      h("div", { class: "flabel" }, f.label, f.term ? h("span", { class: "term", title: "수업에서 배운 용어" }, f.term) : null),
      f.hint ? h("div", { class: "hint" }, f.hint) : null);
    if (f.type === "input") {
      const inp = h("input", { class: "input", placeholder: f.placeholder });
      inp.addEventListener("input", () => { values[f.key] = inp.value; });
      setters[f.key] = (v) => { inp.value = v || ""; values[f.key] = inp.value; };
      field.append(inp);
    } else {
      const picked = new Set();
      const extra = h("input", { class: "input sm", placeholder: "직접 입력 (선택)" });
      const sync = () => { values[f.key] = [...picked, extra.value.trim()].filter(Boolean).join(", "); };
      const paint = () => chips.querySelectorAll(".chip").forEach((el) => el.classList.toggle("on", picked.has(el.textContent)));
      const chips = h("div", { class: "chips" }, f.options.map((o) => {
        const c = h("button", { class: "chip", type: "button" }, o);
        c.addEventListener("click", () => {
          if (f.multi) { picked.has(o) ? picked.delete(o) : picked.add(o); }
          else { const had = picked.has(o); picked.clear(); if (!had) picked.add(o); }
          paint();
          sync();
        });
        return c;
      }));
      extra.addEventListener("input", sync);
      setters[f.key] = (v) => {
        picked.clear();
        const list = Array.isArray(v) ? v : (v ? [v] : []);
        const rest = [];
        for (const x of list) (f.options.includes(x) ? picked.add(x) : rest.push(x));
        extra.value = rest.join(", ");
        paint();
        sync();
      };
      field.append(chips, extra);
    }
    more.append(field);
  }

  // 빠진 내용 체크리스트
  const checkList = h("ul", { class: "gcheck" });
  const paintChecks = () => {
    const t = goal.value;
    clear(checkList);
    for (const c of CHECKS) {
      const ok = c.re.test(t);
      checkList.append(h("li", { class: ok ? "ok" : "" }, h("span", { class: "dot" }, ok ? icon("check", 12) : null),
        h("span", null, c.label), ok ? null : h("span", { class: "ex" }, c.ex)));
    }
  };
  goal.addEventListener("input", paintChecks);
  paintChecks();

  const fillScenario = (sc) => {
    goal.value = sc.goal;
    goal.dispatchEvent(new Event("input"));
    for (const [k, v] of Object.entries(sc.fields)) if (setters[k]) setters[k](v);
    setMore(true);
    goal.focus();
    toast(`'${sc.title}' 예시로 채웠습니다. 내용을 바꿔도 됩니다.`);
  };

  const startBtn = h("button", { class: "btn primary", type: "button" }, "설계 시작", icon("arrowRight", 14));
  const start = async () => {
    const text = goal.value.trim();
    if (!text) { goal.focus(); toast("에이전트가 할 일을 먼저 적거나, 위의 예시를 골라 주세요"); return; }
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

  const exampleBtn = h("button", { class: "btn link", type: "button" }, "완성된 예시 프로젝트 열어 보기 (대출 한도 상담)");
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
      exampleBtn.textContent = "완성된 예시 프로젝트 열어 보기 (대출 한도 상담)";
    }
  });

  const step = (n, title, sub) => h("div", { class: "hstep" }, h("span", { class: "n" }, n), h("div", null, h("b", null, title), sub ? h("span", null, sub) : null));
  main.append(h("div", { class: "home" }, h("div", { class: "home-inner" },
    h("h1", null, "어떤 에이전트를 만들까요?"),
    h("p", { class: "lead" }, "업무 순서를 글로 적으면 AI가 흐름도로 설계해 줍니다. 대화로 다듬은 뒤 코드로 만들고 바로 실행해 볼 수 있습니다."),
    h("div", { class: "hflow" },
      step(1, "할 일 적기", "예시를 골라도 됩니다"), h("span", { class: "arr" }, "→"),
      step(2, "AI와 설계 다듬기", "흐름도를 보며 질문에 답하기"), h("span", { class: "arr" }, "→"),
      step(3, "코드 만들고 실행", "결과를 단계별로 확인")),
    !hasKey() ? h("div", { class: "notice home-warn" }, icon("alert"),
      h("div", null, "먼저 AI 제공사(GPT 또는 Claude)와 API Key를 설정해 주세요. ",
        h("button", { class: "btn link", onclick: () => openSettings() }, "설정 열기"))) : null,
    h("div", { class: "hsec" }, h("div", { class: "hsec-t" }, "예시로 시작하기", h("span", null, "누르면 아래 칸이 모두 채워집니다")),
      h("div", { class: "scen" }, SCENARIOS.map((sc) => h("button", { class: "scard", type: "button", onclick: () => fillScenario(sc) },
        h("b", null, sc.title), h("span", null, sc.sub))))),
    h("div", { class: "hsec" }, h("div", { class: "hsec-t" }, "에이전트가 할 일", h("span", null, "업무 순서대로, 평소 말로 적으면 됩니다")),
      h("div", { class: "compose" }, goal,
        h("div", { class: "gcheck-wrap" }, h("div", { class: "gcheck-t" }, "이런 내용이 들어가면 설계가 더 정확해집니다"), checkList),
        more, h("div", { class: "compose-bar" }, toggle, startBtn))),
    h("div", { class: "home-foot" }, "아직 API Key가 없거나 먼저 둘러보고 싶다면 ", exampleBtn),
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
