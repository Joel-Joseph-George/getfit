/* global document, localStorage, matchMedia */
// Runs before anything is drawn, so someone who chose Light on a dark phone (or the other way
// round) never sees the wrong one first. The app does the same once it has loaded
// (src/theme/theme.ts); a test keeps the two alike.
(function () {
  var theme;
  try {
    theme = localStorage.getItem("gritleaf-theme");
  } catch {
    // Storage is blocked: follow the phone.
  }
  if (theme !== "light" && theme !== "dark")
    theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    .setAttribute("content", theme === "dark" ? "#0b0b0c" : "#f6f5f0");
})();
