// THE SIMULATED FLIGHT ON THE HOME PAGE
//
// What it is: the airplane, the ground, the route, and the autopilot that shows each feature. It uses the app's rules from
//   sim-rules.js and draws nothing, so tests/sim can fly it without a browser. sim.js draws it.
// The flight: KLUK (Cincinnati) to KIND (Indianapolis), with crossings at MILAN and MILES. The places are spaced for a good
//   demonstration, not for navigation.
//
// Feet, nautical miles, and seconds of the simulated flight. One step is a tenth of a second, as in the app.
(function (root, R) {
  "use strict";

  var ROUTE = [{ name: "KLUK", at: 0, ft: 482 }, { name: "MILAN", at: 50 }, { name: "MILES", at: 64 }, { name: "KIND", at: 83, ft: 797 }];
  var CROSSINGS = [
    { stop: 1, name: "MILAN", alt: 8000, limit: "exact", rate: 700 },
    { stop: 2, name: "MILES", alt: 5000, limit: "below", rate: 700 }
  ];
  var KNOTS = 160, TOP = 15800;            // ground speed, and as high as this airplane goes
  var DA = 1000;                           // decision altitude at KIND, about 200 ft above the runway
  var SLOPE = 318.4;                       // a 3 degree approach, in feet for each mile
  var FINAL = 83 - (3000 - 797) / SLOPE;   // where that approach leaves 3,000 ft
  // The ground, as [mile, feet]. Level at both airports.
  var GROUND = [[-5, 482], [4, 482], [10, 760], [18, 640], [27, 930], [36, 760], [46, 980], [56, 800], [66, 930], [76, 797], [95, 797]];
  function ground(x) {
    for (var i = 1; i < GROUND.length; i++) {
      var a = GROUND[i - 1], b = GROUND[i];
      if (x <= b[0]) return a[1] + (b[1] - a[1]) * Math.max(0, x - a[0]) / (b[0] - a[0]);
    }
    return 797;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // Where each button at the top starts. `leg` is how far the autopilot has come: see fly().
  var SCENES = {
    whole: { x: 0, alt: 482, vs: 1500, sel: 4000, leg: "first" },
    altitude: { x: 3.6, alt: 2650, vs: 1500, sel: 4000, leg: "first" },
    drift: { x: 8, alt: 4000, vs: 0, sel: 4000, leg: "first" },
    vnav: { x: 27.6, alt: 13000, vs: 0, sel: 13000, leg: "cruise" },
    minimums: { x: 74.4, alt: 3000, vs: 0, sel: 3000, leg: "down" },
    gagl: { x: 0, alt: 482, vs: 1500, sel: 4000, leg: "first" },
    oxygen: { x: 21, alt: 11200, vs: 1500, sel: 13000, leg: "cruise" },
    mine: { x: 50 - 2800 / 262.5, alt: 10800, vs: -700, sel: 8000, leg: "down" },
    basic: { x: 12, alt: 4500, vs: 0, sel: 4500, leg: "first", basic: true }
  };

  // on(event) gets every alert as it happens
  function Flight(scene, on) {
    var s = SCENES[scene], me = this;
    this.scene = scene; this.x = s.x; this.alt = s.alt; this.vs = s.vs; this.want = s.vs; this.t = 0; this.leg = s.leg;
    this.auto = true; this.over = ""; this.wait = 0; this.sway = 0; this.quietAt = -99;
    function emit(e) { me.quietAt = e.type === "say" || e.type === "chime" || e.type === "check" ? me.t : me.quietAt; on(e); }
    this.engine = new R.Engine(emit);
    this.engine.s.sel = s.sel;
    this.engine.s.mineOn = !s.basic; this.engine.s.mineAlt = 10000;
    this.engine.s.basic = !!s.basic;
    this.nav = new R.Nav(ROUTE, [], emit);
    this.planned = !!s.basic;   // the crossings are set, or this scene has none
    this.sense();
    // Starting on altitude is where this scene begins, not something to announce
    this.quietAt = -99;
  }
  var F = Flight.prototype;

  F.plan = function () { this.planned = true; this.nav.load(CROSSINGS); };
  F.field = function () { return this.x < 41.5 ? 482 : 797; };   // the departure's field, then the destination's
  // The app takes its reading: the altitude alerts first, then VNAV, as in the app
  F.sense = function () {
    var e = this.engine;
    e.field = this.field();
    e.step(0.1, this.alt);
    this.nav.step({ dt: 0.1, x: this.x, gs: KNOTS, real: e.real, sel: e.s.sel, vs: this.vs, alertsOn: !e.alertsOff && !e.s.basic });
  };

  F.step = function () {
    if (this.over) return;
    this.t += 0.1;
    // The crossings go in once you are cleared above the first one. VNAV only goes down, so before that it would refuse them.
    if (!this.planned && !this.engine.s.basic && this.nav.base > 8000 && this.x < 49) this.plan();
    if (this.auto) this.fly();
    // the airplane answers the controls within a few seconds
    this.vs += clamp(this.want - this.vs, -60, 60);
    this.alt = Math.min(TOP, this.alt + this.vs / 600);
    if (this.alt === TOP && this.want > 0) { this.want = 0; this.vs = 0; }
    this.x += KNOTS / 36000;
    var g = ground(this.x);
    if (this.alt <= g && this.vs < 0) { this.alt = g; this.vs = 0; this.want = 0; this.over = Math.abs(this.x - 83) < 1.2 ? "landed" : "down"; }
    else if (this.x > 86) this.over = "past";
    this.sense();
  };

  // ---- The autopilot ----
  // It works from where the airplane is, so it can take over again at any time.
  // goal(): climb or descend to an altitude and level off there
  F.goal = function (a, up, dn) {
    var g = a - this.alt;
    this.want = Math.abs(g) < 8 ? 0 : clamp(g * 4, -dn, up);
  };
  F.fly = function () {
    var e = this.engine, n = this.nav, t = this.t, sel = e.s.sel;
    if (e.alertsOff) e.resumeAlerts();
    if (e.s.basic) return this.flyBasic();
    // The legs, by distance, so a flight that was hand flown joins at the right one
    if (this.leg === "first" && this.x > 14) this.leg = "cruise";
    if (this.leg !== "down" && this.x > 31.2) { this.leg = "down"; if (sel > 8000) e.choose(8000); }

    if (this.leg === "first") {
      // Up to 4,000. Level there, the airplane sinks until the Deviation alert sounds. Then back, and on up.
      if (sel !== 4000) e.choose(4000);
      if (!e.got) { this.goal(4000, 1500, 1000); this.wait = t; return; }
      if (this.sway === 0) { this.goal(4000, 500, 500); if (t - this.wait > 22) this.sway = 1; }
      else if (this.sway === 1) { this.want = -350; if (e.checking) { this.sway = 2; this.wait = t; } }
      else if (this.sway === 2) { if (t - this.wait > 9) this.goal(4000, 700, 700); else this.want = -100; if (this.want > 0 && this.alt > 3975) { this.sway = 3; this.wait = t; } }
      else { this.goal(4000, 500, 500); if (t - this.wait > 14) this.leg = "cruise"; }
      return;
    }
    if (this.leg === "cruise") {
      // Up to 13,000. After "Approaching VNAV path", the lower altitude is selected.
      if (n.said && n.said.indexOf("1 ") === 0 && this.x > 25) {
        if (!this.told) this.told = t;
        if (t - this.told > 20) { e.choose(8000); this.leg = "down"; this.told = 0; }
      } else if (sel !== 13000) e.choose(13000);
      this.goal(13000, 1500, 1000);
      return;
    }
    // Down: the next crossing, then 3,000, then the approach
    var next = this.x < 50 ? 8000 : this.x < 64 ? 5000 : 3000;
    if (this.x < 76.3 && sel !== next) { if (!this.told) this.told = t; if (t - this.told > 14 || sel < next) { e.choose(next); this.told = 0; } }
    var l = n.live, d = n.dev;
    if (this.x >= 71 && e.mins === 0 && !e.minsHit && this.x < 82) { e.setMins(DA); if (Math.abs(this.alt - 3000) < 300) e.arm(true); }
    if (this.x >= FINAL - 0.1 || this.x > 64 && this.alt < 2900 && this.x > 75) {
      // the approach: a straight line to the runway
      var line = 797 + (83 - this.x) * SLOPE;
      this.want = clamp(-SLOPE * KNOTS / 60 - (this.alt - line) * 5, -1600, 0);
    } else if (l && sel <= l.alt && this.alt > l.alt) {
      // on a VNAV path: level until it comes down to the airplane, then along it, then level at the crossing
      if (d < -40 && this.vs > -120) this.want = 0;
      else if (this.alt - l.alt < 25) this.goal(l.alt, 500, 700);
      else this.want = clamp(-700 - d * 4, -1500, -200);
    } else this.goal(Math.min(sel, l && sel > l.alt ? this.alt : sel), 1500, 900);
  };
  // BASIC: hold the altitude, drift past the limit, come back, and then the other way
  F.flyBasic = function () {
    var e = this.engine, t = this.t;
    if (e.held === null) { this.want = 0; if (t - this.wait > 30) { e.startHold(); this.wait = t; this.sway = 0; } return; }
    var side = Math.floor(this.sway / 3) % 2 ? 1 : -1, part = this.sway % 3;
    if (part === 0) { this.goal(e.held, 400, 400); if (t - this.wait > 35) this.sway++; }
    else if (part === 1) { this.want = side * 300; if (e.holdOut) { this.sway++; this.wait = t; } }
    else { if (t - this.wait > 9) this.goal(e.held, 600, 600); else this.want = side * 80; if (t - this.wait > 12 && Math.abs(this.alt - e.held) < 20) { this.sway++; this.wait = t; } }
  };

  // The visitor takes the controls: each press is 500 ft a minute more. 0 levels off.
  F.pull = function (dir) {
    this.auto = false;
    var now = Math.round(this.want / 500) * 500;
    this.want = dir === 0 ? 0 : clamp(dir * now < 0 ? 0 : now + dir * 500, -2000, 2000);
  };
  F.give = function () { this.auto = true; this.told = 0; this.wait = this.t; if (this.sway === 1) this.sway = 0; };

  // How many times faster than real life to run. Slower around an alert, so it can be heard and seen, and close to an altitude.
  F.pace = function () {
    var e = this.engine, close = e.s.basic ? e.held !== null : Math.abs(this.alt - e.s.sel) < 450 && Math.abs(this.vs) > 100;
    if (this.t - this.quietAt < 14) return 4;
    if (e.checking || e.holdOut) return 4;
    return close ? 6 : this.auto ? 15 : 9;
  };

  root.AltitudeFlight = { Flight: Flight, ROUTE: ROUTE, CROSSINGS: CROSSINGS, SCENES: SCENES, ground: ground, KNOTS: KNOTS, DA: DA, SLOPE: SLOPE, FINAL: FINAL };
})(typeof window === "undefined" ? module.exports : window, typeof window === "undefined" ? require("./sim-rules.js").AltitudeRules : window.AltitudeRules);
