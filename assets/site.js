// AltitudeAlert site: hero selector demo + click-to-load videos.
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

  // ---- Selector demo ----
  var demo = document.getElementById("selector-demo");
  if (!demo) return;

  var MARGIN = 1000;     // alert this far before the selected altitude
  var DEVIATION = 200;   // Check Altitude beyond this
  var MAX = 45900, MIN = 0;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var readout = document.getElementById("sel-readout");
  var curEl = document.getElementById("cur-alt");
  var ann = document.getElementById("annunciator");
  var callout = document.getElementById("callout");
  var flyBtn = document.getElementById("fly");
  var driftBtn = document.getElementById("drift");
  var soundBox = document.getElementById("sound");

  var sel = 9000, cur = 5000, raf = null, alerted = false, captured = false;
  var fmt = function (n) { return Math.round(n).toLocaleString("en-US"); };

  function render() {
    readout.textContent = fmt(sel);
    curEl.textContent = fmt(cur);
  }

  function light(on, flash) {
    ann.classList.toggle("lit", on);
    ann.classList.remove("flash");
    if (on && flash && !reduced) { void ann.offsetWidth; ann.classList.add("flash"); }
  }

  // Sound is opt-in and only ever follows a button press.
  var ctx = null;
  function chime() {
    if (!soundBox.checked) return;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      [880, 660].forEach(function (hz, i) {
        var o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.28;
        o.frequency.value = hz; o.type = "sine";
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.55);
      });
    } catch (e) { /* no audio available */ }
  }
  function say(text) {
    if (!soundBox.checked || !("speechSynthesis" in window)) return;
    var u = new SpeechSynthesisUtterance(text); u.rate = 1.05;
    setTimeout(function () { speechSynthesis.speak(u); }, 550);
  }

  function setCallout(html) { callout.innerHTML = html; }

  function stop() { if (raf) cancelAnimationFrame(raf); raf = null; }

  function animateTo(target, rate, onStep, onDone) {
    stop();
    if (reduced) { cur = target; onStep(); render(); onDone(); return; }
    var last = performance.now();
    function tick(now) {
      var dt = Math.min(0.05, (now - last) / 1000); last = now;
      var dir = Math.sign(target - cur), next = cur + dir * rate * dt;
      cur = (dir > 0 ? Math.min(next, target) : Math.max(next, target));
      onStep(); render();
      if (cur === target) { raf = null; onDone(); } else { raf = requestAnimationFrame(tick); }
    }
    raf = requestAnimationFrame(tick);
  }

  function fly() {
    if (sel === cur) { setCallout("You're already at " + fmt(sel) + " feet. Dial in a new altitude."); return; }
    captured = false;
    alerted = Math.abs(sel - cur) <= MARGIN;  // starting inside the margin: no approach alert
    light(false);
    driftBtn.hidden = true;
    flyBtn.disabled = true;
    var climbing = sel > cur;
    setCallout((climbing ? "Climbing" : "Descending") + " to " + fmt(sel) + " feet…");
    animateTo(sel, 1400, function () {
      if (!alerted && Math.abs(sel - cur) <= MARGIN) {
        alerted = true;
        light(true, true);
        chime();
        setCallout("Approaching: chime at " + fmt(MARGIN) + " feet to go.");
      }
    }, function () {
      captured = true;
      light(false);
      chime(); say("Altitude acquired");
      setCallout("<q>Altitude acquired.</q> Level at " + fmt(sel) + " feet.");
      flyBtn.disabled = false;
      driftBtn.hidden = false;
    });
  }

  function drift() {
    driftBtn.hidden = true;
    flyBtn.disabled = true;
    var target = sel + 300 <= MAX ? sel + 300 : sel - 300;
    var warned = false;
    setCallout("Distracted, drifting off altitude…");
    animateTo(target, 160, function () {
      if (!warned && Math.abs(cur - sel) > DEVIATION) {
        warned = true;
        light(true, true);
        chime(); say("Check altitude");
        setCallout("<q>Check altitude.</q> You've drifted more than " + DEVIATION + " feet " + (cur > sel ? "high" : "low") + ".");
      }
    }, function () {
      flyBtn.disabled = false;
      flyBtn.textContent = "Return to altitude";
    });
  }

  demo.querySelectorAll(".knob").forEach(function (b) {
    b.addEventListener("click", function () {
      sel = Math.max(MIN, Math.min(MAX, sel + Number(b.dataset.step)));
      render();
      if (raf) { fly(); return; }  // new clearance mid-climb: retarget
      {
        light(false);
        driftBtn.hidden = true;
        flyBtn.textContent = "Fly to altitude";
        setCallout("Selected " + fmt(sel) + " feet. Press Fly to altitude.");
      }
    });
  });
  flyBtn.addEventListener("click", function () { flyBtn.textContent = "Fly to altitude"; fly(); });
  driftBtn.addEventListener("click", drift);
  render();
})();
