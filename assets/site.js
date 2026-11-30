/* TeleKai AI — small progressive enhancements */
(function () {
  // Lightbox for gallery images
  var dlg = document.createElement("dialog");
  dlg.className = "lightbox";
  dlg.setAttribute("aria-label", "Image viewer");
  dlg.innerHTML = '<button type="button" aria-label="Close">&times;</button><img alt="">';
  var canDialog = typeof dlg.showModal === "function";
  if (canDialog) {
    document.body.appendChild(dlg);
    var big = dlg.querySelector("img");
    dlg.addEventListener("click", function (e) { if (e.target !== big) dlg.close(); });
    document.addEventListener("click", function (e) {
      var a = e.target.closest ? e.target.closest("a.zoom") : null;
      if (!a) return;
      e.preventDefault();
      big.src = a.getAttribute("href");
      big.alt = (a.querySelector("img") || {}).alt || "";
      dlg.showModal();
    });
  }
  // Contact form: composes an email in the visitor's own mail app
  document.addEventListener("submit", function (e) {
    var f = e.target;
    if (!f.matches || !f.matches("form[data-mailto]")) return;
    e.preventDefault();
    var v = function (n) { return (f.elements[n] && f.elements[n].value || "").trim(); };
    var subject = "Project enquiry" + (v("company") ? " from " + v("company") : v("name") ? " from " + v("name") : "");
    var body = v("message") + "\n\n" + [v("name"), v("company"), v("email")].filter(Boolean).join("\n");
    var href = "mailto:" + f.getAttribute("data-mailto") + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    var out = f.querySelector("[data-form-status]");
    if (out) out.textContent = "Your email app should open with the message ready to send. If it does not, write to " + f.getAttribute("data-mailto") + ".";
    window.location.href = href;
  });
  // Pause other videos when one starts
  document.addEventListener("play", function (e) {
    if (e.target.tagName !== "VIDEO" || e.target.muted) return;
    document.querySelectorAll("video").forEach(function (v) { if (v !== e.target && !v.muted) v.pause(); });
  }, true);
})();
// Work page: jump to a service section
document.addEventListener("click", function (e) {
  var b = e.target.closest ? e.target.closest("[data-jump]") : null;
  if (!b) return;
  var t = document.getElementById(b.getAttribute("data-jump"));
  if (t) t.scrollIntoView({ behavior: "smooth", block: "start" });
});
// Contact page: the Tele-Talk panel is driven by assets/tele-talk.js (shared with the standalone demo).
// Reveal on scroll
(function () {
  var els = [].slice.call(document.querySelectorAll(".rv"));
  if (!els.length) return;
  if (!("IntersectionObserver" in window)) { els.forEach(function (el) { el.classList.add("in"); }); return; }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  els.forEach(function (el) {
    var sibs = [].slice.call(el.parentNode.children).filter(function (c) { return c.classList.contains("rv"); });
    el.style.setProperty("--d", Math.min(sibs.indexOf(el), 6));
    io.observe(el);
  });
})();
// Services: pick a service (hover, click or arrow keys)
(function () {
  var box = document.querySelector("[data-tabs]");
  if (!box) return;
  var tabs = [].slice.call(box.querySelectorAll('[role="tab"]'));
  var panels = [].slice.call(box.querySelectorAll('[role="tabpanel"]'));
  var timer = null, paused = false, cur = 0;
  function pick(i, focus) {
    cur = (i + tabs.length) % tabs.length;
    tabs.forEach(function (t, k) { t.setAttribute("aria-selected", k === cur ? "true" : "false"); t.tabIndex = k === cur ? 0 : -1; });
    panels.forEach(function (p, k) { p.classList.toggle("is-on", k === cur); });
    if (focus) tabs[cur].focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("mouseenter", function () { pick(i); });
    t.addEventListener("click", function () { pick(i); });
    t.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); pick(cur + 1, true); }
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); pick(cur - 1, true); }
    });
  });
  // gentle auto-advance until the visitor interacts
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function stop() { paused = true; if (timer) clearInterval(timer); }
  box.addEventListener("mouseenter", stop); box.addEventListener("focusin", stop); box.addEventListener("touchstart", stop, { passive: true });
  if (!reduce) timer = setInterval(function () { if (!paused && box.offsetParent !== null && window.innerWidth > 880) pick(cur + 1); }, 4200);
})();

