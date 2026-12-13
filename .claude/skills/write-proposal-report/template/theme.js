/* Stipendieverktyg report theme toggle. SOURCE OF TRUTH: .claude/skills/write-proposal-report/template/theme.js.
   Runs in <head> so the page never flashes the wrong theme. Follows the device setting until the
   reader presses the button; the choice is then remembered for every report on this device. */
(function () {
  var KEY = "stipendieverktyg-report-theme";
  var root = document.documentElement;
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* storage blocked: follow the device */ }
  if (saved === "light" || saved === "dark") root.setAttribute("data-theme", saved);
  function isDark() {
    var t = root.getAttribute("data-theme");
    return t ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  function paint(btn) {
    var dark = isDark();
    btn.innerHTML = '<span class="ico" aria-hidden="true">' + (dark ? "☀" : "☾") + "</span>" + (dark ? "Light" : "Dark");
    btn.setAttribute("aria-pressed", String(dark));
    btn.title = dark ? "Switch to light mode" : "Switch to dark mode";
  }
  document.addEventListener("DOMContentLoaded", function () {
    var btn = document.createElement("button");
    btn.type = "button"; btn.className = "theme-toggle"; btn.setAttribute("aria-label", "Dark mode");
    btn.addEventListener("click", function () {
      var next = isDark() ? "light" : "dark";
      root.setAttribute("data-theme", next);
      try { localStorage.setItem(KEY, next); } catch (e) { /* not remembered, still switches */ }
      paint(btn);
    });
    paint(btn);
    document.body.appendChild(btn);
  });
})();
