"""수업 노트북(1~2주차) → app/course_kb.json 변환 스크립트 (강사용).

AI 튜터가 이 파일을 답의 근거로 씁니다.
노트북을 고친 뒤 다시 실행하면 됩니다. 출력(실행 결과)과 그림은 넣지 않습니다.

    python tools/build_course_kb.py <1주차 노트북 폴더> <2주차 노트북 폴더>

예)
    python tools/build_course_kb.py "1주차/실습코드" "2주차/실습코드"
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "app" / "course_kb.json"

IMG_RE = re.compile(r"!\[[^\]]*\]\((?:data:image|attachment:)[^)]*\)|<img[^>]*>")


def clean_md(s: str) -> str:
    s = IMG_RE.sub("", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def strip_rules(s: str) -> str:
    """앞뒤의 구분선(---)을 지웁니다."""
    lines = s.strip().split("\n")
    while lines and lines[0].strip() in ("---", "***", ""):
        lines.pop(0)
    while lines and lines[-1].strip() in ("---", "***", ""):
        lines.pop()
    return "\n".join(lines).strip()


def split_at_headings(md: str, levels: tuple[int, ...]) -> list[tuple[int, str, str]]:
    """코드 펜스 밖의 지정 레벨 제목으로 자릅니다. [(level|0, 제목, 본문)] — 첫 조각은 level 0(제목 전 내용)."""
    parts: list[tuple[int, str, str]] = []
    cur_level, cur_title, buf = 0, "", []
    fence = False
    for line in md.split("\n"):
        if line.lstrip().startswith("```"):
            fence = not fence
        m = None if fence else re.match(r"^(#{1,6})\s+(.*)$", line)
        if m and len(m.group(1)) in levels:
            parts.append((cur_level, cur_title, "\n".join(buf)))
            cur_level, cur_title, buf = len(m.group(1)), m.group(2).strip(), []
        else:
            buf.append(line)
    parts.append((cur_level, cur_title, "\n".join(buf)))
    return parts


def section_kind(title: str) -> str:
    t = title
    if "목차" in t:
        return "toc"
    if "노트북 사용법" in t or "환경 설정" in t or "환경설정" in t:
        return "setup"
    if "직접 해보기" in t:
        return "exercise"
    if "Self-check" in t:
        return "selfcheck"
    if re.search(r"퀴즈|직접 풀어보기", t):
        return "practice"
    if re.search(r"정리$|^정리|전체 정리", t):
        return "summary"
    if re.match(r"^Part\s*\d", t):
        return "divider"
    return "lesson"


def split_num(title: str) -> tuple[str, str]:
    m = re.match(r"^((?:보충\s*)?[0-9A-Z]+(?:-\d+)?)\.\s*(.*)$", title)
    if m:
        return m.group(1), m.group(2)
    return "", title


# ── 노트북 → 섹션 ────────────────────────────────────────────────
def parse_notebook(path: Path) -> dict:
    cells = json.loads(path.read_text(encoding="utf-8"))["cells"]
    title, intro = "", ""
    sections: list[dict] = []
    cur: dict | None = None

    def new_section(t: str, cell_idx: int):
        nonlocal cur
        num, text = split_num(t)
        cur = {"title": t, "num": num, "name": text, "kind": section_kind(t), "cell": cell_idx, "blocks": []}
        sections.append(cur)

    for ci, c in enumerate(cells):
        src = "".join(c.get("source", ""))
        if c["cell_type"] == "markdown":
            src = clean_md(src)
            if not src:
                continue
            pieces = split_at_headings(src, (1, 2))
            for level, head, body in pieces:
                if level == 1 and not title:
                    title = re.sub(r"^\d+\.\s*", "", head)
                    intro_text = strip_rules(body)
                    if intro_text:
                        intro = (intro + "\n\n" + intro_text).strip()
                    continue
                if level == 2:
                    new_section(head, ci)
                    body = strip_rules(body)
                    if body:
                        cur["blocks"].append({"t": "md", "s": body})
                    continue
                if level == 1:   # 코드 펜스 밖의 '# 주석' 같은 줄 — 본문으로 취급
                    body = f"# {head}\n{body}"
                body = strip_rules(body)
                if not body:
                    continue
                if cur is None:
                    intro = (intro + "\n\n" + body).strip()
                else:
                    cur["blocks"].append({"t": "md", "s": body})
        elif c["cell_type"] == "code":
            code = src.strip("\n")
            if not code.strip():
                continue
            if cur is None:
                new_section("시작하기", ci)
            cur["blocks"].append({"t": "code", "s": code})

    out_sections = []
    for i, s in enumerate(sections):
        if s["kind"] == "toc":
            continue
        s["id"] = f"s{i}"
        if s["kind"] == "exercise":
            s["items"] = parse_exercises(s["blocks"])
        elif s["kind"] == "selfcheck":
            s["items"] = parse_selfcheck(s["blocks"])
        elif s["kind"] == "practice":
            s["items"] = parse_practice(s["blocks"], s["name"] or s["title"])
        out_sections.append(s)
    return {"title": title, "intro": intro, "sections": out_sections}


def _md_parts(blocks: list[dict]):
    """블록을 ### 제목 기준 조각으로 흘려보냅니다: ('head', 제목) / ('md', 본문) / ('code', 코드)."""
    for b in blocks:
        if b["t"] == "code":
            yield ("code", b["s"])
            continue
        for level, head, body in split_at_headings(b["s"], (3,)):
            if level == 3:
                yield ("head", head)
            body = strip_rules(body)
            if body:
                yield ("md", body)


