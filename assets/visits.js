// Counting page visits for the weekly website report (worker/weekly). Its own file, so a fault here can't touch site.js.
// Sends: which page, phone or computer, how far down the visit went (in quarters), in which tenth of the page clicks
// landed, and whether the simulator, a video or the contact form was used. No cookie, nothing stored on the device, no
// number that tells one visitor from another, nothing anyone types. The Worker keeps only daily totals.
// build.py puts this on the pages only while "visitEndpoint" in data/app.json is filled in.
(function () {
  "use strict";
  var endpoint = document.currentScript && document.currentScript.dataset.visits;
  if (!endpoint || !navigator.sendBeacon) return;

  var first = true;        // the first message of a page visit counts the visit; later ones only add what happened since
  var seen = {}, news = [], spots = [];
  function once(name) { if (!seen[name]) { seen[name] = true; news.push(name); } }

  // ---- How far down ----
  function depth() {
    var d = document.documentElement, room = d.scrollHeight - innerHeight;
    var part = room < 40 ? 100 : Math.round(scrollY / room * 100); // a page that fits the screen is seen whole
    [25, 50, 75, 100].forEach(function (m) { if (part >= m - 1) once("scroll_" + m); });
  }
  addEventListener("scroll", depth, { passive: true });

  // ---- Clicks: only the tenth of the page, 0 at the top to 9 at the foot ----
  document.addEventListener("click", function (e) {
    if (!e.detail && !e.isTrusted) return;
    var t = e.target.closest ? e.target : document.body;
    if (e.pageY > 0 && spots.length < 50) spots.push(Math.min(9, Math.floor(e.pageY / document.documentElement.scrollHeight * 10)));
    if (t.closest("#sim button, #sim-tape")) once("sim");
    if (t.closest("a[data-yt]")) once("video");
  }, true);

  // ---- The contact form: started, and sent. Never what is in it. ----
  var form = document.getElementById("support-form"), status = document.getElementById("form-status");
  if (form && status) {
    form.addEventListener("input", function () { once("form_started"); });
    new MutationObserver(function () { if (status.classList.contains("ok")) once("form_sent"); })
      .observe(status, { attributes: true, attributeFilter: ["class"] });
  }

  // ---- Sending, when the page is left or put in the background. This never delays a link. ----
  function send() {
    depth();
    if (!first && !news.length && !spots.length) return;
    var body = { path: location.pathname, view: innerWidth <= 900 ? "phone" : "desktop", first: first, did: news, spots: spots };
    if (navigator.webdriver) body.robot = true;
    if (document.querySelector("[data-missing]")) body.path = "missing";
    if (navigator.sendBeacon(endpoint + "/v", JSON.stringify(body))) { first = false; news = []; spots = []; }
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") send(); });
  addEventListener("pagehide", send);
})();
