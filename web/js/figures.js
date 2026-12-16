// 수업 개념 그림 — 개념마다 손으로 배치한 모노톤 SVG 도식.
// 좌표는 viewBox(가로 760) 기준이고, 노드 x·y는 가운데 점입니다.
//   노드 n(id, x, y, 글자, {sub, k, w, h})   k: node(기본) · dark · data · ghost · term · cap
//   그룹 g(x, y, w, h, 제목)                   점선 테두리 묶음 (x·y는 왼쪽 위)
//   화살표 e(from, to, {l, dash, bend, fs, ts, hz}) from·to는 노드 id 또는 [x, y]
//     l 글자 · dash 점선(조건에 따라 가는 길) · bend 휘어짐 · fs/ts 붙일 변(r·l·t·b) · hz 좌우 변에 붙이기

const NS = "http://www.w3.org/2000/svg";
const W = 760;
let uid = 0;

function s(tag, attrs = {}, kids = []) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  for (const c of [].concat(kids)) if (c) el.append(c);
  return el;
}

function tw(str, size) {
  let w = 0;
  for (const ch of String(str)) {
    if (/[ㄱ-힝]/.test(ch)) w += size * 0.98;
    else if (/[A-Z_@=]/.test(ch)) w += size * 0.64;
    else if (ch === " ") w += size * 0.3;
    else w += size * 0.56;
  }
  return w;
}

const n = (id, x, y, t, o = {}) => ({ id, x, y, t, ...o });
const g = (x, y, w, h, t) => ({ group: true, x, y, w, h, t });
const e = (f, t, o = {}) => ({ f, t, ...(typeof o === "string" ? { l: o } : o) });
const START = (x, y) => n("START", x, y, "START", { k: "term", w: 66, h: 30 });
const END = (x, y) => n("END", x, y, "END", { k: "term", w: 56, h: 30 });