def parse_exercises(blocks: list[dict]) -> list[dict]:
    items: list[dict] = []
    cur = None
    for kind, val in _md_parts(blocks):
        if kind == "head":
            cur = {"q": val, "prompt": "", "code": [], "answer": "", "answer_code": []}
            items.append(cur)
            continue
        if cur is None:
            cur = {"q": "", "prompt": "", "code": [], "answer": "", "answer_code": []}
            items.append(cur)
        if kind == "md" and val.startswith("**A:**"):
            cur["answer"] = (cur["answer"] + "\n\n" + val[len("**A:**"):].strip()).strip()
        elif kind == "md":
            if cur["answer"]:
                cur["answer"] += "\n\n" + val
            else:
                cur["prompt"] = (cur["prompt"] + "\n\n" + val).strip()
        else:
            (cur["answer_code"] if cur["answer"] else cur["code"]).append(val)
    return [i for i in items if i["q"] or i["prompt"]]


def parse_selfcheck(blocks: list[dict]) -> list[dict]:
    items: list[dict] = []
    for kind, val in _md_parts(blocks):
        if kind == "head":
            items.append({"q": re.sub(r"^Q\d*\.\s*", "", val), "a": ""})
        elif kind == "md" and items:
            items[-1]["a"] = (items[-1]["a"] + "\n\n" + re.sub(r"^\*\*A:\*\*\s*", "", val)).strip()
    return [i for i in items if i["a"]]


def parse_practice(blocks: list[dict], default_title: str) -> list[dict]:
    items: list[dict] = []
    cur = None
    mode = "problem"
    for kind, val in _md_parts(blocks):
        if kind == "head":
            if re.match(r"^정답", val):
                if cur is None:
                    cur = {"title": default_title, "problem": [], "answer": []}
                    items.append(cur)
                mode = "answer"
                continue
            if re.match(r"^문제", val) or cur is None or mode == "answer":
                new_title = re.sub(r"^문제\s*[A-Z]?\s*[:：]?\s*", "", val) or default_title
                if cur is not None and cur.get("implicit") and mode == "problem":
                    cur["title"] = new_title          # 제목 앞 안내문은 같은 문제의 설명으로
                    cur.pop("implicit")
                    continue
                cur = {"title": new_title, "problem": [], "answer": []}
                items.append(cur)
                mode = "problem"
                continue
            cur[mode].append({"t": "md", "s": f"#### {val}"})
            continue
        if cur is None:
            cur = {"title": default_title, "problem": [], "answer": [], "implicit": True}
            items.append(cur)
        cur[mode].append({"t": kind, "s": val})
    for i in items:
        i.pop("implicit", None)
    return [i for i in items if i["problem"] or i["answer"]]


# ── 실행 ─────────────────────────────────────────────────────────
def main(argv: list[str]) -> None:
    if len(argv) != 2:
        print(__doc__)
        sys.exit(1)
    sys.path.insert(0, str(ROOT))
    from app.course_scope import CONCEPTS

    by_key = {(c["week"], c["notebook"][:2]): c for c in CONCEPTS}
    lessons = []
    for week, folder in ((1, Path(argv[0])), (2, Path(argv[1]))):
        for nb in sorted(folder.glob("*.ipynb")):
            no = nb.stem[:2]
            concept = by_key.get((week, no))
            if not concept:
                print(f"  건너뜀 (수업 개념 목록에 없음): {nb.name}")
                continue
            data = parse_notebook(nb)
            lessons.append({"id": concept["id"], "week": week, "no": no, "file": nb.name, **data})
            n_ex = sum(len(s.get("items", [])) for s in data["sections"] if s["kind"] == "exercise")
            n_pr = sum(len(s.get("items", [])) for s in data["sections"] if s["kind"] == "practice")
            n_sc = sum(len(s.get("items", [])) for s in data["sections"] if s["kind"] == "selfcheck")
            print(f"  {concept['id']} {nb.name}: 섹션 {len(data['sections'])}, 직접 해보기 {n_ex}, 풀어보기 {n_pr}, Self-check {n_sc}")
    missing = {c["id"] for c in CONCEPTS} - {l["id"] for l in lessons}
    if missing:
        print(f"  주의: 노트북을 찾지 못한 개념 {sorted(missing)}")
    OUT.write_text(json.dumps({"lessons": lessons}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"저장: {OUT} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main(sys.argv[1:])
