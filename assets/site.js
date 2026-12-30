// AltitudeAlert site: flight screen demo in the hero, click-to-load videos, and the support form.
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

  // ---- Flight screen demo (version 4) ----
  // A small copy of the app's ADVANCED screen: the selected altitude, the altitude on a tape, and the alerts on the way.
  // The numbers are the ones the app starts with, and the sounds are the app's own.
  var demo = document.getElementById("selector-demo");
  if (!demo) return;

  var MARGIN = 900;      // Altitude alert: the first chime, this far before
  var CLOSE = 200;       // the second chime
  var DEVIATION = 200;   // Deviation alert: this far off after reaching it
  var MAX = 17900, MIN = 0;
  var SCALE = 0.16;      // tape: pixels for one foot
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var $ = function (id) { return document.getElementById(id); };
  var readout = $("sel-readout"), box = $("sel-box"), now = $("now"), curEl = $("cur-alt"), canvas = $("tape");
  var callout = $("callout"), flyBtn = $("fly"), driftBtn = $("drift"), soundBox = $("sound");

  // sel = selected altitude, cur = altitude now, reached = has been at sel, off = drifted past the margin,
  // first and second = which chimes have sounded, raf = the running animation
  var sel = 6000, cur = 3000, reached = false, off = false, first = false, second = false, raf = null;
  var fmt = function (n) { return Math.round(n).toLocaleString("en-US"); };

  // The tape: a line every 100 ft, a number every 500 ft, and the magenta marker at the selected altitude
  function drawTape() {
    var w = canvas.clientWidth, h = canvas.clientHeight, r = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
    var c = canvas.getContext("2d"), span = h / 2 / SCALE;
    c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h);
    c.strokeStyle = c.fillStyle = "#fff"; c.lineWidth = 1.5; c.font = "14px B612, sans-serif"; c.textBaseline = "middle";
    for (var a = Math.max(0, Math.ceil((cur - span) / 100) * 100); a <= cur + span; a += 100) {
      var y = h / 2 - (a - cur) * SCALE, big = a % 500 === 0;
      c.beginPath(); c.moveTo(10, y); c.lineTo(big ? 24 : 17, y); c.stroke();
      if (big) c.fillText(fmt(a), 32, y);
    }
    // off the tape, the marker waits at the edge
    var m = Math.max(12, Math.min(h - 12, h / 2 - (sel - cur) * SCALE));
    c.fillStyle = "#ff8cff"; c.beginPath(); c.moveTo(0, m - 11); c.lineTo(12, m); c.lineTo(0, m + 11); c.fill();
  }

  function render() {
    var d = Math.abs(sel - cur);
    readout.textContent = fmt(sel);
    curEl.textContent = fmt(Math.round(cur / 10) * 10);          // to the nearest 10 ft, as in the app
    box.classList.toggle("there", reached);
    now.className = "now" + (off ? " off" : reached && d <= 100 ? " on" : !reached && d <= MARGIN ? " near" : "");
    drawTape();
  }

  // Sound is opt-in and only ever follows a button press.
  var sounds = {};
  function play(name, words) {
    if (!soundBox.checked) return;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    function talk() {
      if (!words || !("speechSynthesis" in window)) return;
      var u = new SpeechSynthesisUtterance(words); u.lang = "en-US";
      if (name === "warning") { u.rate = 1.2; u.pitch = 1.35; }  // more urgent, as in the app
      speechSynthesis.speak(u);
    }
    if (!name) { talk(); return; }
    var s = sounds[name] = sounds[name] || new Audio(soundBase + name + ".wav");
    s.currentTime = 0; s.onended = talk; s.play().catch(talk);
  }
  // beside this script, wherever the site is served from
  var soundBase = (document.querySelector('script[src*="site.js"]').src.replace(/site\.js.*$/, "")) + "sounds/";

  function say(html) { callout.innerHTML = html; }
  function flash() { box.classList.remove("flash"); if (!reduced) { void box.offsetWidth; box.classList.add("flash"); } }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = null; }

  // Moves the altitude to `target` at `rate` ft a second, and calls onStep on the way
  function animateTo(target, rate, onStep, onDone) {
    stop();
    if (reduced) { cur = target; onStep(); render(); onDone(); return; }
    var last = performance.now();
    function tick(t) {
      var dt = Math.min(0.05, (t - last) / 1000), dir = Math.sign(target - cur), next = cur + dir * rate * dt; last = t;
      cur = dir > 0 ? Math.min(next, target) : Math.max(next, target);
      onStep(); render();
      if (cur === target) { raf = null; onDone(); } else { raf = requestAnimationFrame(tick); }
    }
    raf = requestAnimationFrame(tick);
  }

  function reach() {
    reached = true; off = false; box.classList.remove("flash");
    play(null, "Altitude acquired");
    say("<q>Altitude acquired.</q> Now it watches for drift.");
    flyBtn.hidden = true; flyBtn.disabled = false; driftBtn.hidden = false; render();
  }

  function fly() {
    if (sel === cur) { reach(); return; }
    driftBtn.hidden = true; flyBtn.hidden = false; flyBtn.disabled = true;
    var gone = Math.abs(sel - cur);
    first = gone <= MARGIN; second = gone <= CLOSE;              // already inside: no chime for that one
    say((sel > cur ? "Climbing" : "Descending") + " to " + fmt(sel) + " ft…");
    animateTo(sel, 700, function () {
      var d = Math.abs(sel - cur);
      if (!first && d <= MARGIN) { first = true; flash(); play("chime"); say("Chime: " + MARGIN + " ft to go."); }
      if (!second && d <= CLOSE) { second = true; play("chime"); say("Second chime: " + CLOSE + " ft to go."); }
    }, reach);
  }

  function drift() {
    driftBtn.hidden = true; flyBtn.hidden = false; flyBtn.disabled = true; flyBtn.textContent = "Back to altitude";
    var high = sel < 600 || sel % 200 === 0, target = sel + (high ? 260 : -260);
    say("You're looking at a chart, and the altitude slips…");
    animateTo(target, 90, function () {
      if (!off && Math.abs(cur - sel) >= DEVIATION) {
        off = true;
        play("warning", "Altitude! Altitude! " + (high ? "Descend!" : "Climb!"));
        say("Warning tones, then <q>Altitude! Altitude! " + (high ? "Descend!" : "Climb!") + "</q>");
      }
    }, function () { flyBtn.disabled = false; });
  }

  // back from a drift: the amber stays until 50 ft inside the margin
  function back() {
    driftBtn.hidden = true; flyBtn.disabled = true;
    animateTo(sel, 160, function () { if (Math.abs(cur - sel) <= DEVIATION - 50) off = false; }, function () {
      flyBtn.textContent = "Fly to altitude"; flyBtn.disabled = false; flyBtn.hidden = true; driftBtn.hidden = false;
      say("Back on altitude."); render();
    });
  }

  demo.querySelectorAll(".key[data-step]").forEach(function (b) {
    b.addEventListener("click", function () {
      var was = sel, moving = !!raf;
      sel = Math.max(MIN, Math.min(MAX, sel + Number(b.dataset.step)));
      if (sel === was) return;
      reached = false; off = false; box.classList.remove("flash");
      flyBtn.textContent = "Fly to altitude"; flyBtn.hidden = false; flyBtn.disabled = false; driftBtn.hidden = true;
      render();
      if (moving) { fly(); return; }                             // a new clearance on the way
      say("Selected " + fmt(sel) + " ft. Now fly to it.");
    });
  });
  flyBtn.addEventListener("click", function () { if (reached) back(); else fly(); });
  driftBtn.addEventListener("click", drift);
  window.addEventListener("resize", drawTape);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawTape);
  render();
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
