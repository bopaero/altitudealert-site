// Flies the simulator without a browser, for compare.sh.
//   node fly.js story <scene>        prints each alert of that scene, with the time, the place and the altitude
//   node fly.js log <in> <out> <n>   flies every scene and n flights with a pilot who presses keys at random. <in> gets what
//                                    the airplane did, <out> what the simulator's rules made of it, one line for each step
const fs = require("fs"), { AltitudeFlight: A } = require("../../assets/sim-flight.js");
const [, , what, ...rest] = process.argv;

// what the app shows and says after a step, as one line. main.swift writes the same line from the real app code
const line = (f, ev) => {
  const e = f.engine, n = f.nav, l = n.live, k = e.look();
  return [e.alt, +e.got, +e.checking, +e.holdOut, +e.minsHit, +e.armed, +e.selLit, +e.mineHot, k.ink, +k.solid, k.sel, +n.showPath,
    l ? [l.label, l.big, l.ink, +l.solid, +l.flash, l.name, l.note, l.rows.map(r => r.join("=")).join(",")].join("|") : "-", ev.join(";")].join("\t");
};
const word = e => e.type === "say" ? e.words : e.type === "check" ? `check ${e.high ? "high" : "low"} ${e.by}` : e.type;

if (what === "story") {
  var real = 0, f = new A.Flight(rest[0], e => { if (e.type !== "checkOver" && e.type !== "hush") console.log(`${real.toFixed(0).padStart(4)} s  ${f ? f.x.toFixed(1) : "-"} NM  ${f ? f.engine.alt : "-"} ft  ${word(e)}`); });
  while (!f.over && real < 400) { real += 0.1 / f.pace(); f.step(); }
  console.log("ends:", f.over || "still flying", real.toFixed(0) + " s", f.x.toFixed(1), Math.round(f.alt));
} else {
  const [inn, out, count] = rest, a = [], b = [];
  // the same "random" numbers every time, so a difference can be found again
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = x => x[Math.floor(rnd() * x.length)];
  function fly(scene, wild) {
    let ev = [], did = [], f;
    const s = A.SCENES[scene];
    f = new A.Flight(scene, e => ev.push(word(e)));
    // every way to change the app goes through here, so that the real code gets the same keys at the same moment
    const e = f.engine;
    for (const [k, w] of [["choose", "sel"], ["setMins", "mins"], ["arm", "arm"], ["cancelAlerts", "cancel"], ["resumeAlerts", "resume"], ["setMode", "mode"], ["startHold", "hold"], ["endHold", "unhold"]]) {
      const was = e[k].bind(e); let inside = false;
      e[k] = v => { if (!e.busy) did.push(w + " " + (v === undefined ? "" : Number(v))); const b = e.busy; e.busy = true; was(v); e.busy = b; };
    }
    // the rules end a hold by themselves too. That is not a key
    const pl = f.plan.bind(f); f.plan = () => { did.push("plan"); pl(); };
    const st = e.step.bind(e); e.step = (d, ft) => { e.busy = true; st(d, ft); e.busy = false; };
    a.push(`new ${s.sel} ${+!!s.basic}`);
    const put = () => { a.push([f.alt, f.x, f.vs, f.field(), did.join(",")].join("\t")); b.push(line(f, ev)); ev = []; did = []; };
    put();
    for (let i = 0; i < 24000 && !f.over; i++) {
      if (wild && rnd() < 0.004) f.pull(pick([-1, -1, 0, 1, 1]));
      if (wild && rnd() < 0.0015) f.give();
      if (wild && f.alt < 1500 && f.want < 0) f.want = 500;
      if (wild && rnd() < 0.002) {
        const j = pick(["sel", "sel", "sel", "mins", "arm", "off", "on", "mode", "hold", "end"]);
        if (j === "sel") e.choose(e.s.sel + pick([-1000, 1000, -100, 100, -2000, 2000]));
        if (j === "mins") e.setMins(pick([0, 1000, 1300, 3400, 6000]));
        if (j === "arm") e.arm(!e.armed);
        if (j === "off") e.cancelAlerts();
        if (j === "on" && e.alertsOff) e.resumeAlerts();
        if (j === "mode" && rnd() < 0.3) e.setMode(!e.s.basic);
        if (j === "hold" && e.s.basic) e.startHold();
        if (j === "end" && e.s.basic && e.held !== null) e.endHold();
      }
      f.step(); put();
    }
  }
  Object.keys(A.SCENES).forEach(s => fly(s, false));
  for (let i = 0; i < +count; i++) fly(pick(Object.keys(A.SCENES)), true);
  fs.writeFileSync(inn, a.join("\n") + "\n"); fs.writeFileSync(out, b.join("\n") + "\n");
}
