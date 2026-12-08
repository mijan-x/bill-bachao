// Runs before the page paints, so a saved theme or language shows without a flash.
// Theme: saved choice, else the device setting. Language: saved choice, else the browser language.
(function () {
  var d = document.documentElement, t = null, l = null;
  try { t = localStorage.getItem("bb-theme"); l = localStorage.getItem("bb-lang"); } catch (e) { /* storage blocked */ }
  if (t !== "dark" && t !== "light") t = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  if (l !== "bn" && l !== "en") l = (navigator.language || "").toLowerCase().indexOf("bn") === 0 ? "bn" : "en";
  d.setAttribute("data-theme", t);
  d.lang = l;
})();
