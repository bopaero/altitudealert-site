// node worker/weekly/weekly.test.mjs [sample.html]   Made-up numbers, a real SQLite database in memory, nothing is sent.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, writeFileSync } from "node:fs";
import * as L from "./lib.js";
import { web, run } from "./job.js";

// ---- Days: Pacific, Monday to Sunday ----
for (const [t, w] of [["2027-01-11T12:20Z", "2027-01-04"], ["2027-01-17T23:20Z", "2027-01-04"], ["2027-01-18T12:20Z", "2027-01-11"], ["2027-01-11T07:20Z", "2026-12-28"], ["2027-07-12T12:20Z", "2027-07-05"]])
  assert.equal(L.lastWeek(new Date(t)), w, t);

// ---- What a page sends is checked ----
const v = (b, bot) => L.visit({ path: "/", view: "phone", first: true, did: [], spots: [], ...b }, bot);
assert.deepEqual(v({ did: ["sim", "sim", "evil", "__proto__"], spots: [0, 9, 9, 10, -1, 1.5, "3"] }), { path: "/", view: "phone", names: ["visits", "sim"], spots: { 0: 1, 9: 2 } });
for (const [p, want] of [["/index.html", "/"], ["/about", "/about/"], ["/privacy.html", "/privacy/"], ["/eula", "/eula/"], ["/guide/index.html", "/guide/"], ["/guide/vnav.html", "/guide/vnav.html"], ["missing", "missing"], ["/secret?x=1", "other"], ["constructor", "other"]])
  assert.equal(v({ path: p }).path, want, p);
assert.deepEqual(v({ first: false, did: ["form_sent"] }).names, ["form_sent"]);   // a later message is not a second visit
assert.deepEqual(v({ did: ["sim"], spots: [1] }, true), { path: "/", view: "phone", names: ["robots"], spots: {} });
assert.deepEqual(v({ robot: true }).names, ["robots"]); assert.equal(v({ robot: true, first: false }), null);
for (const bad of [null, 1, "x", {}, { path: 3 }]) assert.equal(L.visit(bad), null);

// ---- The database, as in Cloudflare ----
const db = new DatabaseSync(":memory:");
for (const f of ["../report/schema.sql", "./schema.sql"]) db.exec(readFileSync(new URL(f, import.meta.url), "utf8"));
const DB = {
  prepare: (q) => { const s = db.prepare(q); const f = (a) => ({ bind: (...x) => f(x), run: async () => s.run(...a), all: async () => ({ results: s.all(...a) }) }); return f([]); },
  batch: async (list) => { for (const s of list) await s.run(); },
};
const sent = []; let broken = false;
const env = { DB, REPORT_FROM: "a@example.com", REPORT_TO: "b@example.com", send: async (raw) => { if (broken) throw new Error("mail is down"); sent.push(raw); } };

// ---- Counting through the front door ----
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) Version/27.0 Mobile/15E148 Safari/604.1";
const post = async (body, h = {}, method = "POST") => {
  const waits = [];
  const res = await web(new Request("https://w.example/v", { method, body: method === "POST" ? body : undefined, headers: { Origin: "https://www.altitudealertapp.com", "User-Agent": UA, ...h } }), env, { waitUntil: (p) => waits.push(p) }, new Date("2027-01-05T07:30Z"));
  await Promise.all(waits); return res.status;
};
const body = JSON.stringify({ path: "/", view: "phone", first: true, did: ["scroll_25"], spots: [4, 4] });
assert.equal(await post(body), 204); assert.equal(await post(body), 204);
assert.equal(await post(body, { Origin: "https://elsewhere.example" }), 404); assert.equal(await post(body, {}, "GET"), 404);
assert.equal(await post("{not json"), 204); assert.equal(await post(JSON.stringify({ path: "/" + "x".repeat(2000) })), 204);
assert.equal(await post(body, { "User-Agent": "Googlebot/2.1" }), 204);
const rows = () => db.prepare("SELECT day, path, view, name, n FROM visits ORDER BY name").all().map((r) => Object.values(r).join(" "));
assert.deepEqual(rows(), ["2027-01-04 / phone robots 1", "2027-01-04 / phone scroll_25 2", "2027-01-04 / phone visits 2"]);   // 11:30 PM Pacific on Jan 4
assert.equal(db.prepare("SELECT n FROM spots WHERE y = 4").get().n, 4);
for (let i = 0; i < 30; i++) await post(body, { "CF-Connecting-IP": "192.0.2.1" });
assert.equal(db.prepare("SELECT n FROM visits WHERE name = 'visits'").get().n, 22, "one address counts at most 20 times a minute");
db.exec("DELETE FROM visits; DELETE FROM spots");

// ---- Nothing is mailed before counting has begun ----
const monday = new Date("2027-01-11T12:20Z");
assert.equal(await run(env, monday), "counting hasn't begun"); assert.equal(sent.length, 0);

const put = (day, path, view, o) => { for (const [k, n] of Object.entries(o)) db.prepare("INSERT INTO visits VALUES (?,?,?,?,?)").run(day, path, view, k, n); };
const click = (...a) => db.prepare("INSERT INTO clicks VALUES (?,?,?,?)").run(...a);
const read = (raw) => raw.split("base64\r\n\r\n").slice(1).map((s) => Buffer.from(s.split("\r\n--")[0], "base64").toString());

