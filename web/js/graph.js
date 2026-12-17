// 그래프 도식화 — 계층형 배치(위→아래)를 직접 계산해 SVG로 그립니다. 외부 라이브러리 없음.
import { s } from "./dom.js";

export const KINDS = {
  rule: { label: "규칙", decides: "" },
  llm: { label: "LLM", decides: "" },
  router: { label: "LLM 라우터", decides: "ai" },
  agent: { label: "Agent", decides: "ai" },
  evaluator: { label: "평가", decides: "ai" },
  human: { label: "사람 확인", decides: "human" },
  orchestrator: { label: "오케스트레이터", decides: "ai" },
  worker: { label: "워커", decides: "" },
  supervisor: { label: "감독자", decides: "ai" },
  subgraph: { label: "서브그래프", decides: "" },
  tools: { label: "Tool 실행", decides: "" },
  function: { label: "함수", decides: "" },
};

export const KIND_HELP = {
  rule: "LLM 없이 코드 규칙(키워드, 금액 기준 등)으로 처리합니다. 결과가 늘 같고 비용이 들지 않습니다.",
  llm: "LLM이 글을 쓰거나 요약·변환합니다. 앞 단계 결과를 프롬프트에 넣어 부릅니다.",
  router: "LLM이 정해진 선택지 중 하나를 골라 다음 경로를 정합니다. with_structured_output과 Literal로 정해진 값만 받습니다.",
  agent: "create_agent로 만든 Agent가 상황을 보고 필요한 Tool을 골라 부릅니다. 지금 Tool 결과는 LLMToolEmulator가 지어냅니다.",
  evaluator: "결과물을 기준에 따라 평가해 통과할지, 다시 만들지 정합니다.",
  human: "그래프를 멈추고 사람의 결정을 기다립니다(interrupt). 결정이 들어오면 멈춘 곳에서 이어서 실행합니다.",
  orchestrator: "할 일을 목록으로 나누고 Send로 워커를 필요한 수만큼 동시에 띄웁니다.",
  worker: "오케스트레이터가 나눠 준 작업 하나를 처리합니다. 여러 개가 동시에 실행될 수 있습니다.",
  supervisor: "다음에 일할 담당(워커)을 LLM이 고릅니다. 워커가 끝나면 다시 감독자에게 돌아옵니다.",
  subgraph: "따로 만든 그래프를 노드 하나처럼 씁니다.",
  tools: "Agent가 고른 Tool을 실행합니다.",
  function: "코드로 만든 노드입니다.",
};

export const EDGE_HELP = {
  normal: "항상 이 길로 갑니다 (add_edge)",
  conditional: "라우팅 함수의 결과에 따라 갈라집니다 (add_conditional_edges)",
  command: "노드가 Command(goto=...)로 다음 노드를 직접 고릅니다",
  send: "Send로 워커를 필요한 수만큼 띄웁니다",
};

// 14px 노드 아이콘
const KIND_ICON = {
  rule: "M2.5 4h9M2.5 7h9M2.5 10h5.5",
  llm: "M2 2.5h10v7H6.5L3.5 12V9.5H2z",
  router: "M7 1.5 12.5 7 7 12.5 1.5 7z",
  agent: "M7 1.5l4.8 2.75v5.5L7 12.5 2.2 9.75v-5.5zM7 5.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z",
  evaluator: "M2 2h10v10H2zM4.5 7.2l1.8 1.8 3.4-3.8",
  human: "M7 2a2.2 2.2 0 1 0 0 4.4A2.2 2.2 0 0 0 7 2zM2.8 12.5c.3-2.4 2-3.9 4.2-3.9s3.9 1.5 4.2 3.9",
  orchestrator: "M7 1.5v4M7 5.5 2.5 11M7 5.5v6M7 5.5l4.5 5.5",
  worker: "M3 3h8v8H3z",
  supervisor: "M2 10.5 3 4l4 3 4-3 1 6.5z",
  subgraph: "M1.5 1.5h11v11h-11zM4.5 4.5h5v5h-5z",
  tools: "M2 12l5-5M8.5 2.5a3 3 0 1 0 3 3l-2 .5-1.5-1.5z",
  function: "M5 2.5C3.5 2.5 3.5 4 3.5 5S3 7 2 7c1 0 1.5 1 1.5 2s0 2.5 1.5 2.5M9 2.5c1.5 0 1.5 1.5 1.5 2.5S11 7 12 7c-1 0-1.5 1-1.5 2s0 2.5-1.5 2.5",
};

