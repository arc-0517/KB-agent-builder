// 수업 개념 — 1~2주차 개념을 한 페이지씩 읽는 화면 (그림 · 개념 설명 · 용어 · 단계별 코드 설명 · 주의할 점)
// 오른쪽에는 수업 자료를 근거로 답하는 AI 튜터가 붙습니다.
import { h, append, clear, icon } from "./dom.js";
import { api } from "./api.js";
import { richEl } from "./md.js";
import { renderFigure } from "./figures.js";
import { mountTutor } from "./tutor.js";

const WEEKS = {
  1: ["1주차 · LangChain", "모델 호출, 프롬프트와 체인, Tool과 Agent, 구조화 출력, Middleware, 기억"],
  2: ["2주차 · LangGraph", "State · Node · Edge로 그래프를 만들고, 워크플로우 패턴, 사람 확인, 멀티 에이전트까지"],
};
const cache = { list: null, lessons: {} };

function tutorOpenPref() { return localStorage.getItem("tutor-open") !== "0"; }

export function mountLearn(main, parts) {
  let cid = null;
  let lesson = null;
  let token = 0;               // 늦게 도착한 응답 무시용

  const pane = h("div", { class: "learn-main" });
  const side = h("div", { class: "learn-side" });
  const shell = h("div", { class: "learn" + (tutorOpenPref() ? " tutor-open" : "") }, pane, side);
  const fab = h("button", { class: "tutor-fab", type: "button" }, icon("help", 15), "AI 튜터");
  shell.append(fab);
  main.append(shell);

  const setTutor = (open) => {
    shell.classList.toggle("tutor-open", open);
    localStorage.setItem("tutor-open", open ? "1" : "0");
    if (open) setTimeout(() => tutor.focus(), 50);
  };
  fab.addEventListener("click", () => setTutor(!shell.classList.contains("tutor-open")));

  const tutor = mountTutor(side, () => (lesson && cid
    ? { conceptId: lesson.id, conceptTitle: lesson.title }
    : { conceptId: null, conceptTitle: "" }));
  tutor.setOpen(() => { if (!shell.classList.contains("tutor-open")) setTutor(true); });
  side.prepend(h("button", { class: "icon-btn tutor-close", type: "button", title: "튜터 닫기", "aria-label": "튜터 닫기",
    onclick: () => setTutor(false) }, icon("x", 14)));

  async function loadList() {
    if (!cache.list) cache.list = (await api("/api/learn")).lessons;
    return cache.list;
  }

  async function loadLesson(id) {
    if (!cache.lessons[id]) cache.lessons[id] = (await api(`/api/learn/${id}`)).lesson;
    return cache.lessons[id];
  }

  // ── 개념 고르기 (맨 위 목록 상자) ──────────────────────
  function picker(list) {
    const sel = h("select", { class: "lpick", "aria-label": "다른 개념으로 이동" },
      [1, 2].map((w) => h("optgroup", { label: WEEKS[w][0] }, list.filter((l) => l.week === w).map((l) =>
        h("option", { value: l.id, selected: l.id === cid }, `${l.no} ${l.title}`)))));
    sel.addEventListener("change", () => { location.hash = `#/concepts/${sel.value}`; });
    return sel;
  }

  // ── 첫 화면: 개념 카드 ─────────────────────────────────
  function drawHome(list) {
    clear(pane);
    const inner = h("div", { class: "learn-inner" });
    append(inner, [
      h("header", { class: "lhead" },
        h("div", { class: "kicker" }, "1~2주차 복습"),
        h("h1", null, "수업 개념"),
        h("p", { class: "lead" }, "1~2주차에 배운 개념을 하나씩 그림과 함께 읽어 봅니다. 개념마다 설명, 핵심 용어, 코드를 단계별로 풀어 두었습니다. 궁금한 점은 오른쪽 AI 튜터에게 물어보세요.")),
      [1, 2].map((w) => h("section", { class: "week" },
        h("div", { class: "week-head" }, h("h2", null, WEEKS[w][0]), h("p", null, WEEKS[w][1])),
        h("div", { class: "lgrid" }, list.filter((l) => l.week === w).map((l) =>
          h("a", { class: "lcard", href: `#/concepts/${l.id}` },
            h("div", { class: "lc-top" }, h("span", { class: "lc-nb" }, `${l.week}주차 ${l.no}`)),
            h("div", { class: "lc-title" }, l.title),
            h("p", { class: "lc-hook" }, l.hook || l.summary),
            h("span", { class: "lc-go" }, "읽기", icon("arrowRight", 13))))))),
    ]);
    pane.append(inner);
    pane.scrollTop = 0;
  }

  // ── 개념 페이지 ────────────────────────────────────────
  function drawLesson(L, list) {
    clear(pane);
    const inner = h("article", { class: "learn-inner lesson" });
    const fig = renderFigure(L.id);
    const prev = L.prev && list.find((x) => x.id === L.prev);
    const next = L.next && list.find((x) => x.id === L.next);
    append(inner, [
      h("div", { class: "crumbs" },
        h("a", { href: "#/concepts" }, "수업 개념"), icon("chevronRight", 12),
        h("span", null, WEEKS[L.week][0]),
        picker(list)),
      h("header", { class: "lhead" },
        h("div", { class: "kicker" }, `${L.week}주차 ${L.no} · ${L.notebook}.ipynb`),
        h("h1", null, L.title),
        L.hook ? h("p", { class: "lead" }, L.hook) : null),
      fig,
      h("section", { class: "lsec" },
        h("h2", null, "개념 설명"),
        L.intro ? richEl(L.intro, { cls: "lintro" }) : null,
        h("ol", { class: "points" }, L.points.map((p) => h("li", null, richEl(p, { cls: "inline" }))))),
      L.terms.length ? h("section", { class: "lsec" },
        h("h2", null, "핵심 용어"),
        h("dl", { class: "terms" }, L.terms.map(([t, d]) => [h("dt", null, t), h("dd", null, d)]))) : null,
      L.steps.length ? h("section", { class: "lsec" },
        h("h2", null, "코드로 보기"),
        h("p", { class: "muted small" }, "수업 노트북의 코드를 개념이 잘 보이도록 줄이고, 위에서부터 한 덩어리씩 나눠 설명합니다."),
        h("div", { class: "csteps" }, L.steps.map((st, i) => h("div", { class: "cstep" },
          h("div", { class: "cstep-n" }, String(i + 1)),
          h("div", { class: "cstep-body" },
            richEl("```python\n" + st.code + "\n```"),
            richEl(st.text, { cls: "cstep-text" })))))) : null,
      L.pitfalls.length ? h("section", { class: "lsec" },
        h("h2", null, "주의할 점"),
        h("ul", { class: "pitfalls" }, L.pitfalls.map((p) => h("li", null, icon("alert", 14), richEl(p, { cls: "inline" }))))) : null,
      h("nav", { class: "lnext" },
        prev ? h("a", { class: "nstep prev", href: `#/concepts/${prev.id}` },
          h("span", { class: "flip" }, icon("arrowRight", 15)),
          h("div", null, h("span", null, "이전 개념"), h("b", null, `${prev.week}주차 ${prev.no} ${prev.title}`))) : h("span"),
        next ? h("a", { class: "nstep", href: `#/concepts/${next.id}` },
          h("div", null, h("span", null, "다음 개념"), h("b", null, `${next.week}주차 ${next.no} ${next.title}`)),
          icon("arrowRight", 15)) : h("span")),
    ]);
    pane.append(inner);
    pane.scrollTop = 0;
  }

  function showError(msg) {
    clear(pane);
    pane.append(h("div", { class: "learn-inner" }, h("div", { class: "err" }, icon("alert"), msg)));
  }

  async function update(p) {
    const my = ++token;
    cid = (p && p.cid) || null;
    if (!cache.list || (cid && !cache.lessons[cid])) {
      clear(pane);
      pane.append(h("div", { class: "learn-inner" }, h("div", { class: "tutor-loading" }, h("span", { class: "spin" }))));
    }
    try {
      const list = await loadList();
      const L = cid ? await loadLesson(cid) : null;
      if (my !== token) return;
      lesson = L;
      if (L) drawLesson(L, list); else drawHome(list);
      tutor.render();
    } catch (e) {
      if (my !== token) return;
      showError(e.message);
    }
  }

  update(parts);
  return {
    update,
    destroy: () => { token++; tutor.destroy(); shell.remove(); },
  };
}
