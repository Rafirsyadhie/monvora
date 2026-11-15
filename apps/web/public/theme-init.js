// Runs synchronously before first paint. Kept tiny and dependency-free.
// Must stay in sync with THEME_STORAGE_KEY in src/lib/theme.ts.
(function () {
  var preference = 'system';
  try {
    preference = localStorage.getItem('monvora.theme') || 'system';
  } catch {
    // Storage blocked (private mode, policy): fall back to the system theme.
  }
  var dark =
    preference === 'dark' ||
    (preference !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