const NODE_W = 188, NODE_H = 58, TERM_W = 76, TERM_H = 28;
const LAYER_GAP = 74, NODE_GAP = 40, DUMMY_GAP = 24, PAD = 24, LANE_GAP = 18;

let instance = 0;

// 한글은 넓게, 영문은 좁게 어림잡아 글자 수를 자릅니다
function textWidth(t, size) {
  let w = 0;
  for (const ch of String(t)) w += /[ᄀ-ᇿ㄰-㆏가-힯一-鿿]/.test(ch) ? size : size * 0.58;
  return w;
}

function fit(t, size, max) {
  t = String(t ?? "");
  if (textWidth(t, size) <= max) return t;
  let out = "";
  for (const ch of t) {
    if (textWidth(out + ch + "…", size) > max) break;
    out += ch;
  }
  return out + "…";
}

export function layoutGraph(model) {
  const nodes = new Map();
  nodes.set("START", { id: "START", terminal: true, w: TERM_W, h: TERM_H, label: "START" });
  for (const n of model.nodes) nodes.set(n.id, { ...n, w: NODE_W, h: NODE_H });
  nodes.set("END", { id: "END", terminal: true, w: TERM_W, h: TERM_H, label: "END" });

  const edges = model.edges
    .filter((e) => nodes.has(e.from) && nodes.has(e.to))
    .map((e, i) => ({ ...e, _i: i }));
  const succ = new Map([...nodes.keys()].map((k) => [k, []]));
  edges.forEach((e) => succ.get(e.from).push(e));

  // 1) 되돌아가는 엣지(루프) 찾기
  const mark = new Map();
  const post = [];
  const back = new Set();
  const dfs = (u) => {
    mark.set(u, 1);
    for (const e of succ.get(u)) {
      if (e.to === u) { back.add(e._i); continue; }
      const m = mark.get(e.to);
      if (m === 1) back.add(e._i);
      else if (!m) dfs(e.to);
    }
    mark.set(u, 2);
    post.push(u);
  };
  dfs("START");
  for (const k of nodes.keys()) if (!mark.get(k) && k !== "END") dfs(k);
  if (!mark.get("END")) dfs("END");
  const topo = post.slice().reverse();

  // 2) 계층(가장 긴 경로)
  const layer = new Map([...nodes.keys()].map((k) => [k, k === "START" ? 0 : 1]));
  for (const u of topo) {
    for (const e of succ.get(u)) {
      if (!back.has(e._i)) layer.set(e.to, Math.max(layer.get(e.to), layer.get(u) + 1));
    }
  }
  let maxL = 0;
  for (const [k, l] of layer) if (k !== "END") maxL = Math.max(maxL, l);
  layer.set("END", maxL + 1);

  // 3) 긴 엣지에 보이지 않는 중간점(dummy) 넣기
  const layers = Array.from({ length: maxL + 2 }, () => []);
  const vn = new Map();
  for (const [k, n] of nodes) { n.layer = layer.get(k); vn.set(k, n); layers[n.layer].push(k); }
  const down = new Map(), up = new Map();
  const link = (a, b) => {
    if (!down.has(a)) down.set(a, []);
    if (!up.has(b)) up.set(b, []);
    down.get(a).push(b);
    up.get(b).push(a);
  };
  let dcount = 0;
  for (const e of edges) {
    if (back.has(e._i)) { e.back = true; continue; }
    const la = layer.get(e.from), lb = layer.get(e.to);
    const chain = [e.from];
    for (let l = la + 1; l < lb; l++) {
      const id = `__d${dcount++}`;
      vn.set(id, { id, dummy: true, w: 0, h: 0, layer: l });
      layers[l].push(id);
      chain.push(id);
    }
    chain.push(e.to);
    for (let i = 0; i + 1 < chain.length; i++) link(chain[i], chain[i + 1]);
    e.chain = chain;
  }

  // 4) 같은 계층 안 순서 — 교차가 적게 (barycenter)
  const pos = new Map();
  const topoIdx = new Map(topo.map((k, i) => [k, i]));
  layers.forEach((ids) => {
    ids.sort((a, b) => (topoIdx.get(a) ?? 1e9) - (topoIdx.get(b) ?? 1e9));
    ids.forEach((id, i) => pos.set(id, i));
  });
  const crossings = () => {
    let c = 0;
    for (let li = 0; li + 1 < layers.length; li++) {
      const es = [];
      for (const a of layers[li]) for (const b of down.get(a) || []) es.push([pos.get(a), pos.get(b)]);
      for (let i = 0; i < es.length; i++)
        for (let j = i + 1; j < es.length; j++)
          if ((es[i][0] - es[j][0]) * (es[i][1] - es[j][1]) < 0) c++;
    }
    return c;
  };
  let best = layers.map((l) => l.slice());
  let bestC = crossings();
  for (let it = 0; it < 12 && bestC > 0; it++) {
    const goingDown = it % 2 === 0;
    const order = [...layers.keys()];
    const seq = goingDown ? order.slice(1) : order.reverse().slice(1);
    for (const li of seq) {
      const nb = goingDown ? up : down;
      const keyed = layers[li].map((id) => {
        const ns = nb.get(id);
        const b = ns && ns.length ? ns.reduce((acc, x) => acc + pos.get(x), 0) / ns.length : pos.get(id);
        return [id, b, pos.get(id)];
      });
      keyed.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
      layers[li] = keyed.map((k) => k[0]);
      layers[li].forEach((id, i) => pos.set(id, i));
    }
    const c = crossings();
    if (c < bestC) { bestC = c; best = layers.map((l) => l.slice()); }
  }
  best.forEach((ids, li) => { layers[li] = ids; ids.forEach((id, i) => pos.set(id, i)); });

  // 5) 가로 위치 — 이웃 쪽으로 끌어당기되 순서와 간격은 지킵니다
  const W = (id) => vn.get(id).w;
  const gap = (a, b) => (vn.get(a).dummy || vn.get(b).dummy ? DUMMY_GAP : NODE_GAP);
  const X = new Map();
  for (const ids of layers) {
    let x = 0;
    ids.forEach((id, i) => {
      if (i) x += W(ids[i - 1]) / 2 + gap(ids[i - 1], id) + W(id) / 2;
      X.set(id, x);
    });
    const mid = x / 2;
    ids.forEach((id) => X.set(id, X.get(id) - mid));
  }
  for (let it = 0; it < 30; it++) {
    const order = [...layers.keys()];
    const seq = it % 2 === 0 ? order : order.reverse();
    for (const li of seq) {
      const ids = layers[li];
      const want = ids.map((id) => {
        const ns = [...(up.get(id) || []), ...(down.get(id) || [])];
        if (!ns.length) return X.get(id);
        let sum = 0, wsum = 0;
        for (const x of ns) {
          const wgt = vn.get(x).dummy && vn.get(id).dummy ? 2 : 1;
          sum += X.get(x) * wgt;
          wsum += wgt;
        }
        return sum / wsum;
      });
      const placed = want.slice();
      for (let i = 1; i < ids.length; i++) {
        const min = placed[i - 1] + W(ids[i - 1]) / 2 + gap(ids[i - 1], ids[i]) + W(ids[i]) / 2;
        if (placed[i] < min) placed[i] = min;
      }
      const shift = (want.reduce((a, b) => a + b, 0) - placed.reduce((a, b) => a + b, 0)) / ids.length;
      ids.forEach((id, i) => X.set(id, placed[i] + shift));
    }
  }

  // 6) 세로 위치
  const Y = new Map();
  const top = [], bot = [];
  let y = PAD;
  layers.forEach((ids, li) => {
    const hgt = Math.max(0, ...ids.map((id) => vn.get(id).h)) || NODE_H;
    top[li] = y;
    bot[li] = y + hgt;
    ids.forEach((id) => Y.set(id, y + hgt / 2));
    y += hgt + LAYER_GAP;
  });
  const height = y - LAYER_GAP + PAD;

  let minX = Infinity, maxX = -Infinity;
  for (const [id, n] of vn) {
    minX = Math.min(minX, X.get(id) - n.w / 2);
    maxX = Math.max(maxX, X.get(id) + n.w / 2);
  }
  const dx = PAD - minX;
  for (const id of vn.keys()) X.set(id, X.get(id) + dx);
  maxX += dx;

  // 7) 엣지 경로
  const fwd = edges.filter((e) => !e.back);
  const outs = new Map(), ins = new Map();
  for (const e of fwd) {
    if (!outs.has(e.from)) outs.set(e.from, []);
    if (!ins.has(e.to)) ins.set(e.to, []);
    outs.get(e.from).push(e);
    ins.get(e.to).push(e);
  }
  const spread = (list, keyFn, w, prop) => {
    list.sort((a, b) => keyFn(a) - keyFn(b));
    const k = list.length;
    const step = k > 1 ? Math.min(26, (w - 28) / (k - 1)) : 0;
    list.forEach((e, i) => { e[prop] = (i - (k - 1) / 2) * step; });
  };
  for (const [id, list] of outs) spread(list, (e) => X.get(e.chain[1]), vn.get(id).w, "_oo");
  for (const [id, list] of ins) spread(list, (e) => X.get(e.chain[e.chain.length - 2]), vn.get(id).w, "_io");

  const labels = [];
  for (const e of fwd) {
    const pts = [];
    const a = vn.get(e.from), b = vn.get(e.to);
    pts.push([X.get(e.from) + e._oo, Y.get(e.from) + a.h / 2]);
    for (const id of e.chain.slice(1, -1)) {
      const l = vn.get(id).layer;
      pts.push([X.get(id), top[l]], [X.get(id), bot[l]]);
    }
    pts.push([X.get(e.to) + e._io, Y.get(e.to) - b.h / 2]);
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      if (i % 2 === 0) d += ` L${x1},${y1}`;
      else {
        const my = (y0 + y1) / 2;
        d += ` C${x0},${my} ${x1},${my} ${x1},${y1}`;
      }
    }
    e.d = d;
    if (e.label) {
      const [x0, y0] = pts[0], [x1, y1] = pts[1];
      labels.push({ e, x: (x0 + x1) / 2, y: (y0 + y1) / 2 });
    }
  }

  // 루프 엣지는 오른쪽 바깥으로 돌아 올라갑니다
  let lanes = 0;
  for (const e of edges.filter((x) => x.back)) {
    const a = vn.get(e.from), b = vn.get(e.to);
    const sx = X.get(e.from) + a.w / 2, sy = Y.get(e.from);
    const tx = X.get(e.to) + b.w / 2, ty = Y.get(e.to);
    if (e.from === e.to) {
      e.d = `M${sx},${sy - 10} C${sx + 46},${sy - 34} ${sx + 46},${sy + 34} ${sx},${sy + 10}`;
      if (e.label) labels.push({ e, x: sx + 46, y: sy });
      maxX = Math.max(maxX, sx + 60);
      continue;
    }
    const lo = Math.min(a.layer, b.layer), hi = Math.max(a.layer, b.layer);
    let right = 0;
    for (const [id, n] of vn) if (n.layer >= lo && n.layer <= hi) right = Math.max(right, X.get(id) + n.w / 2);
    const lx = right + 26 + lanes * LANE_GAP;
    lanes++;
    const r = 10;
    const dir = ty < sy ? -1 : 1;
    e.d = `M${sx},${sy} H${lx - r} Q${lx},${sy} ${lx},${sy + dir * r} V${ty - dir * r} Q${lx},${ty} ${lx - r},${ty} H${tx}`;
    if (e.label) labels.push({ e, x: lx, y: (sy + ty) / 2 });
    maxX = Math.max(maxX, lx + 12);
  }

  // 라벨이 겹치면 살짝 비켜 놓습니다
  for (const l of labels) {
    l.w = textWidth(l.e.label, 11) + 14;
    l.h = 18;
  }
  labels.sort((p, q) => p.y - q.y || p.x - q.x);
  for (let i = 0; i < labels.length; i++) {
    for (let j = 0; j < i; j++) {
      const p = labels[i], q = labels[j];
      if (Math.abs(p.x - q.x) < (p.w + q.w) / 2 + 4 && Math.abs(p.y - q.y) < p.h + 2) p.y = q.y + p.h + 3;
    }
  }
  for (const l of labels) maxX = Math.max(maxX, l.x + l.w / 2 + 4);

  const outNodes = [...nodes.values()].map((n) => ({ ...n, x: X.get(n.id), y: Y.get(n.id) }));
  return { nodes: outNodes, edges, labels, width: Math.ceil(maxX + PAD), height: Math.ceil(height) };
}

