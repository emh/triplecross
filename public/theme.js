(() => {
  const key = 'triple-cross.theme';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  let preference;
  let toggle;

  function loadPreference() {
    try { preference = localStorage.getItem(key); } catch { /* Use the in-memory choice. */ }
  }

  function applyTheme() {
    const dark = preference === 'dark' || (preference !== 'light' && system.matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    themeColor.content = dark ? '#17191d' : '#ffffff';
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(dark));
      toggle.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    }
  }

  loadPreference();
  applyTheme();
  system.addEventListener('change', applyTheme);
  window.addEventListener('pageshow', () => { loadPreference(); applyTheme(); });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) {
      loadPreference();
      applyTheme();
    }
  });

  document.addEventListener('DOMContentLoaded', () => {
    toggle = document.getElementById('themeToggle');
    if (!toggle) return;
    applyTheme();
    toggle.addEventListener('click', () => {
      preference = root.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(key, preference); } catch { /* The toggle still works in this tab. */ }
      applyTheme();
    });
  });
})();