export const FIGURES = {
  "W1-01": {
    h: 240,
    cap: "모델에는 역할이 나뉜 메시지 목록을 넣고, 상황에 맞는 호출 방식(invoke · stream · batch)으로 답을 받습니다.",
    items: [
      g(16, 24, 220, 196, "messages = [ ... ]"),
      n("sys", 126, 72, "SystemMessage", { sub: "역할 · 규칙", k: "data", w: 180 }),
      n("hum", 126, 124, "HumanMessage", { sub: "고객 질문", k: "data", w: 180 }),
      n("ai", 126, 176, "AIMessage", { sub: "이전 답 (대화를 이을 때)", k: "data", w: 180 }),
      n("model", 370, 124, "model", { sub: "init_chat_model(...)", k: "dark", w: 170 }),
      n("r1", 630, 54, "invoke", { sub: "완성된 답 1개", w: 196 }),
      n("r2", 630, 124, "stream", { sub: "글자 조각이 차례로", w: 196 }),
      n("r3", 630, 194, "batch", { sub: "여러 질문 → 여러 답", w: 196 }),
      e([236, 124], "model"), e("model", "r1", { hz: 1 }), e("model", "r2"), e("model", "r3", { hz: 1 }),
    ],
  },
  "W1-02": {
    h: 190,
    cap: "세 부품을 파이프 기호( | )로 이으면 차례로 일합니다. 앞 단계의 결과가 다음 단계의 입력이 됩니다.",
    items: [
      g(148, 30, 466, 132, "chain = prompt | model | StrOutputParser()"),
      n("in", 66, 100, "{product, target}", { sub: "입력 dict", k: "data", w: 116 }),
      n("prompt", 236, 100, "prompt", { sub: "빈칸 채움 → 메시지", w: 150 }),
      n("model", 381, 100, "model", { sub: "→ AIMessage", k: "dark", w: 110 }),
      n("parser", 526, 100, "StrOutputParser", { sub: "글자만 꺼냄 → str", w: 150 }),
      n("out", 690, 100, "안내문", { sub: "문자열", k: "data", w: 100 }),
      e("in", "prompt"), e("prompt", "model"), e("model", "parser"), e("parser", "out"),
    ],
  },
  "W1-03": {
    h: 320,
    cap: "Agent 안에서 model(LLM)이 Tool이 필요하다고 판단하면 tool_calls를 내고, Tool 결과(ToolMessage)를 받아 다시 판단합니다. 더 부를 Tool이 없으면 최종 답을 냅니다.",
    items: [
      g(196, 24, 290, 280, "Agent = create_agent(model, tools)"),
      n("q", 92, 92, "고객 질문", { sub: "HumanMessage", k: "data", w: 130 }),
      n("model", 341, 92, "model", { sub: "LLM이 판단", k: "dark", w: 150 }),
      n("tools", 341, 252, "tools", { sub: "@tool 함수 실행", w: 150 }),
      n("out", 640, 92, "최종 답", { sub: "AIMessage", k: "data", w: 150 }),
      e("q", "model"),
      e("model", "tools", { l: "tool_calls", bend: -50, fs: "b", ts: "t" }),
      e("tools", "model", { l: "ToolMessage", bend: -50, fs: "t", ts: "b" }),
      e("model", "out", "더 필요 없으면"),
    ],
  },
  "W1-04": {
    h: 220,
    cap: "자유 문장을 정해진 칸으로 받습니다. 결과는 객체라서 r.category처럼 바로 꺼내 분기·저장에 씁니다.",
    items: [
      n("in", 112, 110, "\"카드를 잃어버렸어요.\n바로 정지해 주세요!\"", { k: "data", w: 196, h: 60 }),
      n("m", 340, 110, "with_structured_output", { sub: "(InquiryResult)", k: "dark", w: 190 }),
      g(472, 34, 270, 152, "r = InquiryResult"),
      n("f1", 607, 76, "category = \"card\"", { k: "data", w: 240, h: 30 }),
      n("f2", 607, 116, "urgency = \"높음\"", { k: "data", w: 240, h: 30 }),
      n("f3", 607, 156, "summary = \"카드 분실 정지 요청\"", { k: "data", w: 240, h: 30 }),
      e("in", "m"), e("m", [472, 110]),
    ],
  },
  "W1-05": {
    h: 250,
    cap: "Middleware는 Agent 앞뒤의 검문소입니다. 금지 요청은 Agent까지 가지 않고 끝나고, 개인정보는 가려진 채로 전달됩니다. Tool은 LLMToolEmulator가 결과를 대신 만듭니다.",
    items: [
      n("q", 62, 90, "고객 요청", { k: "data", w: 104 }),
      n("b1", 210, 90, "before_agent", { sub: "금지 요청 차단", w: 134 }),
      n("b2", 375, 90, "PIIMiddleware", { sub: "전화번호 가리기", w: 146 }),
      n("agent", 535, 90, "Agent", { sub: "model ⇄ tools", k: "dark", w: 120 }),
      n("out", 692, 90, "답변", { k: "data", w: 96 }),
      n("stop", 210, 200, "거절 답 후 종료", { k: "data", w: 140, h: 36 }),
      n("emu", 535, 200, "LLMToolEmulator", { sub: "Tool 결과를 LLM이 생성", k: "ghost", w: 186 }),
      e("q", "b1"), e("b1", "b2"), e("b2", "agent"), e("agent", "out"),
      e("b1", "stop", { l: "금지어 발견", dash: true }),
      e("agent", "emu", { l: "Tool 호출", dash: true, bend: 30 }),
      e("emu", "agent", { dash: true, bend: 30 }),
    ],
  },
  "W1-06": {
    h: 320,
    cap: "① response_format을 주면 Agent가 Tool로 모은 정보를 정해진 칸으로 정리합니다. ② Store는 대화가 바뀌어도 남는 기억이라, 다음 상담에서도 고객 정보를 꺼내 씁니다.",
    items: [
      n("c1", 16, 20, "① Agent 결과를 칸으로 — response_format", { k: "cap" }),
      n("q", 76, 90, "심사 요청", { k: "data", w: 116 }),
      n("agent", 262, 90, "Agent", { sub: "Tool로 신용점수 · DSR 조회", k: "dark", w: 196 }),
      g(410, 38, 334, 104, "result[\"structured_response\"]"),
      n("f1", 577, 76, "risk_level = \"중위험\"", { k: "data", w: 300, h: 28 }),
      n("f2", 577, 112, "opinion = \"DSR 38%로 한도 조정 권고…\"", { k: "data", w: 300, h: 28 }),
      e("q", "agent"), e("agent", [410, 90]),
      n("c2", 16, 184, "② 세션을 넘는 기억 — Store", { k: "cap" }),
      n("t1", 110, 232, "오늘 상담", { sub: "thread_id = A", w: 160 }),
      n("t2", 110, 290, "다음 주 상담", { sub: "thread_id = B", w: 160 }),
      n("store", 470, 260, "Store", { sub: "(\"C-1024\", \"preferences\") → {…}", k: "data", w: 290 }),
      e("t1", "store", { l: "put (저장)" }), e("store", "t2", { l: "get (꺼내기)" }),
    ],
  },
  "W2-01": {
    h: 290,
    cap: "START에서 시작해 check_request가 요청을 확인하고, 조건부 엣지(점선)가 금액에 따라 두 노드 중 하나로 보냅니다. 모든 노드는 아래 State를 함께 읽고, 바꿀 칸만 돌려줍니다.",
    items: [
      START(52, 100),
      n("check", 220, 100, "check_request", { sub: "요청 확인", w: 150 }),
      n("auto", 480, 44, "auto_approve", { sub: "자동 승인", w: 150 }),
      n("manual", 480, 156, "manual_review", { sub: "관리자 확인", w: 150 }),
      END(690, 100),
      e("START", "check"),
      e("check", "auto", { l: "\"auto\"", dash: true }),
      e("check", "manual", { l: "\"manual\"", dash: true }),
      e("auto", "END"), e("manual", "END"),
      n("state", 380, 250, "State · WithdrawState", { sub: "amount   |   result   |   logs (operator.add로 누적)", k: "data", w: 440, h: 50 }),
    ],
  },
  "W2-02": {
    h: 320,
    cap: "명확한 문의는 규칙으로 바로 보내고, 애매한 문의만 LLM 라우터가 분류합니다. 분류 결과(category)가 그대로 경로 이름이 됩니다.",
    items: [
      START(52, 100),
      g(124, 40, 196, 250, "classify 노드"),
      n("rule", 222, 100, "rule 라우터", { sub: "키워드 · 금액", w: 160 }),
      n("llm", 222, 226, "LLM 라우터", { sub: "with_structured_output", k: "dark", w: 170 }),
      n("loan", 620, 54, "loan_desk", { sub: "대출", w: 150, h: 40 }),
      n("dep", 620, 126, "deposit_desk", { sub: "예금", w: 150, h: 40 }),
      n("card", 620, 198, "card_desk", { sub: "카드", w: 150, h: 40 }),
      n("gen", 620, 270, "general_desk", { sub: "일반", w: 150, h: 40 }),
      e("START", "rule"),
      e("rule", "llm", { l: "애매하면", dash: true }),
      e("rule", "loan", { l: "\"대출\" 포함", dash: true }),
      e("llm", "loan", { dash: true, hz: 1 }), e("llm", "dep", { dash: true, hz: 1 }),
      e("llm", "card", { dash: true, hz: 1 }), e("llm", "gen", { dash: true, hz: 1 }),
    ],
  },
  "W2-03": {
    h: 310,
    cap: "V3 혼합형입니다. rule_triage가 명확한 문의는 바로 답하게 보내고, 애매한 문의만 agent 노드로 보냅니다. agent 노드는 create_agent로 만든 Agent로, 안에서 model ⇄ tools 루프가 돕니다.",
    items: [
      START(52, 110),
      n("triage", 210, 110, "rule_triage", { sub: "규칙으로 먼저 분류", w: 160 }),
      n("fast", 470, 48, "fast_done", { sub: "즉시 답변", w: 150 }),
      g(334, 146, 286, 150, "agent = create_agent(...)"),
      n("model", 392, 228, "model", { k: "dark", w: 92, h: 40 }),
      n("tools", 564, 228, "tools", { w: 92, h: 40 }),
      END(704, 110),
      e("START", "triage"),
      e("triage", "fast", { l: "명확", dash: true }),
      e("triage", [334, 220], { l: "애매", dash: true, fs: "b" }),
      e("model", "tools", { l: "tool_calls", bend: 22 }), e("tools", "model", { l: "결과", bend: 22 }),
      e("fast", "END"), e([620, 220], "END"),
    ],
  },
  "W2-04": {
    h: 320,
    cap: "세 가지 기본 모양입니다. 순서대로 잇거나(Chaining), 동시에 돌리고 모으거나(Parallelization), 입력을 보고 길을 고릅니다(Routing). 실무 그래프는 이 셋의 조합입니다.",
    items: [
      g(12, 26, 232, 280, "Chaining · 순서대로"),
      n("a", 128, 90, "분석", { w: 130, h: 40 }),
      n("b", 128, 170, "초안", { w: 130, h: 40 }),
      n("c", 128, 250, "다듬기", { w: 130, h: 40 }),
      e("a", "b"), e("b", "c"),
      g(264, 26, 232, 280, "Parallelization · 동시에"),
      n("dist", 380, 90, "distribute", { sub: "fan-out", w: 130 }),
      n("p1", 308, 170, "위험", { w: 64, h: 36 }),
      n("p2", 380, 170, "수익률", { w: 64, h: 36 }),
      n("p3", 452, 170, "유동성", { w: 64, h: 36 }),
      n("agg", 380, 250, "aggregate", { sub: "fan-in", w: 130 }),
      e("dist", "p1"), e("dist", "p2"), e("dist", "p3"),
      e("p1", "agg"), e("p2", "agg"), e("p3", "agg"),
      g(516, 26, 232, 280, "Routing · 골라서"),
      n("router", 632, 90, "router", { sub: "복잡도 판단", k: "dark", w: 130 }),
      n("small", 576, 200, "작은 모델", { w: 96, h: 40 }),
      n("large", 688, 200, "큰 모델", { w: 96, h: 40 }),
      e("router", "small", { l: "간단", dash: true }),
      e("router", "large", { l: "복잡", dash: true }),
    ],
  },
  "W2-05": {
    h: 230,
    cap: "generator가 쓰고 evaluator가 채점합니다. 통과하지 못하면 feedback을 들고 generator로 되돌아가고, 통과했거나 최대 횟수에 닿으면 끝납니다.",
    items: [
      START(52, 140),
      n("gen", 250, 140, "generator", { sub: "초안 작성 · 수정", w: 160 }),
      n("eval", 490, 140, "evaluator", { sub: "passed · feedback", k: "dark", w: 160 }),
      END(704, 140),
      e("START", "gen"), e("gen", "eval"),
      e("eval", "END", { l: "done", dash: true }),
      e("eval", "gen", { l: "retry + feedback", dash: true, bend: 86, fs: "t", ts: "t" }),
    ],
  },
  "W2-06": {
    h: 300,
    cap: "orchestrator가 섹션 목록을 만들면, Send가 섹션 수만큼 worker를 동시에 띄웁니다. 결과는 operator.add로 한 칸에 모이고 synthesizer가 하나의 보고서로 편집합니다.",
    items: [
      START(46, 150),
      n("orch", 196, 150, "orchestrator", { sub: "섹션 목록 계획", k: "dark", w: 150 }),
      n("c1", 340, 20, "Send — 섹션 수만큼 동시에", { k: "cap" }),
      n("w1", 420, 66, "worker", { sub: "섹션 1", w: 130 }),
      n("w2", 420, 150, "worker", { sub: "섹션 2", w: 130 }),
      n("w3", 420, 234, "worker", { sub: "섹션 N", k: "ghost", w: 130 }),
      n("syn", 600, 150, "synthesizer", { sub: "보고서로 편집", w: 140 }),
      END(722, 150),
      e("START", "orch"),
      e("orch", "w1", { dash: true, hz: 1 }), e("orch", "w2", { dash: true, hz: 1 }), e("orch", "w3", { dash: true, hz: 1 }),
      e("w1", "syn", { hz: 1 }), e("w2", "syn", { hz: 1 }), e("w3", "syn", { hz: 1 }),
      e("syn", "END"),
    ],
  },
  "W2-07": {
    h: 300,
    cap: "Checkpointer는 같은 thread_id(A)의 대화를 이어 줍니다. thread_id가 B로 바뀌면 대화는 새로 시작하지만, Store에 둔 고객 정보는 그대로 꺼내 씁니다.",
    items: [
      n("t1", 112, 56, "상담 1회차", { sub: "thread_id = A", w: 170 }),
      n("t2", 112, 156, "상담 2회차", { sub: "thread_id = A", w: 170 }),
      n("t3", 112, 256, "다음 주 상담", { sub: "thread_id = B", w: 170 }),
      n("cp", 470, 106, "Checkpointer", { sub: "대화방(thread)별 State 자동 저장", k: "data", w: 280 }),
      n("st", 470, 236, "Store", { sub: "고객별 장기 기억 (namespace, key)", k: "data", w: 280 }),
      e("t1", "cp", "저장"), e("cp", "t2", "이어 받기"),
      e("st", "t2", { dash: true }), e("st", "t3", { l: "get", dash: true }),
    ],
  },
  "W2-08": {
    h: 310,
    cap: "고액이면 review가 interrupt()로 그래프를 멈추고 담당자에게 메시지를 보냅니다. 담당자의 답을 Command(resume=…)로 넣으면 멈춘 자리에서 이어서 승인·반려로 갈라집니다.",
    items: [
      START(52, 140),
      n("review", 206, 140, "review", { sub: "금액 확인", w: 140 }),
      n("exec", 586, 50, "execute", { sub: "송금 실행", w: 140 }),
      n("human", 380, 236, "사람 확인", { sub: "interrupt({...})", k: "ghost", w: 160 }),
      n("reject", 586, 236, "reject_notice", { sub: "반려 안내", w: 140 }),
      END(708, 140),
      e("START", "review"),
      e("review", "exec", { l: "1천만 원 미만", dash: true }),
      e("review", "human", { l: "고액", dash: true, ts: "l" }),
      e("human", "exec", { l: "resume = \"yes\"", dash: true }),
      e("human", "reject", { l: "\"no\"", dash: true }),
      e("exec", "END", { fs: "r" }), e("reject", "END", { fs: "r" }),
      n("c1", 300, 296, "멈춘 동안 State는 checkpointer에 저장됩니다", { k: "cap" }),
    ],
  },
  "W2-09": {
    h: 320,
    cap: "왼쪽 Supervisor: 감독자가 다음 담당을 정하고, 담당은 일을 마치면 감독자에게 돌아옵니다. FINISH면 끝납니다. 오른쪽 Subgraph: 따로 만든 그래프를 compile해 부모 그래프의 노드 하나로 넣습니다.",
    items: [
      g(12, 26, 440, 280, "Supervisor · 워커 사이"),
      START(200, 64),
      n("sup", 200, 166, "supervisor", { sub: "다음 담당 결정", k: "dark", w: 150 }),
      n("res", 370, 92, "researcher", { w: 120, h: 40 }),
      n("wri", 370, 240, "writer", { w: 120, h: 40 }),
      END(200, 276),
      e("START", "sup"),
      e("sup", "res", { dash: true, bend: -14, hz: 1 }), e("res", "sup", { l: "보고", bend: -14, hz: 1 }),
      e("sup", "wri", { dash: true, bend: 14, hz: 1 }), e("wri", "sup", { l: "보고", bend: 14, hz: 1 }),
      e("sup", "END", { l: "FINISH", dash: true }),
      g(472, 26, 276, 280, "Subgraph · 워커 안"),
      n("p1", 610, 74, "주문 접수", { w: 120, h: 36 }),
      g(522, 112, 176, 130, "kitchen (compile한 그래프)"),
      n("k1", 610, 160, "재료 준비", { w: 110, h: 32 }),
      n("k2", 610, 212, "조리", { w: 110, h: 32 }),
      n("p3", 610, 278, "서빙", { w: 120, h: 36 }),
      e("p1", [610, 112]), e("k1", "k2"), e([610, 242], "p3"),
    ],
  },
};

