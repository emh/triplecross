(() => {
  const key = 'triple-cross.theme';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  let preference = 'system';
  const nextMode = { system: 'light', light: 'dark', dark: 'system' };
  let toggle;

  function loadPreference() {
    try {
      const saved = localStorage.getItem(key);
      preference = saved === 'light' || saved === 'dark' ? saved : 'system';
    } catch { /* Use the in-memory choice. */ }
  }

  function applyTheme() {
    const dark = preference === 'dark' || (preference === 'system' && system.matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    root.dataset.themeMode = preference;
    themeColor.content = dark ? '#17191d' : '#ffffff';
    if (toggle) {
      const label = preference[0].toUpperCase() + preference.slice(1) + ' theme. Switch to ' + nextMode[preference] + ' theme.';
      toggle.title = label;
      toggle.setAttribute('aria-label', label);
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
      preference = nextMode[preference];
      try { localStorage.setItem(key, preference); } catch { /* The choice still applies in this tab. */ }
      applyTheme();
    });
  });
})();
