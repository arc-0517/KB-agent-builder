// 파이썬 코드 색칠 (모노톤). 줄 단위 HTML 배열을 돌려줍니다.
import { esc } from "./dom.js";

const KW = new Set(("False None True and as assert async await break class continue def del elif else except " +
  "finally for from global if import in is lambda nonlocal not or pass raise return try while with yield").split(" "));
const BUILTIN = new Set("print len range dict list str int float bool isinstance enumerate zip sorted min max sum any all set tuple".split(" "));

const RE_ID = /[A-Za-z_À-￿][A-Za-z0-9_À-￿]*/y;
const RE_NUM = /[0-9][0-9_]*(?:\.[0-9_]+)?(?:[eE][+-]?[0-9]+)?/y;
const RE_STR_START = /([rRbBfFuU]{0,2})('''|"""|'|")/y;
const RE_DECO = /@[A-Za-z_][A-Za-z0-9_.]*/y;

function tokenize(code) {
  const tokens = [];
  const n = code.length;
  let i = 0;
  let prevWord = "";
  let plain = "";
  const push = (cls, text) => {
    if (!cls) { plain += text; return; }
    if (plain) { tokens.push(["", plain]); plain = ""; }
    tokens.push([cls, text]);
  };

  while (i < n) {
    const c = code[i];
    if (c === "#") {
      let j = code.indexOf("\n", i);
      if (j < 0) j = n;
      push("c", code.slice(i, j));
      i = j;
      continue;
    }
    RE_STR_START.lastIndex = i;
    const sm = RE_STR_START.exec(code);
    if (sm && !(sm[1] && i > 0 && /[A-Za-z0-9_]/.test(code[i - 1]))) {
      const q = sm[2];
      let j = i + sm[0].length;
      while (j < n) {
        if (code[j] === "\\") { j += 2; continue; }
        if (code.startsWith(q, j)) { j += q.length; break; }
        if (q.length === 1 && code[j] === "\n") break;
        j++;
      }
      push("s", code.slice(i, j));
      i = j;
      prevWord = "";
      continue;
    }
    if (/[0-9]/.test(c) && !(i > 0 && /[A-Za-z_]/.test(code[i - 1]))) {
      RE_NUM.lastIndex = i;
      const m = RE_NUM.exec(code);
      push("n", m[0]);
      i += m[0].length;
      continue;
    }
    if (c === "@") {
      RE_DECO.lastIndex = i;
      const m = RE_DECO.exec(code);
      if (m) { push("d", m[0]); i += m[0].length; continue; }
    }
    RE_ID.lastIndex = i;
    const im = /[A-Za-z_À-￿]/.test(c) ? RE_ID.exec(code) : null;
    if (im) {
      const w = im[0];
      let cls = "";
      if (KW.has(w)) cls = "k";
      else if (prevWord === "def" || prevWord === "class") cls = "f";
      else if (BUILTIN.has(w)) cls = "b";
      push(cls, w);
      prevWord = w;
      i += w.length;
      continue;
    }
    push("", c);
    if (!/\s/.test(c)) prevWord = "";
    i++;
  }
  if (plain) tokens.push(["", plain]);
  return tokens;
}

export function highlightLines(code) {
  const lines = [""];
  for (const [cls, text] of tokenize(code)) {
    const parts = text.split("\n");
    parts.forEach((p, idx) => {
      if (idx > 0) lines.push("");
      if (p) lines[lines.length - 1] += cls ? `<span class="t-${cls}">${esc(p)}</span>` : esc(p);
    });
  }
  return lines;
}