// ── 그리기 ───────────────────────────────────────────────
function anchor(p, side) {
  if (Array.isArray(p)) return p;
  const { x, y, w, h } = p;
  return { r: [x + w / 2, y], l: [x - w / 2, y], t: [x, y - h / 2], b: [x, y + h / 2] }[side];
}

function autoSides(a, b, hz) {
  const ax = Array.isArray(a) ? a[0] : a.x, ay = Array.isArray(a) ? a[1] : a.y;
  const bx = Array.isArray(b) ? b[0] : b.x, by = Array.isArray(b) ? b[1] : b.y;
  const dx = bx - ax, dy = by - ay;
  if (hz) return dx >= 0 ? ["r", "l"] : ["l", "r"];
  const hw = ((Array.isArray(a) ? 0 : a.w) + (Array.isArray(b) ? 0 : b.w)) / 2 || 1;
  const hh = ((Array.isArray(a) ? 0 : a.h) + (Array.isArray(b) ? 0 : b.h)) / 2 || 1;
  if (Math.abs(dx) / hw >= Math.abs(dy) / hh) return dx >= 0 ? ["r", "l"] : ["l", "r"];
  return dy >= 0 ? ["b", "t"] : ["t", "b"];
}

function textLines(parent, lines, x, y, size, cls, lh = 1.3) {
  const t = s("text", { x, y: y - ((lines.length - 1) * size * lh) / 2, "text-anchor": "middle", "dominant-baseline": "central", class: cls });
  lines.forEach((line, i) => t.append(s("tspan", { x, dy: i ? size * lh : 0 }, [document.createTextNode(line)])));
  parent.append(t);
}

