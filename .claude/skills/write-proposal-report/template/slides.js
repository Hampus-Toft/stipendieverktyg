/* Slide deck navigation. SOURCE OF TRUTH: .claude/skills/write-proposal-report/template/slides.js. */
(function () {
  var deck = document.getElementById("deck");
  var slides = Array.prototype.slice.call(document.querySelectorAll(".slide"));
  var pager = document.getElementById("pager");
  function current() {
    var y = deck.scrollTop, best = 0;
    slides.forEach(function (s, i) { if (s.offsetTop - 10 <= y) best = i; });
    return best;
  }
  function go(i) { i = Math.max(0, Math.min(slides.length - 1, i)); deck.scrollTo({ top: slides[i].offsetTop, behavior: "smooth" }); }
  function show() { pager.textContent = (current() + 1) + " / " + slides.length; }
  document.addEventListener("keydown", function (e) {
    if (e.target.closest && e.target.closest("button, input, textarea, select, a")) return;
    if (["ArrowDown", "ArrowRight", "PageDown", " "].indexOf(e.key) >= 0) { e.preventDefault(); go(current() + 1); }
    if (["ArrowUp", "ArrowLeft", "PageUp"].indexOf(e.key) >= 0) { e.preventDefault(); go(current() - 1); }
  });
  deck.addEventListener("scroll", show);
  show();
})();
