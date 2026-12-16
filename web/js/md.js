// 마크다운 변환. 먼저 HTML을 이스케이프합니다.
// - md(): 설계 대화용 아주 작은 변환 (문단, 목록, **굵게**, `코드`)
// - mdRich(): 수업 노트·튜터용 (제목, 코드 블록, 표, 인용, 구분선, 링크, 기울임까지)
import { esc, h, icon, toast } from "./dom.js";
import { highlightLines } from "./highlight.js";

function inline(text) {
  let t = esc(text);
  t = t.replace(/`([^`]+)`/g, "<code>$1</code>");
  t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  return t;
}

export function md(src) {
  const lines = String(src || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let para = [];
  let list = null; // { type: 'ul'|'ol', items: [] }

  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.type}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.type}>`);
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    if (ul || ol) {
      flushPara();
      const type = ul ? "ul" : "ol";
      if (!list || list.type !== type) { flushList(); list = { type, items: [] }; }
      list.items.push(ul ? ul[1] : ol[2]);
      continue;
    }
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if (list && /^\s{2,}/.test(raw)) { list.items[list.items.length - 1] += " " + line.trim(); continue; }
    flushList();
    para.push(line.replace(/^#+\s*/, ""));
  }
  flushPara();
  flushList();
  return out.join("");
}

// ── 수업 노트·튜터용 ─────────────────────────────────────
function richInline(text) {
  const codes = [];
  let t = String(text).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  t = esc(t);
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  t = t.replace(/(^|[^\w*])\*([^*\s][^*]*?)\*(?!\w)/g, "$1<em>$2</em>");
  t = t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[+i])}</code>`);
  return t;
}

function codeBlock(code, lang) {
  const isPy = !lang || /^(python|py|python3)$/i.test(lang);
  const looksPy = isPy && /(^|\n)\s*(def |class |import |from |print\(|[a-zA-Z_][\w.]*\s*=|@|#|return )/.test(code);
  const body = looksPy ? highlightLines(code).join("\n") : esc(code);
  return `<pre class="mdc${looksPy ? " py" : ""}"><code>${body}</code></pre>`;
}

function tableHtml(rows) {
  const cells = (r) => r.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
  const head = cells(rows[0]);
  const body = rows.slice(2).map(cells);
  return `<div class="mdt"><table><thead><tr>${head.map((c) => `<th>${richInline(c)}</th>`).join("")}</tr></thead>` +
    `<tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${richInline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

export function mdRich(src) {
  const lines = String(src || "").replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let para = [];
  let list = null; // { type, items: [{text, sub: []}] }

  const flushPara = () => {
    if (para.length) out.push(`<p>${para.map((l) => richInline(l.replace(/\s{2,}$/, ""))).join("<br>")}</p>`);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const li = list.items.map((it) => `<li>${richInline(it.text)}${it.sub.length
      ? `<ul>${it.sub.map((s) => `<li>${richInline(s)}</li>`).join("")}</ul>` : ""}</li>`).join("");
    out.push(`<${list.type}>${li}</${list.type}>`);
    list = null;
  };
  const flush = () => { flushPara(); flushList(); };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trimEnd();

    const fence = line.match(/^\s*```\s*([\w+-]*)\s*$/);
    if (fence) {
      flush();
      const buf = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) { buf.push(lines[i]); i++; }
      out.push(codeBlock(buf.join("\n"), fence[1]));
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      flush();
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++; }
      i--;
      out.push(tableHtml(rows));
      continue;
    }
    const hd = line.match(/^(#{1,6})\s+(.*)$/);
    if (hd) {
      flush();
      const lv = Math.min(5, Math.max(3, hd[1].length + 1));
      out.push(`<h${lv}>${richInline(hd[2])}</h${lv}>`);
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { flush(); out.push("<hr>"); continue; }
    if (/^\s*>/.test(line)) {
      flush();
      const buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) { buf.push(lines[i].replace(/^\s*>\s?/, "")); i++; }
      i--;
      out.push(`<blockquote>${mdRich(buf.join("\n"))}</blockquote>`);
      continue;
    }
    const ul = line.match(/^(\s*)[-*•]\s+(.*)$/);
    const ol = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/);
    if (ul || ol) {
      flushPara();
      const indent = (ul || ol)[1].length;
      const text = ul ? ul[2] : ol[3];
      if (indent >= 2 && list && list.items.length) { list.items[list.items.length - 1].sub.push(text); continue; }
      const type = ul ? "ul" : "ol";
      if (!list || list.type !== type) { flushList(); list = { type, items: [] }; }
      list.items.push({ text, sub: [] });
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    if (list && /^\s{2,}/.test(raw)) {
      const last = list.items[list.items.length - 1];
      if (last.sub.length) last.sub[last.sub.length - 1] += " " + line.trim();
      else last.text += " " + line.trim();
      continue;
    }
    flushList();
    para.push(line);
  }
  flush();
  return out.join("");
}

// 코드 블록에 복사·튜터에게 묻기 버튼을 붙입니다.
export function enhanceCode(root, { onAsk } = {}) {
  root.querySelectorAll("pre.mdc").forEach((pre) => {
    if (pre.parentElement && pre.parentElement.classList.contains("mdc-wrap")) return;
    const wrap = h("div", { class: "mdc-wrap" });
    pre.replaceWith(wrap);
    const code = pre.textContent;
    const copy = h("button", { class: "mdc-btn", type: "button", title: "복사" }, icon("copy", 13), "복사");
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(code); toast("코드를 복사했습니다"); } catch { toast("복사하지 못했습니다"); }
    });
    const tools = h("div", { class: "mdc-tools" }, copy,
      onAsk ? h("button", { class: "mdc-btn", type: "button", onclick: () => onAsk(code) }, icon("help", 13), "튜터에게 묻기") : null);
    wrap.append(tools, pre);
  });
  return root;
}

export function richEl(src, opts = {}) {
  const el = h("div", { class: "rich" + (opts.cls ? " " + opts.cls : "") });
  el.innerHTML = mdRich(src);
  return enhanceCode(el, opts);
}
