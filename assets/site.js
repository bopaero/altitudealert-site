// AltitudeAlert site: click-to-load videos, counting link clicks, and the support form. The simulator on the home page is in sim.js.
(function () {
  "use strict";

  // ---- Videos: load YouTube only when someone asks to play ----
  document.querySelectorAll("a[data-yt]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      var f = document.createElement("iframe");
      f.src = "https://www.youtube-nocookie.com/embed/" + a.dataset.yt + "?autoplay=1&rel=0";
      f.title = a.querySelector(".play").textContent;
      f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      f.allowFullscreen = true;
      a.replaceChildren(f);
      a.removeAttribute("href");
    });
  });
})();

// ---- Counting link clicks for the daily report (worker/report) ----
// Sends only which link and which part of the site. No cookie, nothing stored, nothing about the visitor.
// Off while "reportEndpoint" in data/app.json is empty.
(function () {
  "use strict";
  var endpoint = document.currentScript && document.currentScript.dataset.report;
  if (!endpoint || !navigator.sendBeacon) return;

  // The part of the site, in the words the Worker knows (PLACES in worker/report/lib.js).
  var first = location.pathname.split("/")[1].replace(/\.html$/, "");
  var page = { "": "home", index: "home", about: "about", guide: "guide", "how-to-and-support": "support", contact: "contact", eula: "legal", privacy: "legal" }[first] || "other";
  // sendBeacon still arrives when the click leaves the page, and never delays the link.
  function send(what, place) { navigator.sendBeacon(endpoint + "/c", JSON.stringify({ what: what, place: place })); }

  function clicked(e) {
    if (e.type === "auxclick" && e.button !== 1) return; // the middle button opens a new tab; the right one only a menu
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    var what = a.hostname === "apps.apple.com" && /id1458647184/.test(a.pathname) ? "store"
      : /^(www\.)?bopaero\.com$/.test(a.hostname) ? "bopaero" : null;
    if (what) send(what, a.closest("body > footer") ? "footer" : a.closest("body > header") ? "header" : page);
  }
  document.addEventListener("click", clicked);
  document.addEventListener("auxclick", clicked);

  // Arrived from Facebook: Facebook adds "fbclid" to its links, or the browser says where the visitor came from.
  // Reloading or going back to the page doesn't count again.
  var nav = performance.getEntriesByType("navigation")[0];
  if ((!nav || nav.type === "navigate") &&
      (/[?&]fbclid=/.test(location.search) || /^https?:\/\/([^/]+\.)?facebook\.com\//.test(document.referrer))) send("fbvisit", page);
})();

// ---- Contact / support form ----
(function () {
  "use strict";
  var form = document.getElementById("support-form");
  if (!form) return;

  var errorsBox = document.getElementById("form-errors");
  var status = document.getElementById("form-status");
  var sendBtn = document.getElementById("send");
  var messageLabel = document.getElementById("message-label");
  var LABELS = {
    Problem: "What's happening?",
    Question: "Your question",
    Subscription: "What do you need help with?",
    Suggestion: "Your idea"
  };
  var NAMES = {
    device: "Device", model: "Model", os: "iOS or iPadOS version", appVersion: "AltitudeAlert version",
    subject: "Summary", message: "Details", name: "Name", email: "Email", email2: "Confirm email"
  };

  function topic() { return form.querySelector("input[name=topic]:checked").value; }

  function applyTopic() {
    var t = topic();
    form.classList.toggle("is-not-problem", t !== "Problem");
    messageLabel.textContent = LABELS[t];
    form.querySelectorAll("[data-required-for]").forEach(function (el) {
      el.required = el.dataset.requiredFor === t;
    });
  }
  form.querySelectorAll("input[name=topic]").forEach(function (r) { r.addEventListener("change", applyTopic); });
  applyTopic();

  function validate() {
    var problems = [];
    form.querySelectorAll("[aria-invalid]").forEach(function (el) { el.removeAttribute("aria-invalid"); });
    form.querySelectorAll("input, select, textarea").forEach(function (el) {
      if (el.required && !el.value.trim()) problems.push([el, NAMES[el.name] + " is required."]);
    });
    var email = form.email.value.trim(), email2 = form.email2.value.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.push([form.email, "Email doesn't look like a complete address."]);
    else if (email && email2 && email.toLowerCase() !== email2.toLowerCase()) problems.push([form.email2, "The two email addresses don't match."]);
    problems.forEach(function (p) { p[0].setAttribute("aria-invalid", "true"); });
    if (problems.length) {
      errorsBox.innerHTML = "<strong>Please fix " + (problems.length === 1 ? "this" : "these") + " before sending:</strong><ul>" +
        problems.map(function (p) { return '<li><a href="#' + p[0].id + '">' + p[1] + "</a></li>"; }).join("") + "</ul>";
      errorsBox.hidden = false;
      errorsBox.focus && errorsBox.setAttribute("tabindex", "-1");
      errorsBox.focus();
      return false;
    }
    errorsBox.hidden = true;
    return true;
  }

  function payload() {
    var d = {};
    ["device", "model", "os", "appVersion", "altRef", "externalGps", "subject", "message", "steps", "name", "email", "website"].forEach(function (k) {
      d[k] = (form[k] && form[k].value || "").trim();
    });
    d.topic = topic();
    d.page = location.href;
    return d;
  }

  function mailtoFor(d) {
    var lines = [
      "Topic: " + d.topic,
      "Device: " + [d.device, d.model].filter(Boolean).join(", "),
      "iOS/iPadOS: " + d.os,
      "AltitudeAlert: " + d.appVersion,
      d.altRef ? "Altitude reference: " + d.altRef : "",
      d.externalGps ? "External GPS: " + d.externalGps : "",
      "",
      d.message,
      d.steps ? "\nWhat I was doing:\n" + d.steps : "",
      "",
      d.name
    ].filter(function (l, i) { return l !== "" || i === 6 || i === 9; });
    return "mailto:" + form.dataset.to + "?subject=" + encodeURIComponent("AltitudeAlert " + d.topic.toLowerCase() + ": " + d.subject) +
      "&body=" + encodeURIComponent(lines.join("\n"));
  }

  function done(d) {
    form.querySelectorAll("fieldset, .form-actions").forEach(function (el) { el.hidden = true; });
    status.className = "form-status ok";
    status.innerHTML = "<strong>Thanks, " + escapeHtml(d.name.split(" ")[0]) + ". Your message is in.</strong> I'll reply to " + escapeHtml(d.email) + ".";
    status.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  function escapeHtml(s) { return s.replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }

  function fallback(d, reason) {
    status.className = "form-status";
    status.innerHTML = reason + ' <a class="btn btn-quiet" href="' + mailtoFor(d) + '">Send it by email instead</a>';
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!validate()) return;
    var d = payload();
    if (d.website) { done(d); return; }  // spam trap: pretend success
    var endpoint = form.dataset.endpoint;
    if (!endpoint) {
      location.href = mailtoFor(d);
      status.className = "form-status";
      status.textContent = "Your mail app should open with your message filled in. Press Send there to deliver it.";
      return;
    }
    sendBtn.disabled = true;
    sendBtn.textContent = "Sending…";
    fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (res.ok && res.j.ok) { done(d); return; }
        fallback(d, res.j.error || "Your message couldn't be sent right now.");
      })
      .catch(function () { fallback(d, "Your message couldn't be sent. Check your connection and try again, or"); })
      .finally(function () { sendBtn.disabled = false; sendBtn.textContent = "Send message"; });
  });
})();
