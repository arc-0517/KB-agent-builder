// 비전공자용 표시 — 영어 칸 이름·JSON 대신 설계안의 한국어 이름과 읽기 쉬운 값으로 보여 줍니다.
import { h } from "./dom.js";

// 노드 종류를 업무 말로
export const KIND_PLAIN = {
  rule: "정해진 규칙으로 처리",
  llm: "AI가 글을 씀",
  router: "AI가 분류",
  agent: "AI 담당자가 시스템 조회",
  evaluator: "AI가 품질 평가",
  human: "사람이 확인",
  orchestrator: "AI가 일을 나눔",
  worker: "나눠 받은 일 처리",
  supervisor: "AI가 담당자 배정",
  subgraph: "작은 그래프 실행",
  function: "코드로 처리",
};

// 설명(desc)에서 화면용 이름을 추립니다: "입력: 고객번호" → 고객번호, "lookup 노드가 채움 — 신용점수" → 신용점수
function labelFromDesc(desc) {
  let t = String(desc || "").trim();
  if (!t) return "";
  t = t.replace(/^(입력|결과|출력|내부)\s*[:：]\s*/, "");
  const dash = t.split(/\s+[—–-]\s+/);
  if (dash.length > 1) {
    const after = dash.slice(1).join(" — ").trim();
    // "limit / general / out_of_scope"처럼 값 목록이면 이름으로 쓰지 않습니다
    if (after && !/^[\w\s/|,.-]+$/.test(after) && !after.includes(" / ")) t = after;
    else t = dash[0].replace(/\S+\s*노드가\s*채움/, "").trim();
    if (!t) return "";
  }
  t = t.replace(/\s*\(([^)]*)\)\s*$/, (m, u) => (/^(원|%|점|개|건|년|일|만원)$/.test(u) ? m : ""));
  return t.length > 22 ? t.slice(0, 20) + "…" : t;
}

export function fieldInfo(design) {
  const map = new Map();
  for (const f of (design && design.state) || []) {
    const label = (f.label || "").trim() || labelFromDesc(f.desc) || f.name;
    map.set(f.name, { ...f, label });
  }
  return {
    get: (k) => map.get(k),
    label: (k) => (map.get(k) || {}).label || (k === "messages" ? "대화" : k),
    isMoney: (k, v) => {
      const f = map.get(k);
      const text = `${k} ${f ? `${f.label} ${f.desc}` : ""}`;
      return typeof v === "number" && Math.abs(v) >= 1000 && /원|금액|한도|잔액|소득|대출|amount|limit|balance|income|price|fee/i.test(text) && !/%|점수|score|등급/i.test(f ? f.label : "");
    },
  };
}

export function toolInfo(design, name) {
  const t = ((design && design.tools) || []).find((x) => x.name === name);
  return t ? { label: t.label || name, description: t.description || "", args: t.args || [] } : { label: name, description: "", args: [] };
}

// 120000000 → "1억 2,000만 원"
export function won(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return String(n);
  const sign = v < 0 ? "-" : "";
  let a = Math.abs(v);
  const eok = Math.floor(a / 1e8);
  a -= eok * 1e8;
  const man = Math.floor(a / 1e4);
  const rest = a - man * 1e4;
  const parts = [];
  if (eok) parts.push(`${eok.toLocaleString("ko-KR")}억`);
  if (man) parts.push(`${man.toLocaleString("ko-KR")}만`);
  if (rest || !parts.length) parts.push(rest.toLocaleString("ko-KR"));
  return `${sign}${parts.join(" ")} 원`;
}

export function parseMaybeJSON(s) {
  if (typeof s !== "string") return s;
  const t = s.trim().replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
  if (!/^[[{]/.test(t)) return s;
  try { return JSON.parse(t); } catch { return s; }
}

const ROLE_NAME = { human: "사용자", user: "사용자", ai: "AI", assistant: "AI", tool: "시스템", system: "시스템" };

// 값 하나를 읽기 쉬운 DOM으로
export function valueEl(v, { money = false, key = "" } = {}) {
  if (v === null || v === undefined || v === "") return h("span", { class: "fv muted" }, "(비어 있음)");
  if (typeof v === "boolean") return h("span", { class: "fv" }, v ? "예" : "아니오");
  if (typeof v === "number") {
    return money
      ? h("span", { class: "fv" }, h("b", null, won(v)), h("span", { class: "muted small" }, ` (${v.toLocaleString("ko-KR")})`))
      : h("span", { class: "fv" }, v.toLocaleString("ko-KR"));
  }
  if (typeof v === "string") {
    const parsed = parseMaybeJSON(v);
    if (parsed !== v) return valueEl(parsed, { money, key });
    return h("span", { class: "fv text" }, v);
  }
  if (Array.isArray(v)) {
    if (!v.length) return h("span", { class: "fv muted" }, "(없음)");
    if (v.every((m) => m && typeof m === "object" && "content" in m)) return chatEl(v);
    if (v.every((x) => typeof x !== "object" || x === null)) return h("ul", { class: "fv list" }, v.map((x) => h("li", null, String(x))));
    return h("div", { class: "fv stack" }, v.map((x) => valueEl(x)));
  }
  if (typeof v === "object") return kvEl(v);
  return h("span", { class: "fv" }, String(v));
}

// 객체 → 이름/값 표 (Tool 결과, 구조화 결과 등)
export function kvEl(obj, labelOf = (k) => k, moneyOf = (k, v) => /원|금액|한도|잔액|소득|amount|limit|balance|income|price|fee|salary/i.test(k) && typeof v === "number" && Math.abs(v) >= 1000) {
  const entries = Object.entries(obj || {});
  if (!entries.length) return h("span", { class: "fv muted" }, "(없음)");
  return h("div", { class: "kvt" }, entries.map(([k, v]) => [
    h("div", { class: "k" }, labelOf(k)),
    h("div", { class: "v" }, valueEl(v, { money: moneyOf(k, v), key: k }))]));
}

export function chatEl(msgs) {
  return h("div", { class: "fchat" }, msgs.map((m) => {
    const who = ROLE_NAME[m._msg] || ROLE_NAME[m.role] || m._msg || m.role || "";
    const mine = who === "사용자";
    return h("div", { class: "fbubble" + (mine ? " me" : "") }, h("div", { class: "who" }, who), h("div", { class: "txt" }, String(m.content ?? "")));
  }));
}
