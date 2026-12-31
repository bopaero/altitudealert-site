// THE RULES OF THE FLIGHT SIMULATOR ON THE HOME PAGE
//
// What it is: AltitudeAlert's own alert and VNAV rules, copied from the app (App/Engine.swift, App/Nav.swift, App/Oxygen.swift)
//   into JavaScript. It decides what sounds and what the app shows. It draws nothing and makes no sound: sim.js does that.
// What is left out: meters, GPS altitude, LAND, STD, and everything else the simulator has no key for.
// Keep it honest: tests/sim/compare.sh flies this file and the real app code side by side, and stops at the first
//   difference. Run it after every change here, and after every change to those three files in the app.
//
// Altitudes are feet, distances nautical miles along the route, and time is seconds of the simulated flight.
(function (root) {
  "use strict";

  // ---- Words and numbers, as the app writes them ----
  function num(n) { return (n < 0 ? "\u2212" : "") + Math.abs(Math.round(n)).toLocaleString("en-US"); }
  // 7500 is "Seven thousand five hundred", for the voice
  function words(n) {
    var W = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen",
      "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
    var T = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
    function two(x) { return x < 20 ? W[x] : (T[Math.floor(x / 10)] + " " + W[x % 10]).trim(); }
    var a = [];
    if (n >= 1000) a.push(two(Math.floor(n / 1000)) + " thousand");
    if (n % 1000 >= 100) a.push(W[Math.floor(n % 1000 / 100)] + " hundred");
    if (n % 100 > 0) a.push(two(n % 100));
    var t = a.join(" ");
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  // Swift rounds a half away from zero, JavaScript rounds it up. This is Swift's way.
  function round(x) { return x < 0 ? -Math.round(-x) : Math.round(x); }
  // Seconds as minutes and seconds: 1,080 is "18:00"
  function clock(s) { var t = Math.max(0, round(s)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); }

  // ---- The alerts (App/Engine.swift) ----
  // emit receives each alert: {type: "chime"}, {type: "say", words}, {type: "check", high, by}, "checkOver" or "hush"
  function Engine(emit) {
    this.emit = emit;
    // What a new pilot starts with. near: Altitude alert. off: Deviation alert. limit: the alert limit in BASIC.
    this.s = { basic: false, sel: 5000, near: 900, off: 200, limit: 100, gagl: true, gaglHeight: 500, mineOn: false, mineAlt: 7500, mineWhen: -1 };
    this.mins = 0; this.armed = false; this.alertsOff = false; this.field = null; this.held = null; this.holdEnded = false;
    this.alt = 0; this.real = 0; this.hasAltitude = false;
    this.got = false; this.checking = false; this.holdOut = false; this.minsHit = false; this.quiet = false;
    this.flashOn = false; this.selLit = false; this.mineHot = false; this.oxygenHot = null;
    // what it remembers between steps; the names are the ones in the app
    this.clock = 0; this.litUntil = 0; this.mineUntil = 0; this.oxygenUntil = 0; this.height = null; this.wasHeight = 0; this.dropped = true;
    this.lastSel = null; this.chimeReady = false; this.farReady = false; this.close = false; this.below = false; this.blind = false;
    this.wasArmed = false; this.settle = false; this.jump = true; this.minsAt = 0; this.gaglQuiet = false; this.fieldWas = null;
    this.oxygenReady = null;
  }
  var E = Engine.prototype;

  // Oxygen (App/Oxygen.swift): the altitude, where it speaks, and the words
  var OXYGEN = [[12000, 12000, "Check oxygen"], [14000, 14010, "Pilot oxygen required"], [15000, 15010, "Passenger oxygen required"]];

  // One reading, ten times a second. ft is the altitude.
  E.step = function (dt, ft) {
    this.clock += dt;
    var flash = Math.floor(this.clock * 2) % 2 === 0;
    this.flashOn = flash;
    this.selLit = this.clock < this.litUntil && flash;
    this.mineHot = this.clock < this.mineUntil;
    if (this.oxygenHot && this.clock > this.oxygenUntil) this.oxygenHot = null;
    var was = this.real;
    this.real = Math.max(-1500, ft);
    this.breathe(this.real);
    if (!this.hasAltitude) { this.hasAltitude = true; this.jump = true; }
    // to the nearest 10 ft, and it changes only when you are 7 ft from the number shown
    if (this.jump || Math.abs(this.real - this.alt) > 7) this.alt = round(this.real / 10) * 10;
    var above = this.field === null ? null : this.real - this.field, h0 = this.height;
    this.height = above;
    this.dropped = h0 === null || above === null || Math.abs(above - h0) > 100 || this.field !== this.fieldWas || this.settle || this.jump;
    this.fieldWas = this.field;
    this.wasHeight = h0 === null ? 0 : h0;
    if (this.s.basic) this.stepBasic(); else this.stepFlight(was, dt);
  };

  E.breathe = function (ft) {
    if (!this.oxygenReady) { this.oxygenReady = OXYGEN.map(function (c) { return ft < c[1]; }); return; }
    var me = this;
    OXYGEN.forEach(function (c, i) {
      var due = me.oxygenReady[i] && ft >= c[1];
      if (ft <= c[0] - 300) me.oxygenReady[i] = true; else if (due) me.oxygenReady[i] = false;
      if (due) { me.oxygenHot = c[2]; me.oxygenUntil = me.clock + 10; me.emit({ type: "say", words: c[2] }); }
    });
  };

  // the amber stays until 50 ft inside the limit, so bumps right at it don't start the alert over and over
  E.edge = function (limit, amber) { return amber ? limit - Math.min(50, Math.floor(limit / 2)) : limit; };
  E.endCheck = function () { if (this.checking) { this.checking = false; this.emit({ type: "checkOver" }); } };
  E.alarm = function (n) { this.litUntil = this.clock + 10; this.emit({ type: "chime", togo: n }); };

  E.stepBasic = function () {
    this.jump = false;
    if (this.held === null) return;
    var d = this.alt - this.held;
    if (this.settle) { this.settle = false; this.holdOut = Math.abs(d) >= this.s.limit; }
    if (Math.abs(d) > 1100) {
      this.endHold(); this.holdEnded = true; this.emit({ type: "say", words: "Altitude hold off" });
    } else if (Math.abs(d) >= this.edge(this.s.limit, this.holdOut)) {
      if (!this.holdOut) { this.holdOut = true; this.emit({ type: "check", high: d > 0, by: Math.abs(d) }); }
    } else if (this.holdOut) {
      this.holdOut = false; this.emit({ type: "checkOver" });
    }
  };

  E.stepFlight = function (was, dt) {
    var s = this.s, real = this.real, settling = this.settle;
    var skip = settling || this.jump || Math.abs(real - was) > 300 * Math.max(1, dt);
    // Did you go through altitude h in this step? 1 climbing, -1 descending, 0 no.
    function thru(h) { return skip ? 0 : was < h && real >= h ? 1 : was > h && real <= h ? -1 : 0; }
    if (this.armed && this.mins === 0) this.armed = false;
    if (this.mins !== this.minsAt || this.alertsOff) { this.minsHit = false; this.minsAt = this.mins; }
    if (this.alertsOff) { this.got = false; this.jump = false; this.settle = false; this.endCheck(); return; }

    // --- the selected altitude ---
    var gap = Math.abs(this.alt - s.sel);
    if (s.sel !== this.lastSel) {
      this.lastSel = s.sel; this.got = false; this.chimeReady = false; this.farReady = false; this.close = false; this.endCheck();
    }
    if (this.armed && !this.wasArmed) { this.emit({ type: "hush" }); this.endCheck(); this.below = false; this.litUntil = 0; }
    this.wasArmed = this.armed;
    if (this.alt <= s.sel - 200) this.below = true;
    this.quiet = this.armed && !this.below;
    this.jump = false;
    if (settling) {
      this.settle = false;
      if (gap <= s.near) this.chimeReady = false;
      if (gap <= 200) this.farReady = false;
      if (this.got && !this.armed && gap >= s.off) this.checking = true;
    }
    if (this.blind) {
      this.blind = false;
      if (gap < s.near - 50) this.chimeReady = false;
      if (gap < 150) this.farReady = false;
    }
    // the first chime, at the Altitude alert distance
    if (gap > s.near) { this.chimeReady = true; this.close = false; }
    else if (this.quiet) this.chimeReady = false;
    else if (this.chimeReady) { this.chimeReady = false; this.alarm(s.near); if (s.near <= 500) this.close = true; }
    // the second chime, 200 ft before
    if (gap > 200) this.farReady = !this.quiet;
    else if (this.farReady) { this.farReady = false; if (!this.got && !this.close && gap > 50) this.alarm(200); }
    // reached: within 50 ft
    if (gap <= 50 && !this.quiet) {
      if (!this.got) { this.got = true; this.emit({ type: "say", words: "Altitude acquired" }); }
      if (this.armed) { this.armed = false; this.wasArmed = false; }
    }
    // the Deviation alert, once for each drift
    if (this.got && !this.armed && gap >= this.edge(s.off, this.checking)) {
      if (!this.checking) { this.checking = true; this.litUntil = 0; this.emit({ type: "check", high: this.alt > s.sel, by: gap }); }
    } else this.endCheck();

    // --- My alert: mineWhen is 1 for the climb, -1 for the descent, 0 for both ---
    if (s.mineOn) {
      var m = thru(s.mineAlt);
      if (m !== 0 && (s.mineWhen === 0 || s.mineWhen === m)) {
        this.mineUntil = this.clock + 10; this.mineHot = true; this.emit({ type: "say", words: words(s.mineAlt), mine: true });
      }
    }

    // --- GAGL, your height above the field ---
    if (this.field !== null) {
      var line = this.field + s.gaglHeight;
      if (this.armed && s.gagl && Math.abs(this.mins - line) <= 100) this.gaglQuiet = true;
      else if (this.gaglQuiet && !this.armed && (this.got || real > Math.max(this.mins, line) + 150)) this.gaglQuiet = false;
      if (s.gagl && !this.gaglQuiet && !this.dropped && this.height !== null) {
        var g = s.gaglHeight, c = this.wasHeight < g && this.height >= g ? 1 : this.wasHeight > g && this.height <= g ? -1 : 0;
        if (c !== 0) this.emit({ type: "say", words: words(g), gagl: true });
      }
    }

    // --- minimums ---
    if (this.mins > 0) {
      if (thru(this.mins + 100) < 0) this.emit({ type: "say", words: "Approaching minimums" });
      if (thru(this.mins) < 0 && !this.minsHit) {
        this.minsHit = true; this.emit({ type: "say", words: "Minimums" });
        if (this.armed) {
          this.armed = false; this.wasArmed = false; this.got = false; this.close = false;
          this.chimeReady = gap > s.near; this.farReady = gap > 200;
        }
      }
      if (this.minsHit && real > this.mins + 50) this.minsHit = false;
    }
  };

  // What the pilot does
  E.choose = function (n) { this.s.sel = Math.min(17900, Math.max(0, n)); this.alertsOff = false; this.litUntil = 0; };
  E.cancelAlerts = function () { this.alertsOff = true; this.mins = 0; this.armed = false; this.litUntil = 0; this.emit({ type: "hush" }); };
  E.resumeAlerts = function () { this.alertsOff = false; this.blind = true; };
  E.setMins = function (n) { this.mins = n; if (n === 0) this.armed = false; };
  E.arm = function (on) { this.armed = on && this.mins > 0; };
  E.setMode = function (basic) {
    this.s.basic = basic; this.endHold(); this.holdEnded = false; this.endCheck(); this.jump = true; this.settle = true;
    if (!basic) { this.got = false; this.lastSel = null; }
  };
  E.startHold = function () { if (!this.hasAltitude) return; this.held = this.alt; this.holdOut = false; this.holdEnded = false; this.settle = false; };
  E.endHold = function () { this.held = null; if (this.holdOut) { this.holdOut = false; this.emit({ type: "checkOver" }); } };

  // The colors of your altitude and of the selected altitude (Look in App/Tape.swift).
  // ink: white, green, amber, magenta or dim. solid: the box is filled. sel: the color of the selected altitude.
  E.look = function () {
    if (this.s.basic) {
      return { ink: this.held === null ? "white" : this.holdOut ? "amber" : "green", solid: this.held !== null && !(this.holdOut && !this.flashOn), sel: "magenta" };
    }
    var gap = Math.abs(this.alt - this.s.sel);
    var ink = this.alertsOff ? "dim" : this.minsHit || this.checking ? "amber" : this.got && gap <= 100 ? "green" :
      !this.got && !this.quiet && gap <= this.s.near ? "magenta" : "white";
    return { ink: ink, solid: ink === "green" || ink === "amber" && this.flashOn, sel: this.checking ? "amber" : this.got ? "white" : "magenta" };
  };

  // ---- VNAV (App/Nav.swift) ----
  // The route is a straight line, so a place is one number: NM from the departure.
  // stops: [{name, at}]. A crossing is {stop, name, alt, limit: "exact" | "above" | "below", rate in ft/min}; stop is its place in stops.
  function Nav(stops, crossings, emit) {
    this.stops = stops; this.acts = crossings.slice(); this.emit = emit;
    this.active = 1; this.gs = 0; this.base = 0; this.x = 0; this.clock = 0; this.planAt = 0; this.plan = [];
    this.live = null; this.showPath = false; this.grown = false; this.dev = 0;
    this.begun = null; this.zoomed = null; this.said = ""; this.above = "";
  }
  var N = Nav.prototype;
  // NM to a crossing, less than zero once it is behind you
  N.at = function (c) { return this.stops[c.stop].at - this.x; };
  // A climb is refused only for the waypoint you are flying to
  N.refuses = function (stop) { return stop === this.active; };

  // Sets the crossings, in flight. They are worked out at once, and then once a second.
  N.load = function (crossings) { this.acts = crossings.slice(); this.planAt = this.clock; this.plan = this.chain(); };

  // How one crossing works out, from the altitude and place before it
  N.solve = function (c, from, pos) {
    var d = this.at(c), lose = from - c.alt, tod = d - lose / c.rate * this.gs / 60, o = { c: c, at: d, from: from };
    o.kind = d <= 0 ? "behind" : lose < 0 ? "climb" : d <= pos ? "same" : lose === 0 ? "level" : tod < pos ? "tight" : "descend";
    if (o.kind === "tight") o.need = Math.ceil(lose / ((d - pos) / this.gs * 60) / 10) * 10;
    return o;
  };

  // All the crossings together, in the order you reach them. "Or above" and "or below" wait until the next real descent is known.
  N.chain = function () {
    var me = this, alt = this.base, pos = 0, wait = [];
    var out = this.acts.map(function (c) { return { c: c, at: me.at(c), from: alt, kind: "descend" }; }).sort(function (a, b) { return a.at - b.at; });
    function pass(i) { out[i] = { c: out[i].c, at: out[i].at, from: alt, kind: "met" }; }
    function settle(i) {
      var o = out[i].c, d = out[i].at, a = o.alt, begin = Math.max(pos, d - (alt - a) / o.rate * me.gs / 60);
      function height(w) { return a >= alt || out[w].at <= begin ? alt : alt - (alt - a) * (out[w].at - begin) / (d - begin); }
      var bad = a < alt ? wait.findIndex(function (w) { return out[w].c.limit === "above" && height(w) < out[w].c.alt - 1; }) : -1;
      if (bad >= 0) {
        var hold = wait[bad], rest = wait.slice(bad + 1);
        wait = wait.slice(0, bad); settle(hold); wait = rest; settle(i); return;
      }
      wait.forEach(pass);
      wait = [];
      if (a > alt && !me.refuses(o.stop) && d > pos) { out[i] = { c: o, at: d, from: alt, kind: "later" }; alt = a; pos = d; return; }
      out[i] = me.solve(o, alt, pos);
      alt = Math.min(alt, a); pos = Math.max(pos, d);
    }
    out.forEach(function (x, i) {
      if (x.at <= 0) out[i] = me.solve(x.c, alt, pos);
      else if (x.c.limit === "above" && alt >= x.c.alt || x.c.limit === "below" && alt <= x.c.alt) wait.push(i);
      else settle(i);
    });
    wait.forEach(pass);
    return out;
  };

  // i: {dt, x, gs, real, sel, vs, alertsOn}
  N.step = function (i) {
    this.clock += i.dt; this.x = i.x;
    this.gs = this.gs === 0 ? i.gs : this.gs + (i.gs - this.gs) * Math.min(1, i.dt / 8);
    this.base = Math.max(round(i.real / 100) * 100, i.sel);
    // Within 0.02 NM of a waypoint counts as over it
    while (this.active < this.stops.length - 1 && this.stops[this.active].at - this.x <= 0.02) { this.active++; this.planAt = -1e9; }
    var me = this, n = this.acts.length;
    this.acts = this.acts.filter(function (c) { return !(me.at(c) <= 0 || c.stop < me.active); });
    if (this.acts.length !== n) this.planAt = -1e9;
    if (this.clock - this.planAt >= 1) { this.planAt = this.clock; this.plan = this.chain(); }
    this.guide(i);
  };

  // What VNAV says now: the large words, their color, the small lines, the path scale and the voice
  N.guide = function (i) {
    var me = this, real = i.real;
    var lower = this.plan.some(function (o) { return me.at(o.c) > 0 && o.kind !== "climb" && o.c.alt < real; });
    var ok = this.plan.filter(function (o) { return (o.kind !== "climb" || !lower) && o.kind !== "behind"; });
    var need = ok.filter(function (o) { return o.kind !== "met"; });
    var use = need.length ? need : ok.length ? ok : this.plan;
    var k = use.findIndex(function (o) { return me.at(o.c) > 0; });
    if (k < 0) { this.showPath = false; this.grown = false; this.above = ""; this.live = null; return; }
    var perMin = this.gs / 60;
    if (real < use[k].c.alt - 50 && !this.refuses(use[k].c.stop)) {
      for (var j = k + 1; j < use.length; j++) {
        var x = use[j].c;
        if (x.alt < real - 50 && (this.begun === x.stop || real - x.alt - this.at(x) / perMin * Math.max(1, x.rate) >= -500)) { k = j; break; }
      }
    }
    // d is how far above the path you are. Less than zero: the path is still above you, so the descent hasn't started.
    var c = use[k].c, alt = c.alt, rate = Math.max(1, c.rate), away = this.at(c), d = real - (alt + away / perMin * rate), sel = i.sel;
    this.dev = d;
    var there = Math.abs(real - alt) <= 50 || c.limit === "below" && real < alt, low = !there && real < alt;
    var climbing = low && (sel > alt || !this.refuses(c.stop) && this.begun !== c.stop);
    var down = i.vs < -100 && d > -1000 && !there && !low;
    var wait = !there && real > alt && c.limit !== "above" && sel > alt && (down || d >= -rate);
    function ten(v) { return num(round(Math.abs(v) / 10) * 10) + " ft"; }
    var l = { label: "", big: "", ink: "magenta", solid: false, flash: false, stop: c.stop, name: c.name, alt: alt, limit: c.limit, rows: [], note: "" };
    if (climbing) { l.label = "VNAV starts above"; l.big = num(alt) + " ft"; l.ink = "white"; }
    else if (low) { l.label = "Below crossing by"; l.big = ten(alt - real); l.ink = "amber"; }
    else if (wait) { l.label = "Selected altitude"; l.big = "SET " + num(alt); l.ink = "amber"; l.solid = true; }
    else if (there) { l.label = "Crossing in"; l.big = clock(away / perMin * 60); l.ink = "green"; }
    else if (down) {
      if (Math.abs(d) <= 100) { l.label = "Path"; l.big = "ON PATH"; l.ink = "green"; }
      else { l.label = d > 0 ? "Too high by" : "Below path by"; l.big = ten(d); l.ink = Math.abs(d) > 500 ? "amber" : "magenta"; }
    } else if (d >= 0) { l.label = "Now"; l.big = "DESCEND"; l.solid = true; }
    else { l.label = "Descend in"; l.big = clock(-d / rate * 60); }
    l.flash = d >= 500 && (wait || !climbing && !low && !there);
    if (!i.alertsOn) { l.label = "Alerts are off"; l.big = "VNAV OFF"; l.ink = "white"; l.solid = false; l.flash = false; }
    var started = down || !there && !low && d >= 0;
    if (started || there) this.begun = c.stop; else if (this.begun !== c.stop) this.begun = null;
    if (started) this.zoomed = c.stop; else if (!(there && this.zoomed === c.stop)) this.zoomed = null;
    started = this.zoomed !== null;
    // the small lines
    var near = away < 0.05, vs = num(Math.max(0, round(-i.vs / 10) * 10)) + " fpm";
    var toMake = near ? "\u2212" : num(Math.max(0, round((real - alt) / (away / perMin) / 10) * 10)) + " fpm";
    var vb = near || low || there ? [] : [["V/B", (Math.atan((real - alt) / (away * 6076.12)) * 180 / Math.PI).toFixed(1) + "\u00B0"]];
    l.rows = there || low ? [["Distance", away.toFixed(0) + " NM"], ["V/S now", vs]] :
      started ? [["V/S", toMake], ["V/S now", vs]].concat(vb) :
      [["Descent", Math.max(0, -d / rate * perMin).toFixed(0) + " NM"], ["V/S", toMake]].concat(vb);
    if (k + 1 < use.length) { var t = use[k + 1].c; l.note = "Then " + t.name + " " + num(t.alt) + " ft" + (t.limit === "exact" ? "" : " or " + t.limit); }
    this.live = l;
    // the path scale beside the tape
    var showNear = i.alertsOn && !there && !low && !wait && Math.abs(d) <= 500 * (this.grown ? 1.2 : 1);
    this.grown = showNear;
    this.showPath = showNear || i.alertsOn && !there && !wait && down;
    // the voice
    var id = c.stop + " " + c.alt, high = real > alt + 50, dn = i.vs < -100;
    if (!i.alertsOn) { this.above = ""; return; }
    if (high && !dn && d >= -500 && d < 0 && this.said !== id) { this.said = id; this.emit({ type: "say", words: "Approaching Vee Nav Path" }); }
    if (high && d >= 0) this.said = id;
    if (high && d >= 500 && !wait) {
      if (this.above !== id) { this.above = id; this.emit({ type: "say", words: "Descend now, above Vee Nav Path" }); }
    } else if (this.above && (!high || d < 400)) this.above = "";
  };

  root.AltitudeRules = { Engine: Engine, Nav: Nav, num: num, words: words, clock: clock };
})(typeof window === "undefined" ? module.exports : window);
