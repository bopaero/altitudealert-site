// THE FLIGHT SIMULATOR ON THE HOME PAGE: WHAT YOU SEE AND TOUCH
//
// How it fits together:
//   sim-rules.js   the app's own alert and VNAV rules
//   sim-flight.js  the airplane, the route and the autopilot
//   this file      draws the side view, the app and the watch, plays the sounds, and handles the keys
// The page starts with the VNAV scene, flying itself. It stops while it is off the screen or in another tab, and with
// Reduce Motion on it waits for PLAY.
//
// Colors mean what they mean in the app. Magenta: what you are flying to. Green: on it. Amber: act. White: information.
(function () {
  "use strict";
  var box = document.getElementById("sim");
  if (!box) return;
  var R = window.AltitudeRules, A = window.AltitudeFlight, num = R.num;
  var C = { white: "#fff", magenta: "#ff8cff", green: "#37e05c", amber: "#ffc400", dim: "#8b979f", night: "#07090b" };
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $ = function (id) { return document.getElementById(id); };
  var FONT = "B612, Verdana, sans-serif";

  // f: the flight. scene: the button at the top it came from. trail and marks: where it has been, and the alerts on the way.
  // tell: the words of the last alert, and until when they stay. debt: simulated time still to fly.
  var f, scene = "vnav", trail, marks, tell, until, debt, paused = calm, fast = false, seen = false, asking = false, ended = 0, real = 0;

  // ---- Sound: off until asked for, because a page must not start talking ----
  var sound = false, clips = {}, base = document.querySelector('script[src*="sim.js"]').src.replace(/sim\.js.*$/, "") + "sounds/";
  function clip(n) { return clips[n] = clips[n] || new Audio(base + n + ".wav"); }
  function speak(list) {
    if (!sound || !("speechSynthesis" in window)) return;
    list.forEach(function (w) {
      var u = new SpeechSynthesisUtterance(w[0]);
      u.lang = "en-US"; u.rate = w[1] || 1.1; u.pitch = w[2] || 1;
      speechSynthesis.speak(u);
    });
  }
  function play(n, then) {
    if (!sound) return;
    var a = clip(n);
    a.onended = then || null; a.currentTime = 0;
    a.play().catch(function () { if (then) then(); });
  }
  function hush() { if ("speechSynthesis" in window) speechSynthesis.cancel(); Object.keys(clips).forEach(function (k) { clips[k].onended = null; clips[k].pause(); }); }

  // ---- Each alert: its mark on the side view, its words under it, its sound, and its taps on the watch ----
  var MEANING = {
    "Altitude acquired": ["Now it watches for drift.", 1],
    "Approaching Vee Nav Path": ["The path is 500 ft above you and coming down. Next, select the crossing altitude.", 1],
    "Descend now, above Vee Nav Path": ["You\u2019re 500 ft above the path. Descend faster to make the crossing.", 2],
    "Approaching minimums": ["100 ft above the minimums you set.", 1],
    "Minimums": ["You\u2019re at the DA or MDA you set.", 2],
    "Check oxygen": ["One call as you climb through 12,000, 14,000 and 15,000 ft.", 1],
    "Pilot oxygen required": ["You climbed above 14,000 ft.", 2],
    "Passenger oxygen required": ["You climbed above 15,000 ft.", 2],
    "Altitude hold off": ["You\u2019re more than 1,100 ft away, so BASIC takes it that you left on purpose.", 1]
  };
  function heard(e) {
    if (e.type === "hush") { hush(); return; }
    if (e.type === "checkOver") return;
    var words, html, taps = 1;
    if (e.type === "chime") {
      words = "Chime";
      html = "<b>Chime: " + num(e.togo) + " ft to go.</b> " + (e.togo > 200 ? "You choose how early it sounds." : "The second chime.");
      play("chime");
    } else if (e.type === "check") {
      var way = e.high ? "Descend!" : "Climb!";
      words = "Altitude! Altitude! " + way; taps = 3;
      html = "<b>Warning tones, then \u201C" + words + "\u201D</b> You drifted " + num(e.by) + " ft. You choose the margin.";
      hush();
      play("warning", function () { speak([["Altitude!", 1.15, 1.2], ["Altitude!", 1.15, 1.35], [way, 1.05, 1.25]]); });
    } else {
      words = e.words.replace("Vee Nav Path", "VNAV path");
      var m = MEANING[e.words] || [e.gagl ? "You\u2019re that high above the airport." : "That\u2019s My alert: one extra altitude of your own.", 1];
      taps = m[1];
      html = "<b>\u201C" + words + "\u201D</b> " + m[0];
      speak([[e.words]]);
    }
    marks.push({ x: f.x, alt: f.alt, words: e.type === "chime" ? "Chime" : "\u201C" + words + "\u201D", amber: e.type === "check" });
    tell = html; until = real + 3.6;
    tap(taps);
  }

  // The watch taps your wrist. Here it shakes, and says how often.
  function tap(n) {
    var w = $("sim-watch");
    $("sim-taps").textContent = n === 1 ? "1 tap" : n + " taps";
    if (calm) return;
    w.style.setProperty("--taps", n);
    w.classList.remove("tapped"); void w.offsetWidth; w.classList.add("tapped");
  }

  // ---- Starting a scene ----
  function start(name) {
    hush(); scene = name; trail = []; marks = []; tell = ""; until = 0; debt = 0; ended = 0; asking = false; f = null;
    var early = [];
    var x = new A.Flight(name, function (e) { if (f) heard(e); else early.push(e); });
    f = x;
    // Scenes that start in the air show the way they came
    var s = A.SCENES[name];
    if (!s.basic) [[0, 482], [6.2, 4000], [9.5, 4000], [25.5, 13000], [31, 13000], [50, 8000], [52.6, 8000], [64, 5000], [70, 3000], [84, 3000]]
      .forEach(function (p) { if (p[0] < s.x) trail.push(p); });
    else trail.push([s.x - 6, s.alt]);
    trail.push([f.x, f.alt]);
    f.step();   // so that the crossings are in before the first picture
    $("sim-taps").textContent = "";
    box.querySelectorAll("[data-scene]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.scene === name)); });
    draw();
  }

  // ---- What the words under the side view say when no alert was just heard ----
  function story() {
    var e = f.engine, l = f.nav.live, sel = num(e.s.sel) + " ft";
    if (f.over === "landed") return "<b>You\u2019re on the ground in Indianapolis.</b> Every altitude, and nobody had to remember one.";
    if (f.over === "down") return "<b>You\u2019re on the ground, but not at an airport.</b> AltitudeAlert isn\u2019t a terrain warning system. Try that one again.";
    if (f.over === "past") return "<b>You flew past Indianapolis.</b> Start over, or pick a feature above.";
    if (e.s.basic) {
      if (e.held === null) return e.holdEnded ? "<b>The hold is off.</b> Level off and tap HOLD ALT to start another." : "<b>BASIC mode.</b> Level off, then tap your altitude or HOLD ALT. That\u2019s all.";
      if (e.holdOut) return "<b>Past your alert limit.</b> The screen shows which way to go.";
      return "<b>Holding " + num(e.held) + " ft.</b> Look outside. It tells you if you drift " + e.s.limit + " ft.";
    }
    if (e.alertsOff) return "<b>Alerts are off.</b> Tap RESUME ALERTS to turn them back on.";
    if (e.checking) return "<b>Off altitude.</b> The screen shows which way to go, and how far.";
    if (e.minsHit) return "<b>Minimums.</b> Runway in sight, so you land.";
    if (e.armed) return "<b>Minimums are armed at " + num(e.mins) + " ft.</b> You hear a call 100 ft above them, and one at them.";
    if (f.auto && f.sway === 1 && f.leg === "first") return "<b>You\u2019re looking at a chart\u2026</b> and the altitude slips.";
    if (l && l.label === "Selected altitude") return "<b>The descent to " + l.name + " is close.</b> VNAV waits until you select " + num(l.alt) + " ft.";
    if (l && l.big === "ON PATH") return "<b>On path to " + l.name + ".</b> Stay on the magenta line and you cross " + l.name + " at " + num(l.alt) + " ft" + (l.limit === "below" ? " or below" : "") + ".";
    if (l && l.big === "DESCEND") return "<b>You\u2019re at the path.</b> Start down now to make " + l.name + ".";
    if (l && (l.label === "Too high by" || l.label === "Below path by")) return "<b>" + l.label + " " + l.big + ".</b> The magenta diamond shows where the path is.";
    if (l && l.label === "Descend in" && Math.abs(f.vs) < 150) return "<b>Start down in " + l.big + ".</b> VNAV works out the descent to " + l.name + " for you.";
    if (l && l.label === "Crossing in") return "<b>At the altitude for " + l.name + ".</b> VNAV counts down to the crossing.";
    var gap = e.s.sel - e.alt;
    if (Math.abs(gap) <= 50) return "<b>On altitude at " + sel + ".</b> It tells you if you drift.";
    if (!f.auto && Math.abs(f.vs) < 100) return "<b>You have control, and " + sel + " is selected.</b> Press " + (gap > 0 ? "CLIMB" : "DESCEND") + ".";
    return "<b>" + (gap > 0 ? "Climbing" : "Descending") + " to " + sel + ".</b> The next chime is " + num(Math.abs(gap) > e.s.near ? e.s.near : 200) + " ft before it.";
  }

  // ---- Canvas helpers ----
  function ready(canvas) {
    var w = canvas.clientWidth, h = canvas.clientHeight, r = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
    var c = canvas.getContext("2d"); c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h);
    c.textBaseline = "alphabetic"; c.textAlign = "left"; c.lineJoin = "round";
    return { c: c, w: w, h: h };
  }
  function path(c, pts) { c.beginPath(); pts.forEach(function (p, i) { if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }); }
  function fit(c, text, size, width) { c.font = "700 " + size + "px " + FONT; var w = c.measureText(text).width; return w > width ? size * width / w : size; }

  // ---- The side view ----
  // The airplane is a Cirrus SR22T, the kind that bop Aero shares, in the white and orange of the bop Aero logo. It is our own drawing,
  // with the proportions of a side view photo. The numbers are places on that photo, where the nose is on the left: plane() turns
  // it around and makes it small.
  var SR22 = {
    body: new Path2D("M190 455C240 437 330 430 410 427C450 392 510 352 580 346C640 342 700 347 770 357C850 372 960 392 1060 424C1130 441 1200 440 1250 435C1310 428 1340 395 1358 362L1428 262C1440 245 1455 242 1475 242L1545 242L1482 500C1478 540 1465 550 1440 552C1300 560 1180 560 1040 580C900 603 650 606 440 592C340 575 230 545 193 508Z"),
    // the orange: a line from the nose that widens into the tail. It is cut to the shape of the body
    orange: new Path2D("M180 498C480 522 900 505 1180 448C1290 430 1340 370 1400 220L1600 220L1600 492L1230 492C950 530 480 552 180 526Z"),
    glass: new Path2D("M420 425C458 390 508 362 548 355L512 440C480 434 448 429 420 425ZM532 446L570 366C615 356 672 355 722 361L704 452ZM742 372C795 378 852 392 865 412C870 432 850 451 800 454L720 454Z"),
    spinner: new Path2D("M192 453C160 460 125 473 106 482C125 492 160 507 192 512Z"),
    wing: new Path2D("M538 568L548 498C600 472 690 462 748 462L742 492L775 572C700 598 580 596 538 568Z"),
    tail: new Path2D("M1258 497C1300 487 1420 494 1478 506C1420 518 1330 514 1258 497Z"),
    legs: new Path2D("M325 588L232 652L254 662L368 600ZM628 590L680 590L672 660L634 660Z"),
    shoes: new Path2D("M214 675C222 648 262 645 374 668L374 684C330 702 250 710 214 675ZM586 685C594 654 650 648 762 683L762 697C700 720 610 724 586 685Z"),
    wheels: new Path2D("M250 698A25 15 0 0 0 300 698ZM620 712A31 16 0 0 0 682 710Z")
  };
  var SMALL = 0.092;   // photo size to drawing size
  function plane(c) {
    c.save(); c.scale(-SMALL, SMALL); c.translate(-760, -480);
    // a dark edge around all of it first, so that it stands out from the sky and the lines
    c.strokeStyle = C.night; c.lineWidth = 26;
    ["wheels", "shoes", "legs", "spinner", "body"].forEach(function (p) { c.stroke(SR22[p]); });
    c.fillStyle = "#1a1f22"; c.fill(SR22.wheels);
    c.fillStyle = "#c9d3da"; c.fill(SR22.legs); c.fillStyle = "#fff"; c.fill(SR22.shoes); c.fill(SR22.body);
    c.save(); c.clip(SR22.body); c.fillStyle = "#f26a25"; c.fill(SR22.orange); c.restore();
    c.fillStyle = "#16324a"; c.fill(SR22.glass);
    c.fillStyle = "#c9d3da"; c.strokeStyle = "#5d6b74"; c.lineWidth = 8; [SR22.wing, SR22.tail].forEach(function (p) { c.fill(p); c.stroke(p); });
    c.fillStyle = "#1a1f22"; c.fill(SR22.spinner);
    // the propeller, turning too fast to see
    c.fillStyle = "rgba(255,255,255,.42)"; c.beginPath(); c.ellipse(172, 484, 17, 136, 0, 0, 7); c.fill();
    c.restore();
  }

  function side() {
    var g = ready($("sim-side")), c = g.c, W = g.w, H = g.h, small = W < 560, e = f.engine, n = f.nav;
    var L = small ? 46 : 56, T = 20, B = 34, size = small ? 11 : 13;
    // The whole route on a wide screen. A small one follows the airplane, so there is room to see it fly.
    var span = small ? 40 : 101, from = small ? Math.max(-7, Math.min(94 - span, f.x - 15)) : -7;
    function X(n) { return L + (W - L) * (n - from) / span; }
    function Y(a) { return T + (H - T - B) * (1 - a / 16000); }
    var sky = c.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#0a1c46"); sky.addColorStop(1, "#1f5a8c");
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    // altitude lines
    c.lineWidth = 1; c.textAlign = "right"; c.font = (size - 1) + "px " + FONT;
    for (var a = 2000; a <= 14000; a += small ? 4000 : 2000) {
      c.strokeStyle = "rgba(255,255,255,.1)"; path(c, [[L, Y(a)], [W, Y(a)]]); c.stroke();
      c.fillStyle = "#dce6ee"; c.fillText(num(a), L - 6, Y(a) + 4);
    }
    c.save(); c.beginPath(); c.rect(L, 0, W - L, H); c.clip();
    var look = e.look(), basic = e.s.basic, taken = [];
    // Words that don't run into other words: the first of these places that is free, or none
    function label(text, x, y, color, places) {
      c.font = "700 " + size + "px " + FONT;
      var w = c.measureText(text).width;
      for (var i = 0; i < places.length; i++) {
        var p = places[i], l = x + p[0] - (p[2] === "end" ? w : p[2] === "mid" ? w / 2 : 0), t = y + p[1] - size;
        var hit = l < L + 4 || l + w > W - 4 || t < 4 || taken.some(function (q) { return l < q[0] + q[2] + 6 && l + w + 6 > q[0] && t < q[1] + q[3] + 2 && t + size + 4 > q[1]; });
        if (hit) continue;
        taken.push([l, t, w, size + 3]); c.fillStyle = color; c.textAlign = "left"; c.fillText(text, l, t + size); return;
      }
    }
    // the ground, and the two airports
    c.beginPath(); c.moveTo(X(from), H);
    for (var x = from; x <= from + span + 1; x += 0.5) c.lineTo(X(x), Y(A.ground(x)));
    c.lineTo(W, H); c.closePath(); c.fillStyle = "#3a2a1c"; c.fill();
    [0, 3].forEach(function (i) {
      var p = A.ROUTE[i]; c.fillStyle = "#c3ccd3"; c.fillRect(X(p.at - 0.9), Y(p.ft) - 2, X(p.at + 0.9) - X(p.at - 0.9), 4);
      c.font = "700 " + size + "px " + FONT; c.fillStyle = "#fff"; c.textAlign = "center"; if (X(p.at) > L + 22 && X(p.at) < W - 22) c.fillText(p.name, X(p.at), H - 10);
    });
    // the airplane's own space, so that no words cover it
    var px = X(f.x), py = Y(f.alt), k = small ? 0.68 : 0.95;
    py = Math.min(py, Y(A.ground(f.x)) - 23 * k);   // on the ground, it stands on its wheels
    taken.push([px - 74 * k, py - 26 * k, 138 * k, 52 * k]);

    // the crossings, with the app's bars: over it for "or below", under it for "or above", both when it is exact
    if (!basic) A.CROSSINGS.forEach(function (q) {
      var at = A.ROUTE[q.stop].at, x = X(at), y = Y(q.alt); if (x > W - 4 || x < L - 60) return;   // off this part of the route
      var on = f.planned && n.acts.some(function (z) { return z.stop === q.stop; });
      c.strokeStyle = "rgba(255,255,255,.28)"; c.lineWidth = 1; path(c, [[x, y], [x, Y(A.ground(at))]]); c.stroke();
      var ink = on ? C.magenta : "#c3ccd3", t = num(q.alt) + " ft";
      c.fillStyle = ink; path(c, [[x, y - 7], [x + 7, y], [x, y + 7], [x - 7, y]]); c.closePath(); c.fill();
      c.font = "700 " + size + "px " + FONT; var w = c.measureText(t).width, l = x + 12, b = y - 18;
      // near the right edge, the name goes on the left of the crossing and under the path, so it isn't cut off
      if (l + w > W - 6) { l = x - 12 - w; b = y + 2 * size + 14; }
      c.textAlign = "left"; c.fillStyle = "#fff"; c.fillText(q.name, l, b - size - 6); c.fillStyle = ink; c.fillText(t, l, b);
      c.strokeStyle = ink; c.lineWidth = 1.5; path(c, [[l, b - size - 1], [l + w, b - size - 1]]); c.stroke();
      if (q.limit === "exact") { path(c, [[l, b + 4], [l + w, b + 4]]); c.stroke(); }
      taken.push([l, b - 2 * size - 8, Math.max(w, c.measureText(q.name).width), 2 * size + 14]);
    });
    // the selected altitude, or the altitude held in BASIC
    var line = basic ? e.held : e.s.sel;
    if (line !== null) {
      c.strokeStyle = basic ? C.magenta : C[look.sel]; c.globalAlpha = 0.8; c.lineWidth = 1.5; c.setLineDash([3, 6]); path(c, [[L, Y(line)], [W, Y(line)]]); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
      label((basic ? "Holding " : "Selected altitude ") + num(line), L, Y(line), basic ? C.magenta : C[look.sel], [[10, 18], [10, -7], [W * 0.62, 18], [W * 0.62, -7]]);
    }
    // the VNAV path: level until each top of descent, then down to the crossing
    if (n.acts.length && !basic) {
      var h = Math.max(f.alt, e.s.sel > f.alt + 100 ? e.s.sel : f.alt), p0 = f.x, per = A.KNOTS / 60;
      n.acts.forEach(function (q) {
        var at = A.ROUTE[q.stop].at; if (h <= q.alt) { p0 = at; return; }
        var tod = at - (h - q.alt) / q.rate * per, a0 = Math.max(tod, p0), y0 = q.alt + (at - a0) / per * q.rate;
        if (tod > p0) { c.strokeStyle = "rgba(255,140,255,.55)"; c.lineWidth = 2; c.setLineDash([2, 5]); path(c, [[X(p0), Y(h)], [X(tod), Y(h)]]); c.stroke(); c.setLineDash([]); }
        c.strokeStyle = C.magenta; c.lineWidth = 3; path(c, [[X(a0), Y(y0)], [X(at), Y(q.alt)]]); c.stroke();
        h = q.alt; p0 = at;
      });
    }
    // the approach and its minimums
    if (e.mins > 0 && !basic) {
      var mc = e.minsHit ? C.amber : e.armed ? C.magenta : "#fff";
      c.strokeStyle = mc; c.lineWidth = 1.5; path(c, [[X(78.5), Y(e.mins)], [X(83.6), Y(e.mins)]]); c.stroke();
      label("Minimums " + num(e.mins), X(78.5), Y(e.mins), mc, [[-8, 4, "end"], [0, -8, "mid"]]);
    }
    // where the airplane has been
    c.strokeStyle = "#fff"; c.lineWidth = 2.5; path(c, trail.concat([[f.x, f.alt]]).map(function (p) { return [X(p[0]), Y(p[1])]; })); c.stroke();
    marks.slice().reverse().forEach(function (m) {
      var x = X(m.x), y = Y(m.alt);
      c.beginPath(); c.arc(x, y, 4.5, 0, 7); c.fillStyle = m.amber ? C.amber : C.night; c.fill(); c.strokeStyle = "#fff"; c.lineWidth = 2; c.stroke();
      if (m.words !== "Chime") label(m.words, x, y, m.amber ? C.amber : "#fff", [[-12, -8, "end"], [12, 16], [0, -14, "mid"], [0, 26, "mid"]]);
    });
    // the airplane, its nose where it is going
    var tilt = Math.atan2(-(f.vs / A.KNOTS * 60) * (H - T - B) / 16000, (W - L) / span);
    c.save(); c.translate(px, py); c.rotate(Math.max(-0.3, Math.min(0.2, tilt * 0.55))); c.scale(k, k);
    plane(c);
    c.restore(); c.restore();
  }

  // ---- The altitude tape (App/Tape.swift): magnified in the middle, smaller toward the ends ----
  function tape() {
    var g = ready($("sim-tape")), c = g.c, e = f.engine, n = f.nav, basic = e.s.basic, look = e.look();
    // the path scale beside the tape takes its left side while it shows
    var bar = !basic && n.showPath ? Math.max(26, g.w * 0.17) : 0, w = g.w - bar, m = g.h, mid = m / 2;
    if (bar) scale(c, bar, m, n.dev);
    c.save(); c.translate(bar, 0); c.beginPath(); c.rect(0, 0, w, m); c.clip();
    // Your altitude: in ADVANCED never more than 80 percent of the selected altitude above it, which is always the largest
    var most = basic ? m * 0.24 : parseFloat(getComputedStyle($("sim-sel")).fontSize) * 0.8;
    var notch = Math.max(9, w * 0.08), text = fit(c, "88,888", most, w - notch - 16), bh = text * 1.46 + 10;
    var range = basic || (m - bh) / 2 < 110 ? 600 : 1000, half = m / 2 - 9;
    var cap = Math.max(12, Math.min(text * 0.8, (w - notch - 26) / 3.1)), low = Math.min(cap, 13);
    // how strong the magnification is: 100 ft away is drawn just outside the box
    var aim = Math.min(0.66, (bh / 2 + 8) / half), lo = 20, hi = range / 1.5;
    for (var i = 0; i < 24; i++) { var D = (lo + hi) / 2; if ((1 - Math.exp(-100 / D)) / (1 - Math.exp(-range / D)) > aim) lo = D; else hi = D; }
    var amp = half / (1 - Math.exp(-range / lo)), now = f.alt;
    function off(x) { return amp * (1 - Math.exp(-Math.abs(x) / lo)); }
    function Y(a) { var d = a - now; return mid - Math.sign(d) * off(d); }
    // sky, and the ground at the field elevation
    var gy = now - f.field() <= range ? Y(f.field()) : m + 70, sky = c.createLinearGradient(0, 0, 0, m), mix = Math.max(0.01, Math.min(1, (gy - 40) / m)), soil = Math.max(mix, Math.min(1, (gy + 8) / m));
    sky.addColorStop(0, "#081a3a"); sky.addColorStop(mix, "#1c4a70"); if (soil < 1 || mix < 1) { sky.addColorStop(soil, "#5c422a"); sky.addColorStop(1, "#3a2819"); }
    c.fillStyle = sky; c.fillRect(0, 0, w, m);
    // ticks each 100 ft, numbers each 500 (250 in BASIC). A number fades out behind the box, and where it would touch the next one
    var each = basic ? 250 : 500, last = [null, null];
    c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = 1.5; c.textBaseline = "middle";
    for (var d = Math.ceil((now - range) / 50) * 50; d <= now + range; d += 50) {
      var big = d % each === 0; if (!big && d % 100) continue;
      var y = Y(d); path(c, [[2, y], [big ? 14 : 8, y]]); c.stroke();
    }
    var list = []; for (d = Math.ceil((now - range) / each) * each; d <= now + range; d += each) list.push(d);
    list.sort(function (a, b) { return Math.abs(a - now) - Math.abs(b - now); }).forEach(function (a) {
      var y = Y(a), o = Math.abs(y - mid), s = low + (cap - low) * Math.pow(1 - Math.max(0, Math.min(1, (o - bh / 2) / (half - bh / 2))), 1.4), up = a > now ? 0 : 1;
      if (o < bh / 2 + s * 0.35 || y < s * 0.5 || y > m - s * 0.5 || last[up] !== null && Math.abs(y - last[up]) < s * 1.15) return;
      last[up] = y; c.font = s + "px " + FONT; c.fillStyle = "#e6eef4"; c.fillText(num(a), 20, y);
    });
    // My alert, a small white pointer, and minimums, two amber or white lines
    function pin(a, color) { var y = Math.max(9, Math.min(m - 9, Y(a))); c.fillStyle = color; path(c, [[0, y - 10], [11, y], [0, y + 10]]); c.closePath(); c.fill(); }
    if (!basic && e.mins > 0 && Math.abs(e.mins - now) < range) { y = Y(e.mins); c.strokeStyle = e.minsHit ? C.amber : "#fff"; c.lineWidth = 2; path(c, [[0, y - 2], [w, y - 2]]); c.stroke(); path(c, [[0, y + 2], [w, y + 2]]); c.stroke(); }
    // the altitude box, with a notch where the pointer goes
    var ink = C[look.ink], edge = look.ink === "dim" ? "#fff" : ink, solid = look.solid || calm && (look.ink === "amber" || look.ink === "green"), t0 = mid - bh / 2, b0 = mid + bh / 2;
    path(c, [[1, t0], [w - 1, t0], [w - 1, b0], [1, b0], [1, mid + bh * 0.28], [notch, mid], [1, mid - bh * 0.28]]); c.closePath();
    c.fillStyle = solid ? ink : C.night; c.fill(); c.strokeStyle = edge; c.lineWidth = 2.5; c.stroke();
    var to = basic ? e.held : e.s.sel;
    if (to !== null) pin(to, e.alertsOff ? C.dim : basic ? C.magenta : C[look.sel]);
    c.font = "700 " + text + "px " + FONT; c.textAlign = "center"; c.fillStyle = solid ? "#000" : look.ink === "green" || look.ink === "amber" ? ink : "#fff";
    c.fillText(num(e.alt), notch + (w - notch) / 2, mid + text * 0.04);
    if (e.alertsOff && !basic) { c.fillStyle = "#c81e1e"; c.fillRect(0, m * 0.06, w, 34); c.fillStyle = "#fff"; c.font = "700 " + fit(c, "ALERTS OFF", 18, w - 12) + "px " + FONT; c.fillText("ALERTS OFF", w / 2, m * 0.06 + 18); }
    c.restore();
    $("sim-alt").textContent = num(e.alt) + " feet";
  }
  // The path scale: 500 ft each way. The diamond is the path, so below the middle means that you are above it.
  function scale(c, w, m, dev) {
    var x = w / 2 - 1, top = 20, end = m - 20, mid = m / 2, y = mid + Math.max(-1, Math.min(1, dev / 500)) * (end - mid);
    c.strokeStyle = "#c3ccd3"; c.fillStyle = "#fff"; c.lineWidth = 2; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "700 10px " + FONT;
    c.fillText("500", x, 8); c.fillText("500", x, m - 8);
    path(c, [[x, top], [x, end]]); c.stroke();
    [[top, 8], [(top + mid) / 2, 5], [mid, 10], [(mid + end) / 2, 5], [end, 8]].forEach(function (t) { path(c, [[x - t[1], t[0]], [x + t[1], t[0]]]); c.stroke(); });
    c.fillStyle = C.magenta; path(c, [[x, y - 10], [x + 10, y], [x, y + 10], [x - 10, y]]); c.closePath(); c.fill(); c.textAlign = "left";
  }

  // ---- The rest of the app's screen, and the watch ----
  function set(id, html) { var el = $(id); if (el.sim !== html) { el.sim = html; el.innerHTML = html; } }
  function cls(id, c) { var el = $(id); if (el.className !== c) el.className = c; }
  function bars(limit) { return "bars" + (limit !== "above" ? " over" : "") + (limit !== "below" ? " under" : ""); }
  function face() {
    var e = f.engine, l = f.nav.live, look = e.look(), basic = e.s.basic, off = e.alt - (basic ? e.held || 0 : e.s.sel), up = f.height = e.alt - f.field();
    $("sim-face").classList.toggle("basic", basic);
    set("sim-src", (basic ? "<b>Basic mode</b><br>" : "") + "BARO altitude<br><b class=\"ok\">\u25CF GPS GOOD</b>" +
      (basic ? "" : "<br>" + (e.mineHot ? "<b class=\"mine\">My alert " + num(e.s.mineAlt) + "</b>" : up <= 3000 ? "GAGL " + num(up) + " ft" : "&nbsp;")));
    set("sim-mode", basic ? "ADVANCED<br>MODE" : "BASIC<br>MODE");
    if (basic) {
      var on = e.held !== null, near = Math.abs(off) <= 50;
      set("sim-state", e.holdEnded ? "<b>HOLD OFF</b><span>Deviation greater than 1,100 ft</span>" : !on ? "<b>READY</b><span>Level off, then tap HOLD ALT</span>" :
        e.holdOut ? "<b>" + (off > 0 ? "DESCEND" : "CLIMB") + "</b><span>" + num(Math.abs(off)) + " ft " + (off > 0 ? "HIGH" : "LOW") + "</span>" :
        "<b>" + (near ? "ON ALTITUDE" : num(Math.abs(off)) + " ft " + (off > 0 ? "HIGH" : "LOW")) + "</b><span>Alert at \u00B1" + e.s.limit + " ft</span>");
      cls("sim-state", "f-state" + (on ? look.ink === "green" ? " green" : look.solid || calm ? " amber" : " amber-out" : ""));
      set("sim-hold", on ? "<b>HOLDING " + num(e.held) + "</b><span>Tap to end</span>" : "<b>HOLD ALT</b><span>Holds the altitude you are at now</span>");
      cls("sim-hold", "key f-hold" + (on ? " on" : ""));
    } else {
      set("sim-sel", num(e.s.sel));
      set("sim-sel-label", e.checking ? "<b class=\"way\">" + (off > 0 ? "DESCEND" : "CLIMB") + "</b><br>" + num(Math.abs(off)) + " ft " + (off > 0 ? "high" : "low") : "Selected<br>altitude");
      cls("sim-box", "f-sel " + (e.selLit && !e.checking && !calm ? "lit" : e.alertsOff ? "white" : look.sel));
      // the VNAV strip
      if (l) {
        var amber = l.flash && (e.flashOn || calm);
        set("sim-vnav", '<div class="v-now"><span class="' + (l.flash ? "amber" : l.ink) + '">' + l.label + '</span><b class="' + (l.flash ? "amber" : l.ink) + (l.solid || amber ? " solid" : "") + '">' + l.big + "</b><small>" + (l.note || "&nbsp;") +
          '</small></div><div class="v-fix"><p><b>' + l.name + '</b><b class="' + bars(l.limit) + '">' + num(l.alt) + " ft</b></p>" + l.rows.map(function (r) { return "<p><span>" + r[0] + "</span><b>" + r[1] + "</b></p>"; }).join("") + "</div>");
        cls("sim-vnav", "f-vnav on " + (l.flash || l.ink === "amber" ? "amber" : "magenta"));
      } else { set("sim-vnav", "<b>\u25B2&ensp;VNAV</b>"); cls("sim-vnav", "f-vnav"); }
      // the bottom keys: the question after ALERTS, RESUME, or the usual three
      cls("sim-keys", "f-keys" + (e.alertsOff ? " off" : asking ? " ask" : ""));
      set("sim-resume", "RESUME ALERTS<br>at " + num(e.s.sel) + " ft");
      set("sim-mins", e.mins === 0 ? "MINS<br>SET" : (e.armed ? "ARMED" : "ARM MINS") + "<br>" + num(e.mins) + " ft");
      cls("sim-mins", "key" + (e.armed ? " armed" : e.mins ? " key-go" : ""));
    }
    // the watch
    var goal = basic ? e.held : e.s.sel, warn = basic ? e.holdOut : e.checking, w;
    var done = basic ? e.held !== null : e.got, gap = Math.abs(off);
    if (warn) w = '<span class="amber">' + (off > 0 ? "\u25BC DESCEND" : "\u25B2 CLIMB") + '</span><b class="amber">' + num(goal) + '</b><span class="amber">' + num(gap) + (off > 0 ? " High" : " Low") + "</span>";
    else if (e.minsHit && !basic) w = '<span class="amber">MINIMUMS</span><b class="amber">' + num(e.mins) + '</b><span class="amber">DA/MDA</span>';
    else if (goal === null) w = "<span>BASIC</span><b>" + (e.holdEnded ? "OFF" : "READY") + "</b><span>&nbsp;</span>";
    else w = "<span>" + (basic ? "HOLDING" : "SELECTED") + '</span><b class="' + (done ? "" : "magenta") + '">' + num(goal) + "</b>" +
      (done && gap <= 50 ? '<span class="green">ON ALTITUDE</span>' : "<span>" + (off > 0 ? "\u25BC " : "\u25B2 ") + num(gap) + " ft " + (done ? off > 0 ? "High" : "Low" : "to go") + "</span>");
    set("sim-w-alt", "ALT <b>" + num(e.alt) + "</b>"); set("sim-w-main", w);
    set("sim-w-next", l && !basic && !e.alertsOff ? l.name + '<br><b class="' + bars(l.limit) + '">' + num(l.alt) + " ft</b>" : e.oxygenHot ? '<span class="amber">' + e.oxygenHot + "</span>" : "&nbsp;");
  }

  function draw() {
    if (!f) return;
    side(); face(); tape();
    set("sim-say", real < until ? tell : story());
    $("sim-auto").setAttribute("aria-pressed", String(f.auto)); $("sim-mine").setAttribute("aria-pressed", String(!f.auto));
    set("sim-mine", f.auto ? "TAKE CONTROL" : "YOU HAVE CONTROL");
    set("sim-auto", f.auto ? "FLYING ITSELF" : "FLY IT FOR ME");
    set("sim-vs", (f.want > 0 ? "+" : "") + num(Math.round((f.auto ? f.vs : f.want) / 100) * 100) + " fpm");
    set("sim-pause", paused ? "PLAY" : "PAUSE"); set("sim-fast", fast ? "NORMAL SPEED" : "FASTER");
    set("sim-sound", sound ? "SOUND IS ON" : "TURN SOUND ON"); $("sim-sound").setAttribute("aria-pressed", String(sound));
  }

  // ---- The clock ----
  var last = 0, going = false;
  function tick(now) {
    if (!going) return;
    // never more than a twentieth of a second at once, so a slow moment doesn't skip an alert
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    real += dt;
    if (f.over) { if (!ended) ended = real; if (f.auto && real - ended > 7) start("whole"); }
    else {
      debt += dt * f.pace() * (fast ? 2 : 1);
      while (debt >= 0.1 && !f.over) { debt -= 0.1; f.step(); }
      var p = trail[trail.length - 1];
      if (f.x - p[0] > 0.12) trail.push([f.x, f.alt]);
    }
    draw();
    requestAnimationFrame(tick);
  }
  // It runs only while someone can see it
  function run() {
    var want = seen && !paused && !document.hidden;
    if (want && !going) { going = true; last = performance.now(); requestAnimationFrame(tick); }
    if (!want && going) { going = false; hush(); }
    draw();
  }

  // ---- The keys ----
  function on(id, go) { $(id).addEventListener("click", function () { go(); if (paused && !calm && id !== "sim-pause") { paused = false; run(); } draw(); }); }
  // Touching the app or the controls means that you are flying now
  function mine() { if (f.over) start(scene); if (f.auto) { f.auto = false; f.want = Math.round(f.want / 100) * 100; } until = 0; }
  box.querySelectorAll("[data-scene]").forEach(function (b) { b.addEventListener("click", function () { start(b.dataset.scene); paused = false; run(); }); });
  box.querySelectorAll("[data-pull]").forEach(function (b) { b.addEventListener("click", function () { mine(); f.pull(Number(b.dataset.pull)); paused = false; run(); }); });
  box.querySelectorAll("[data-step]").forEach(function (b) {
    b.addEventListener("click", function () { mine(); f.engine.choose(f.engine.s.sel + Number(b.dataset.step)); asking = false; draw(); });
  });
  on("sim-mine", mine);
  on("sim-auto", function () { if (f.over) start("whole"); f.give(); });
  on("sim-pause", function () { paused = !paused; run(); });
  on("sim-again", function () { start(scene); paused = false; run(); });
  on("sim-fast", function () { fast = !fast; });
  // a tap is what lets a phone play sound later, so the chime plays right away
  on("sim-sound", function () { sound = !sound; if (sound) { clip("warning").load(); play("chime"); } else hush(); });
  on("sim-mode", function () { f.engine.setMode(!f.engine.s.basic); f.wait = f.t; f.sway = 0; until = 0; });
  on("sim-hold", function () { var e = f.engine; mine(); if (e.held === null) e.startHold(); else e.endHold(); });
  on("sim-alerts", function () { asking = true; });
  on("sim-keep", function () { asking = false; });
  on("sim-cancel", function () { asking = false; mine(); f.engine.cancelAlerts(); });
  on("sim-resume", function () { f.engine.resumeAlerts(); });
  on("sim-mins", function () { var e = f.engine; mine(); if (!e.mins) e.setMins(A.DA); else if (!e.armed) e.arm(true); else e.setMins(0); });
  on("sim-vnav", function () { tell = f.nav.live ? story() : f.x > 64 ? "<b>Both crossings are behind you.</b> VNAV is finished for this flight." : "<b>VNAV only goes down.</b> Select more than 8,000 ft, and the crossings go in."; until = real + 4; });
  // BASIC: tapping your altitude holds it, as in the app
  $("sim-tape").addEventListener("click", function () { var e = f.engine; if (e.s.basic && e.held === null) { mine(); e.startHold(); draw(); } });
  // up and down arrows fly it while a control has the focus
  $("sim-controls").addEventListener("keydown", function (k) {
    var d = k.key === "ArrowUp" ? 1 : k.key === "ArrowDown" ? -1 : 0;
    if (d) { k.preventDefault(); mine(); f.pull(d); paused = false; run(); }
  });

  start(scene);
  document.addEventListener("visibilitychange", run);
  window.addEventListener("resize", draw);
  new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; run(); }, { threshold: 0.15 }).observe($("sim-stage"));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
  // for tests/sim/page.mjs, which looks at it in a real browser
  box.sim = { flight: function () { return f; }, start: start, draw: draw, skip: function (s) { while (s > 0 && !f.over) { s -= 0.1; f.step(); trail.push([f.x, f.alt]); } draw(); } };
})();