export function renderGraph(model, opts = {}) {
  const g = layoutGraph(model);
  const uid = `g${++instance}`;
  const svg = s("svg", {
    class: "graph" + (opts.compact ? " compact" : ""), viewBox: `0 0 ${g.width} ${g.height}`,
    width: g.width, height: g.height, role: "img", "aria-label": "에이전트 그래프",
  });
  // 좁은 화면에서도 글자를 읽을 수 있게 80% 아래로는 줄이지 않고 가로 스크롤을 씁니다
  svg.style.minWidth = `${Math.round(g.width * 0.8)}px`;
  const marker = (id, cls) => s("marker", { id, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" },
    s("path", { d: "M1,1 L9,5 L1,9 z", class: cls }));
  svg.append(s("defs", null, marker(`${uid}-a`, "arrow"), marker(`${uid}-ah`, "arrow hot")));

  const edgeLayer = s("g", { class: "edges" });
  const labelLayer = s("g", { class: "labels" });
  const nodeLayer = s("g", { class: "nodes" });
  svg.append(edgeLayer, nodeLayer, labelLayer);

  const edgeEls = [];
  for (const e of g.edges) {
    if (!e.d) continue;
    const path = s("path", { class: `gedge t-${e.type || "normal"}${e.back ? " back" : ""}`, d: e.d, "marker-end": `url(#${uid}-a)` });
    const hit = s("path", { class: "gedge-hit", d: e.d },
      s("title", null, [e.label, e.condition || EDGE_HELP[e.type || "normal"]].filter(Boolean).join(" — ")));
    edgeLayer.append(path, hit);
    edgeEls.push({ e, path });
  }
  for (const l of g.labels) {
    const t = l.e.type === "send" ? `Send · ${l.e.label}` : l.e.label;
    const w = textWidth(t, 11) + 14;
    labelLayer.append(s("g", { class: `glabel t-${l.e.type || "normal"}`, transform: `translate(${l.x - w / 2},${l.y - 9})` },
      s("rect", { width: w, height: 18, rx: 9 }),
      s("text", { x: w / 2, y: 12.5, "text-anchor": "middle" }, t),
      s("title", null, l.e.condition || EDGE_HELP[l.e.type || "normal"])));
  }

  const nodeEls = new Map();
  const nodeById = new Map(g.nodes.map((n) => [n.id, n]));
  for (const n of g.nodes) {
    const x = n.x - n.w / 2, y = n.y - n.h / 2;
    let el;
    if (n.terminal) {
      el = s("g", { class: "gnode terminal", transform: `translate(${x},${y})`, "data-id": n.id },
        s("rect", { width: n.w, height: n.h, rx: n.h / 2 }),
        s("text", { x: n.w / 2, y: n.h / 2 + 4, "text-anchor": "middle" }, n.label));
    } else {
      const kind = KINDS[n.kind] ? n.kind : "function";
      const info = KINDS[kind];
      const sub = [info.label];
      if (n.tools && n.tools.length) sub.push(`Tool ${n.tools.length}`);
      if (n.interrupt) sub.push("실행 전 멈춤");
      el = s("g", { class: `gnode k-${kind}${n.interrupt ? " paused-before" : ""}`, transform: `translate(${x},${y})`, "data-id": n.id, tabindex: 0 },
        s("rect", { class: "box", width: n.w, height: n.h, rx: 8 }),
        kind === "subgraph" ? s("rect", { class: "inner", x: 3.5, y: 3.5, width: n.w - 7, height: n.h - 7, rx: 6 }) : null,
        s("g", { class: "kicon", transform: "translate(12,12)" },
          s("path", { d: KIND_ICON[kind], fill: "none", stroke: "currentColor", "stroke-width": 1.3, "stroke-linejoin": "round", "stroke-linecap": "round" })),
        s("text", { class: "lbl", x: 33, y: 24 }, fit(n.label || n.id, 13, n.w - 52)),
        s("text", { class: "sub", x: 33, y: 43 }, fit(`${sub.join(" · ")}  ${n.id}`, 11, n.w - 44)),
        info.decides === "ai" ? s("circle", { class: "decide", cx: n.w - 12, cy: 12, r: 3.5 }) : null,
        info.decides === "human" || n.interrupt ? s("circle", { class: "decide human", cx: n.w - 12, cy: 12, r: 3.5 }) : null,
        s("title", null, [n.label, n.role].filter(Boolean).join("\n")));
      if (opts.onNodeClick) {
        el.addEventListener("click", () => opts.onNodeClick(n.id));
        el.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); opts.onNodeClick(n.id); } });
      }
    }
    nodeLayer.append(el);
    nodeEls.set(n.id, el);
  }

  const api = {
    el: svg,
    layout: g,
    select(id) {
      for (const [nid, el] of nodeEls) el.classList.toggle("selected", nid === id);
    },
    // visited: 지나간 노드 순서, active: 지금 실행 중(또는 멈춘) 노드, paused: 사람 확인을 기다리는 노드,
    // order: 노드 id → 실행 순서 번호 목록 (실행 기록의 번호와 같음)
    highlight({ visited = [], active = null, done = false, paused = null, order = null } = {}) {
      const vis = new Set(visited);
      svg.classList.toggle("tracing", visited.length > 0 || !!active);
      for (const [nid, el] of nodeEls) {
        el.classList.toggle("visited", vis.has(nid) || (nid === "START" && (visited.length > 0 || !!active)) || (nid === "END" && done));
        el.classList.toggle("active", nid === active);
        el.classList.toggle("paused", nid === paused);
        el.querySelectorAll(".gbadge, .gstate").forEach((x) => x.remove());
        const n = nodeById.get(nid);
        if (!n || n.terminal) continue;
        const nums = order && order.get(nid);
        if (nums && nums.length) {
          const t = nums.length > 3 ? `…${nums.slice(-3).join(",")}` : nums.join(",");
          const w = Math.max(24, textWidth(t, 14) + 12);
          el.append(s("g", { class: "gbadge", transform: `translate(${-10},${-12})` },
            s("rect", { width: w, height: 24, rx: 12 }),
            s("text", { x: w / 2, y: 17, "text-anchor": "middle" }, t)));
        }
        if (nid === active || nid === paused) {
          const t = nid === paused ? "사람 확인 대기" : "실행 중";
          const w = textWidth(t, 13) + 18;
          el.append(s("g", { class: "gstate" + (nid === paused ? " wait" : ""), transform: `translate(${n.w - w + 8},${-13})` },
            s("rect", { width: w, height: 24, rx: 12 }),
            s("text", { x: w / 2, y: 16.5, "text-anchor": "middle" }, t)));
        }
      }
      const seq = ["START", ...visited, ...(active && !vis.has(active) ? [active] : []), ...(done ? ["END"] : [])];
      const pairs = new Set();
      for (let i = 0; i + 1 < seq.length; i++) pairs.add(`${seq[i]}>${seq[i + 1]}`);
      for (const { e, path } of edgeEls) {
        const hot = pairs.has(`${e.from}>${e.to}`);
        path.classList.toggle("hot", hot);
        path.setAttribute("marker-end", `url(#${uid}-${hot ? "ah" : "a"})`);
      }
    },
  };
  if (opts.selected) api.select(opts.selected);
  return api;
}

export function legend() {
  const item = (cls, text) => `<span class="lg-item"><i class="lg ${cls}"></i>${text}</span>`;
  return [
    item("n-rule", "규칙"), item("n-llm", "LLM"), item("n-agent", "Agent + Tool"), item("n-human", "사람 확인"),
    item("dot", "AI가 판단하는 노드"), item("dot human", "사람이 판단"),
    item("e-normal", "항상"), item("e-cond", "조건부"), item("e-cmd", "Command"),
  ].join("");
}
