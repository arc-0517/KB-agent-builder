// 서버 호출 — 일반 JSON 요청과 스트리밍(SSE) 요청.

export async function api(path, { method = "GET", body } = {}) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(path, opts);
  } catch {
    throw new Error("앱 서버에 연결하지 못했습니다. 실행 창(검은 창)이 켜져 있는지 확인해 주세요.");
  }
  let data = null;
  try { data = await res.json(); } catch { /* 본문 없음 */ }
  if (!res.ok) {
    const detail = data && data.detail;
    throw new Error(typeof detail === "string" ? detail : `요청이 실패했습니다 (${res.status})`);
  }
  return data;
}

// POST로 보내고 "data: {...}\n\n" 줄을 하나씩 onEvent로 넘깁니다.
export async function stream(path, body, onEvent, signal) {
  let res;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal,
    });
  } catch (e) {
    if (e.name === "AbortError") return;
    throw new Error("앱 서버에 연결하지 못했습니다. 실행 창(검은 창)이 켜져 있는지 확인해 주세요.");
  }
  if (!res.ok || !res.body) {
    let msg = `요청이 실패했습니다 (${res.status})`;
    try { const d = await res.json(); if (typeof d.detail === "string") msg = d.detail; } catch { /* 무시 */ }
    throw new Error(msg);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const data = chunk.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
        if (!data) continue;
        let ev;
        try { ev = JSON.parse(data); } catch { continue; }
        if (ev.type !== "ping") onEvent(ev);
      }
    }
  } catch (e) {
    if (e.name === "AbortError") return;
    throw new Error("응답을 받는 중에 연결이 끊겼습니다.");
  }
}