// ---- First week: began on the Wednesday, so it says so and compares with nothing ----
put("2027-01-06", "/", "phone", { visits: 12, scroll_25: 9, scroll_50: 7, scroll_100: 3, sim: 5, robots: 2 });
put("2027-01-10", "/contact/", "desktop", { visits: 6, scroll_25: 6, form_started: 5 });
put("2027-01-07", "/about/", "desktop", { visits: 200 });                 // a burst
put("2027-01-11", "/", "phone", { visits: 99, scroll_25: 60 });                          // too new
click("2027-01-04", "store", "home", 3); click("2027-01-08", "store", "footer", 1); click("2027-01-08", "fbstore", "facebook", 2);
db.prepare("INSERT INTO spots VALUES (?,?,?,?)").run("2027-01-06", "/", 3, 7);
broken = true; await assert.rejects(run(env, monday)); broken = false;
assert.equal(await run(env, monday), "sent 2027-01-04");                  // a failed mail is tried again
assert.equal(await run(env, monday), "already sent"); assert.equal(sent.length, 1);
let [text, html] = read(sent[0]);
assert.match(text, /Page visits: 18 \(week before –, 4-week average –\)/); assert.match(text, /Visits on phones: 12 /);
assert.match(text, /began on Jan 6, so this week isn't complete/); assert.match(text, /200 visits came in one-day bursts/);
assert.match(text, /5 people started the contact form and nobody sent it/); assert.match(text, /used on the website: home page 3, foot of a page 1/);
assert.match(text, /App Store clicks from Facebook posts: 2/); assert.match(text, /Home: 0 0 0 7 0/); assert.match(text, /2 visits by robots/);

// ---- Second and third week: compared only with weeks that were counted in full ----
assert.equal(await run(env, new Date("2027-01-18T12:20Z")), "sent 2027-01-11");
[text] = read(sent[1]);
assert.match(text, /Page visits: 99 \(week before –/); assert.match(text, /App Store clicks on the website: 0 \(week before 4, 4-week average 4\.0\)/);
put("2027-01-19", "/", "desktop", { visits: 10, scroll_25: 8 });
await run(env, new Date("2027-01-25T12:20Z")); [text, html] = read(sent[2]);
assert.match(text, /Page visits: 10 \(week before 99, 4-week average 99\.0\)/);
assert.ok(!/undefined|NaN|null/.test(sent.flatMap(read).join("")));
assert.ok(sent.every((m) => m.split("\r\n").every((l) => l.length < 200)));

// ---- Silence is reported, and old numbers are cleared ----
await run(env, new Date("2027-06-14T12:20Z")); [text] = read(sent[3]);
assert.match(text, /counting may have stopped/);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM visits").get().n, 0);

// ---- A full sample to look at ----
if (process.argv[2]) {
  const visits = [], clicks = [], spots = [], add = (day, path, view, o) => { for (const [name, n] of Object.entries(o)) visits.push({ day, path, view, name, n }); };
  for (let i = 0; i < 5; i++) {
    const d = ["2027-02-02", "2027-01-27", "2027-01-20", "2027-01-13", "2027-01-06"][i], k = [1, 0.8, 1.1, 0.7, 0.9][i], r = (n) => Math.round(n * k);
    add(d, "/", "phone", { visits: r(61), scroll_25: r(44), scroll_50: r(30), scroll_100: r(12), sim: r(17), robots: 9 }); add(d, "/", "desktop", { visits: r(28), scroll_25: r(20), scroll_50: r(15), scroll_100: r(7), sim: r(10) });
    add(d, "/how-to-and-support/", "phone", { visits: r(18), scroll_25: r(14), scroll_50: r(9), scroll_100: r(4), video: r(5) }); add(d, "/guide/", "phone", { visits: r(14), scroll_25: r(11), scroll_50: r(8), scroll_100: r(5) });
    add(d, "/guide/vnav.html", "desktop", { visits: r(9), scroll_25: r(7), scroll_50: r(6), scroll_100: r(3) }); add(d, "/about/", "phone", { visits: r(7), scroll_25: r(6), scroll_50: r(5), scroll_100: r(4) });
    add(d, "/contact/", "phone", { visits: r(6), scroll_25: r(5), scroll_50: r(4), scroll_100: r(2), form_started: r(3), form_sent: r(2) });
    for (const [what, place, n] of [["store", "home", 11], ["store", "footer", 2], ["fbstore", "facebook", 6], ["fbvisit", "home", 8], ["bopaero", "footer", 3]]) clicks.push({ day: d, what, place, n: r(n) });
  }
  for (const [path, row] of [["/", [9, 6, 41, 22, 4, 2, 0, 3, 5, 4]], ["/how-to-and-support/", [3, 5, 4, 2, 0, 1, 3, 0, 0, 1]], ["/guide/", [6, 8, 3, 1, 1, 0, 0, 0, 2, 1]], ["/contact/", [1, 4, 6, 3, 2, 2, 0, 0, 0, 0]]]) row.forEach((n, y) => n && spots.push({ path, y, n }));
  const m = L.email(L.report({ from: "2027-02-01", since: "2027-01-04", visits, clicks, spots }));
  writeFileSync(process.argv[2], m.html.replace("<h1", '<p style="margin:0 0 14px;padding:8px 12px;background:#e8eef3"><b>Sample with made-up numbers.</b> Subject: ' + m.subject + "</p><h1"));
}
console.log("weekly report: ok");