export function renderFigure(cid) {
  const F = FIGURES[cid];
  if (!F) return null;
  const id = `fig${++uid}`;
  const svg = s("svg", { viewBox: `0 0 ${W} ${F.h}`, class: "fig-svg", role: "img", "aria-label": F.cap });
  svg.append(s("defs", {}, [
    s("marker", { id: `${id}-a`, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" },
      [s("path", { d: "M0,0 L10,5 L0,10 z", class: "fig-head" })]),
  ]));
  const nodes = new Map();
  for (const it of F.items) {
    if (it.f) continue;
    if (it.group) continue;
    const k = it.k || "node";
    const lines = String(it.t).split("\n");
    const hh = it.h || (it.sub ? 50 : 40);
    const ww = it.w || Math.max(90, Math.max(...lines.map((l) => tw(l, 13))) + 28);
    nodes.set(it.id, { ...it, k, w: ww, h: hh });
  }
  const gLayer = s("g"), eLayer = s("g"), nLayer = s("g"), lLayer = s("g");
  svg.append(gLayer, eLayer, nLayer, lLayer);

  for (const it of F.items) {
    if (!it.group) continue;
    gLayer.append(s("rect", { x: it.x, y: it.y, width: it.w, height: it.h, rx: 12, class: "fig-group" }));
    if (it.t) gLayer.append(s("text", { x: it.x + 12, y: it.y + 17, class: "fig-gtitle" }, [document.createTextNode(it.t)]));
  }

  for (const it of F.items) {
    if (!it.f) continue;
    const a = Array.isArray(it.f) ? it.f : nodes.get(it.f);
    const b = Array.isArray(it.t) ? it.t : nodes.get(it.t);
    if (!a || !b) continue;
    const [fs0, ts0] = autoSides(a, b, it.hz);
    const p0 = anchor(a, it.fs || fs0), p1 = anchor(b, it.ts || ts0);
    let d, mid;
    if (it.bend) {
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], len = Math.hypot(dx, dy) || 1;
      let px = -dy / len, py = dx / len;
      if (!dx && !dy) { px = 0; py = -1; }
      let c = [(p0[0] + p1[0]) / 2 + px * it.bend * 2, (p0[1] + p1[1]) / 2 + py * it.bend * 2];
      if (len < 2) c = [p0[0], p0[1] - it.bend * 2];
      d = `M${p0[0]},${p0[1]} Q${c[0]},${c[1]} ${p1[0]},${p1[1]}`;
      mid = [0.25 * p0[0] + 0.5 * c[0] + 0.25 * p1[0], 0.25 * p0[1] + 0.5 * c[1] + 0.25 * p1[1]];
    } else {
      d = `M${p0[0]},${p0[1]} L${p1[0]},${p1[1]}`;
      mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
    }
    eLayer.append(s("path", { d, class: "fig-edge" + (it.dash ? " dash" : ""), "marker-end": `url(#${id}-a)` }));
    if (it.l) {
      const w = tw(it.l, 11.5) + 12;
      lLayer.append(s("g", { transform: `translate(${mid[0]},${mid[1]})` }, [
        s("rect", { x: -w / 2, y: -10, width: w, height: 20, rx: 10, class: "fig-lbg" }),
        s("text", { x: 0, y: 0, "text-anchor": "middle", "dominant-baseline": "central", class: "fig-lbl" }, [document.createTextNode(it.l)]),
      ]));
    }
  }

  for (const nd of nodes.values()) {
    if (nd.k === "cap") {
      nLayer.append(s("text", { x: nd.x, y: nd.y, class: "fig-cap", "dominant-baseline": "central" }, [document.createTextNode(nd.t)]));
      continue;
    }
    const gEl = s("g", { class: `fig-node k-${nd.k}` });
    gEl.append(s("rect", { x: nd.x - nd.w / 2, y: nd.y - nd.h / 2, width: nd.w, height: nd.h, rx: nd.k === "term" ? nd.h / 2 : 9 }));
    const lines = String(nd.t).split("\n");
    if (nd.sub) {
      textLines(gEl, lines, nd.x, nd.y - 8, 13, "fig-t");
      textLines(gEl, [nd.sub], nd.x, nd.y + 11, 11, "fig-sub");
    } else {
      textLines(gEl, lines, nd.x, nd.y, nd.k === "term" ? 12 : 13, "fig-t");
    }
    nLayer.append(gEl);
  }

  const fig = document.createElement("figure");
  fig.className = "fig";
  fig.append(svg);
  const cap = document.createElement("figcaption");
  cap.textContent = F.cap;
  fig.append(cap);
  return fig;
}
