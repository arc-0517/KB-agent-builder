// 앱 전체가 함께 쓰는 값과 동작 (화면끼리 순환 import를 피하려고 여기 모읍니다).
export const app = {
  settings: null,     // /api/settings
  projects: [],       // 사이드바 목록
  scope: null,        // 수업 개념
  hooks: {
    refreshProjects: async () => {},
    openSettings: () => {},
    renderSidebar: () => {},
  },
};

export function hasKey() {
  const st = app.settings;
  return !!(st && st.has_key && st.has_key[st.provider]);
}

export function providerLabel(p) {
  const st = app.settings;
  return (st && st.providers && st.providers[p || st.provider] && st.providers[p || st.provider].label) || p || "";
}

export function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = hash;
}
