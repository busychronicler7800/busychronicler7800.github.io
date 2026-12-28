/* =========================================================
   GLOBAL THEME CONTROLLER (DECOUPLED PUBLIC/PRIVATE MODULE)
   - Controls document.documentElement.dataset.theme ("dark" | "light")
   - Persists selection in localStorage ("bc_theme", default: "dark")
   - Broadcasts "bc-theme-change" CustomEvent for loose coupling
     across PUBLIC HUB (Anatomy/Archive/Bio/Footprints) & PRIVATE APP (Report/Ledger)
   ========================================================= */
(function (root) {
  "use strict";

  const STORAGE_KEY = "bc_theme_v2";
  const LEGACY_STORAGE_KEY = "bc_theme";
  const VALID_THEMES = { dark: true, light: true };

  function readStoredTheme() {
    try {
      if (root.localStorage.getItem(LEGACY_STORAGE_KEY) !== null) {
        root.localStorage.removeItem(LEGACY_STORAGE_KEY);
      }
      const saved = root.localStorage.getItem(STORAGE_KEY);
      if (saved && VALID_THEMES[saved]) return saved;
    } catch (_) {}
    return "dark";
  }

  function getTheme() {
    const current = document.documentElement.dataset.theme;
    return current && VALID_THEMES[current] ? current : readStoredTheme();
  }

  function syncThemeControls(theme) {
    const isLight = theme === "light";
    const buttons = document.querySelectorAll("[data-theme-toggle]");
    buttons.forEach((btn) => {
      btn.textContent = isLight ? "LIGHT" : "DARK";
      btn.setAttribute("aria-pressed", isLight ? "true" : "false");
      btn.setAttribute("title", isLight ? "다크모드로 전환" : "화이트모드로 전환");
      btn.classList.toggle("is-light", isLight);
    });

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", isLight ? "#f6f6f6" : "#000000");
    }
  }

  function setTheme(theme, options) {
    const next = VALID_THEMES[theme] ? theme : "dark";
    const opts = options || {};
    document.documentElement.dataset.theme = next;

    if (opts.persist !== false) {
      try {
        root.localStorage.setItem(STORAGE_KEY, next);
      } catch (_) {}
    }

    syncThemeControls(next);

    if (opts.emit !== false) {
      try {
        root.dispatchEvent(new CustomEvent("bc-theme-change", { detail: { theme: next } }));
      } catch (_) {}
    }
    return next;
  }

  function toggleTheme() {
    return setTheme(getTheme() === "light" ? "dark" : "light");
  }

  root.BCTheme = {
    STORAGE_KEY,
    get: getTheme,
    set: setTheme,
    toggle: toggleTheme,
    sync: () => syncThemeControls(getTheme()),
  };

  // Sync UI state as soon as DOM is ready (FOUC prevention script already set dataset.theme)
  document.documentElement.dataset.theme = getTheme();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => syncThemeControls(getTheme()), { once: true });
  } else {
    syncThemeControls(getTheme());
  }

  // Keep multiple open tabs synchronized
  root.addEventListener("storage", (ev) => {
    if (ev.key === STORAGE_KEY && ev.newValue && VALID_THEMES[ev.newValue]) {
      setTheme(ev.newValue, { persist: false, emit: true });
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
