// THE REAL APP'S SIDE OF THE SIMULATOR TEST
//
// Flies the app's own Engine and Nav through what the simulator's airplane did (the <in> file from fly.js), and writes one
// line for each step: what the app shows and says. compare.sh then checks that the simulator wrote exactly the same.

import Foundation

let lines = try! String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8).split(separator: "\n", omittingEmptySubsequences: true)
var out = ""
var said: [String] = []
var e = Engine()
var n = Nav()

/// An alert in the words fly.js uses.
func hear(_ x: AlertEvent) {
    switch x {
    case .chime: said.append("chime")
    case .say(let w): said.append(w)
    case .check(let high, let by): said.append("check \(high ? "high" : "low") \(by)")
    case .checkOver: said.append("checkOver")
    case .hush: said.append("hush")
    }
}

/// The route is a straight line north, so a mile along it is a sixtieth of a degree in the app's own measure.
let one = Geo.nm(Spot(lat: 0, lon: -84), Spot(lat: 1, lon: -84))
func spot(_ nm: Double) -> Spot { Spot(lat: 20 + nm / one, lon: -84) }

/// A new flight: the settings a pilot starts with, and the simulator's route and crossings.
func begin(_ sel: Int, _ basic: Bool) {
    e = Engine()
    var s = Setup()
    s.sel = sel
    s.basic = basic
    s.mineOn = !basic
    s.mineAlt = 10000
    e.s = s
    e.emit = hear
    n = Nav()
    n.emit = hear
    guard !basic else { return }
    let route: [(String, Double, Waypoint.Kind)] = [("KLUK", 0, .airport), ("MILAN", 50, .fix), ("MILES", 64, .fix), ("KIND", 83, .airport)]
    n.load(route.map { Stop(id: n.key(), w: Waypoint(id: $0.0, at: spot($0.1), kind: $0.2)) }, source: "")
}

/// The two crossings, set in flight.
func plan() {
    var a = Crossing(stop: n.stops[1].id, name: "MILAN", alt: 8000)
    a.rate = 700
    var b = Crossing(stop: n.stops[2].id, name: "MILES", alt: 5000, limit: .below)
    b.rate = 700
    precondition(n.execute(a, nil) && n.execute(b, nil), "the app refused the simulator's crossings")
}

let ink: [Live.Ink: String] = [.white: "white", .magenta: "magenta", .green: "green", .amber: "amber"]
func yes(_ b: Bool) -> String { b ? "1" : "0" }

for l in lines {
    if l.hasPrefix("new ") {
        let w = l.split(separator: " ")
        begin(Int(w[1])!, w[2] == "1")
        said = []
        continue
    }
    let c = l.split(separator: "\t", omittingEmptySubsequences: false).map(String.init)
    // the keys that were pressed since the last step
    for k in c[4].split(separator: ",") {
        let w = k.split(separator: " ")
        let v = w.count > 1 ? Int(w[1])! : 0
        switch w[0] {
        case "plan": plan()
        case "sel": e.choose(v)
        case "mins": e.setMins(v)
        case "arm": e.arm(v == 1)
        case "cancel": e.cancelAlerts()
        case "resume": e.resumeAlerts()
        case "mode": e.setMode(basic: v == 1)
        case "hold": e.startHold()
        case "unhold": e.endHold()
        default: preconditionFailure("unknown key \(k)")
        }
    }
    // the altitude alerts, then VNAV, in the order of App/Model.swift
    e.autoFieldFt = Double(c[3])!
    e.step(0.1, sensorFt: Double(c[0])!)
    n.step(
        .init(
            dt: 0.1, pos: spot(Double(c[1])!), gs: 160, flying: true, real: e.real, sel: e.s.sel, vs: Double(c[2])!, ok: !e.unusable,
            alertsOn: !e.alertsOff && !e.s.basic, voice: true))
    // The colors, by the rule in App/Tape.swift. That file needs the screens, so its rule is written out again here.
    let gap = abs(e.alt - e.s.sel)
    var box = "", solid = false, sel = "magenta"
    if e.s.basic {
        box = e.held == nil ? "white" : e.holdOut ? "amber" : "green"
        solid = e.held != nil && !(e.holdOut && !e.flashOn)
    } else {
        sel = e.checking ? "amber" : e.got ? "white" : "magenta"
        box =
            e.alertsOff
            ? "dim"
            : e.minsHit || e.checking ? "amber" : e.got && gap <= 100 ? "green" : !e.got && !e.quiet && gap <= e.s.near ? "magenta" : "white"
        solid = box == "green" || box == "amber" && e.flashOn
    }
    var live = "-"
    if let v = n.live {
        live = [
            v.label, v.big, ink[v.ink]!, yes(v.solid), yes(v.flash), v.name, v.note, v.rows.map { $0.a + "=" + $0.b }.joined(separator: ","),
        ].joined(separator: "|")
    }
    out +=
        [
            "\(e.alt)", yes(e.got), yes(e.checking), yes(e.holdOut), yes(e.minsHit), yes(e.armed), yes(e.selLit), yes(e.mineHot), box, yes(solid),
            sel, yes(n.showPath), live, said.joined(separator: ";"),
        ].joined(separator: "\t") + "\n"
    said = []
}
try! out.write(toFile: CommandLine.arguments[2], atomically: true, encoding: .utf8)
