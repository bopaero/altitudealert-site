// node worker/report/report.test.mjs [file for the full sample email] [file for the early one, when Apple is late]
// Made-up numbers and stand-ins for Apple, the database and the mail. Nothing is sent anywhere.
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, writeFileSync } from "node:fs";
import * as L from "./lib.js";
import { web, daily } from "./job.js";
import { reviews, reviewEmail } from "./reviews.js";
import { onDay, overview } from "./revenuecat.js";

let n = 0;
const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.error("FAILED:", name); throw e; } };
const tsv = (names, ...list) => [names, ...list].map((r) => r.join("\t")).join("\n") + "\n";
const [M, Y] = Object.keys(L.PRODUCTS);

// ---- Stand-ins ----
const S = ["SKU", "Title", "Version", "Product Type Identifier", "Units", "Developer Proceeds", "Currency of Proceeds", "Apple Identifier"];
const app = (type, units) => ["AA", "AltitudeAlert", "4.0", type, units, 0, "USD", L.APP_ID];
const salesDay = (updates) => tsv(S,
  app("1F", 5), app("1T", 1), app("3F", 2), app("7F", updates), app("7", 4),
  ["TA", "TakeoffAlert", "1.0", "1F", 90, 0, "USD", "1559078198"], ["other.product", "x", "", "IAY", 9, 9, "USD", "77"],
  [M, "Monthly", "", "IAY", 3, 1.39, "USD", "11"], [Y, "Annual", "", "IAY", 2, 10.49, "USD", "12"], [Y, "Annual", "", "IAY", 1, 11.2, "EUR", "12"],
  [M, "Monthly", "", "IAY", 4, 0, "USD", "11"], [M, "Monthly", "", "IAY", -1, 1.39, "USD", "11"]);
const eventsDay = tsv(["Event", "App Apple ID", "Quantity"],
  ["Start Introductory Offer", L.APP_ID, 4], ["Subscribe", L.APP_ID, 1], ["Paid Subscription from Introductory Offer", L.APP_ID, 2],
  ["Cancel", L.APP_ID, 1], ["Canceled from Billing Retry", L.APP_ID, 1], ["Renew", L.APP_ID, 3], ["Refund", L.APP_ID, 1], ["Cancel", "1559078198", 50]);
const plansDay = tsv(["App Apple ID", "Active Standard Price Subscriptions", "Active Free Trial Introductory Offer Subscriptions", "Active Pay Up Front Introductory Offer Subscriptions"],
  [L.APP_ID, 40, 6, 0], [L.APP_ID, 24, 3, 0], ["1559078198", 500, 500, 0]);
const none = JSON.stringify({ errors: [{ title: "x", detail: "There were no sales for the date specified." }] });
const notYet = JSON.stringify({ errors: [{ title: "x", detail: "Report is not available yet." }] });

// A throwaway key, made fresh for each run. It has nothing to do with the real one.
const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(await crypto.subtle.exportKey("pkcs8", privateKey)).toString("base64").replace(/.{64}/g, "$&\n")}\n-----END PRIVATE KEY-----\n`;

function world(answer) {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
  db.prepare("INSERT INTO state VALUES ('reviews_ok', '2027-01-03T16:10:00Z')").run(); // the reviews were read 20 minutes ago
  // The few calls of Cloudflare's database that the Worker uses, on a real SQLite, so the SQL itself is tested.
  const DB = { prepare: (q) => ({ bind: (...a) => ({
    run: async () => db.prepare(q).run(...a), first: async () => db.prepare(q).get(...a) || null, all: async () => ({ results: db.prepare(q).all(...a) }),
  }) }) };
  const w = { DB, db, mails: [], urls: [], ASC_KEY: pem, ASC_KEY_ID: "KEY", ASC_ISSUER_ID: "ISS", VENDOR_NUMBER: "123", REPORT_FROM: "report@example.com", REPORT_TO: "owner@example.com" };
  w.send = async (raw) => { w.mails.push(raw); };
  w.fetch = async (url) => {
    const q = new URL(url).searchParams, r = answer(q.get("filter[reportType]"), q.get("filter[reportDate]"));
    w.urls.push(url);
    return typeof r === "string" ? new Response(gzipSync(r)) : new Response(r.body, { status: r.status });
  };
  return w;
}
const normal = (type, day) => (type === "SALES" ? salesDay(day === "2027-01-02" ? 120 : 210) : type === "SUBSCRIPTION" ? plansDay : eventsDay);
const now = new Date("2027-01-03T16:30:00Z");
function readMail(raw) {
  const p = raw.split(/Content-Transfer-Encoding: base64\r\n\r\n/), un = (s) => Buffer.from(s.split("\r\n--")[0], "base64").toString();
  return { head: p[0], text: un(p[1]), html: un(p[2]) };
}

// ---- Clicks ----
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 Mobile [FBAN/FBIOS;FBAV/500.0]";
let ip = 0;
async function ask(w, path, o = {}) {
  const jobs = [], headers = { "User-Agent": o.ua || PHONE, "CF-Connecting-IP": o.ip || `10.0.0.${ip++}`, ...(o.origin ? { Origin: o.origin } : {}) };
  const res = await web(new Request("https://x.test" + path, { method: o.method || "GET", body: o.body, headers }), w, { waitUntil: (p) => jobs.push(p) });
  await Promise.all(jobs);
  return res;
}
const site = "https://www.altitudealertapp.com";
const post = (w, c, o) => ask(w, "/c", { method: "POST", origin: site, body: typeof c === "string" ? c : JSON.stringify(c), ...o });
const total = (w) => Number(w.db.prepare("SELECT COALESCE(SUM(n),0) AS n FROM clicks").get().n);

await t("clicks add up by link and place", async () => {
  const w = world(normal);
  for (let i = 0; i < 3; i++) assert.equal((await post(w, { what: "store", place: "home" })).status, 204);
  await post(w, { what: "bopaero", place: "footer" });
  await post(w, { what: "store", place: "<script>" });
  const got = w.db.prepare("SELECT what, place, n FROM clicks ORDER BY what, place").all().map((r) => `${r.what},${r.place},${r.n}`);
  assert.deepEqual(got, ["bopaero,footer,1", "store,home,3", "store,other,1"]);
});
await t("strangers, robots, nonsense and floods don't count", async () => {
  const w = world(normal), good = { what: "store", place: "home" };
  await post(w, good, { origin: "https://evil.example" });
  await post(w, { what: "fbstore", place: "home" });
  await post(w, { what: "x" });
  await post(w, good, { ua: "Googlebot/2.1" });
  await post(w, "{");
  await post(w, "x".repeat(5000));
  assert.equal(total(w), 0);
  for (let i = 0; i < 50; i++) await post(w, good, { ip: "9.9.9.9" });
  assert.equal(total(w), 20);
});
await t("the Facebook link leads to the App Store, counts people, not Facebook's preview", async () => {
  const w = world(normal);
  assert.equal((await ask(w, "/app?fbclid=abc")).headers.get("Location"), L.STORE_URL);
  assert.equal((await ask(w, "/app", { ua: "facebookexternalhit/1.1" })).status, 302);
  await ask(w, "/app", { method: "HEAD" });
  assert.equal(total(w), 1);
  w.DB = { prepare: () => ({ bind: () => ({ run: async () => { throw new Error("down"); } }) }) };
  assert.equal((await ask(w, "/app")).status, 302); // still works with the database down
});

// ---- Apple ----
await t("the pass for Apple is signed correctly and short-lived", async () => {
  const [h, p, s] = (await L.appleToken({ keyId: "K", issuerId: "I", pem }, 0)).split("."), dec = (x) => JSON.parse(Buffer.from(x, "base64url"));
  assert.deepEqual(dec(h), { alg: "ES256", kid: "K", typ: "JWT" });
  assert.deepEqual(dec(p), { iss: "I", iat: 0, exp: 600, aud: "appstoreconnect-v1" });
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, publicKey, Buffer.from(s, "base64url"), Buffer.from(`${h}.${p}`)));
});
await t("sales: only AltitudeAlert, refunds taken off, trials aren't money", () => {
  const s = L.sales(L.rows(salesDay(120)));
  assert.deepEqual([s.downloads, s.again, s.updates, s.purchases, s.refunds], [6, 2, 124, 6, 1]);
  assert.equal(s.proceeds.USD.toFixed(2), "23.76"); // 3 x 1.39 + 2 x 10.49 - 1.39
  assert.equal(s.proceeds.EUR, 11.2);
});
await t("subscriptions: Apple's events in the right groups", () =>
  assert.deepEqual(L.events(L.rows(eventsDay)), { started: 5, paid: 2, canceled: 2, renewed: 3, refunded: 1 }));
await t("active plans", () => assert.deepEqual(L.plans(L.rows(plansDay)), { paid: 64, trial: 9 }));
await t("a renamed column is an error, not a zero", () =>
  assert.throws(() => L.sales(L.rows("SKU\tPieces\nAA\t5\n")), /no "Product Type Identifier" column/));
await t("Pacific days, also around New Year and summer time", () => {
  assert.equal(L.pacificDay(new Date("2027-01-01T07:59:00Z")), "2026-12-31");
  assert.equal(L.pacificDay(new Date("2027-01-01T08:00:00Z")), "2027-01-01");
  assert.equal(L.addDays("2027-03-15", -1), "2027-03-14");
  assert.equal(L.addDays("2027-01-01", -1), "2026-12-31");
});

// ---- The report ----
await t("sends once a day, with every number", async () => {
  const w = world(normal), add = w.db.prepare("INSERT INTO clicks VALUES (?,?,?,?)");
  for (const r of [["2027-01-02", "store", "home", 31], ["2027-01-02", "store", "footer", 6], ["2027-01-02", "fbstore", "facebook", 18],
    ["2027-01-02", "fbvisit", "home", 27], ["2027-01-02", "bopaero", "footer", 5], ["2027-01-02", "bopaero", "about", 3],
    ["2027-01-01", "store", "home", 22], ["2027-01-01", "fbstore", "facebook", 25]]) add.run(...r);
  assert.equal(await daily(w, { now }), "sent");
  assert.equal(await daily(w, { now }), "already sent");
  assert.equal(w.mails.length, 1);
  assert.equal(w.urls.length, 6);
  const m = readMail(w.mails[0]);
  for (const s of ["Saturday, January 2", "Updates: 124 (day before: 214)", "Your proceeds, after Apple's share: $23.76 + €11.20",
    "App Store link on the website: 37 (day before: 22) [home page 31, foot of a page 6]", "App Store link on Facebook: 18 (day before: 25)",
    "Facebook to the website: 27 (day before: 0)", "Website to bop Aero: 8", "Paying now: 64"]) assert.ok(m.text.includes(s), s + "\n" + m.text);
  assert.ok(w.mails[0].split("\r\n").every((l) => l.length <= 78), "a mail line is too long");
  assert.ok(!m.text.includes("! "));
});
await t("waits while Apple isn't ready; the last try sends and says so", async () => {
  const w = world((type, day) => (type === "SALES" && day === "2027-01-02" ? { status: 404, body: notYet } : normal(type, day)));
  assert.equal(await daily(w, { now }), "sent without Apple");
  assert.equal(await daily(w, { now }), "waiting for Apple"); // the early mail goes out once only
  assert.equal(w.mails.length, 1);
  const first = readMail(w.mails[0]);
  assert.ok(first.text.includes("They follow in a second email") && !first.text.includes("wasn't ready") && !first.text.includes("APP STORE\n"));
  const why = JSON.parse(w.db.prepare("SELECT v FROM state WHERE k = 'report_wait'").get().v);
  assert.deepEqual(why, { at: now.toISOString(), day: "2027-01-02", problems: ["Apple's sales report for this day wasn't ready."] });
  assert.equal(await daily(w, { now, last: true }), "sent");
  const m = readMail(w.mails[1]);
  assert.ok(m.text.includes("sales report for this day wasn't ready") && m.text.includes("Updates: – (day before: 214)"));
});
await t("a day with no sales is zeros, not a problem", async () => {
  const w = world(() => ({ status: 404, body: none }));
  assert.equal(await daily(w, { now }), "sent");
  const m = readMail(w.mails[0]);
  assert.ok(m.text.includes("Updates: 0") && m.text.includes("$0.00") && !m.text.includes("! "));
});
await t("a refused or missing key is reported, without details", async () => {
  const w = world(() => ({ status: 401, body: "account-detail" }));
  assert.equal(await daily(w, { now, last: true }), "sent");
  const m = readMail(w.mails[0]);
  assert.ok(m.text.includes("Apple answered 401") && !m.text.includes("account-detail"));
  const why = w.db.prepare("SELECT v FROM state WHERE k = 'report_wait'").get().v;
  assert.ok(why.includes("Apple answered 401") && !why.includes("account-detail"));
  const x = world(normal);
  x.ASC_KEY = undefined;
  assert.equal(await daily(x, { now, last: true }), "sent");
  assert.ok(readMail(x.mails[0]).text.includes("Signing in to Apple failed"));
});
await t("if the mail fails, the next hour tries again", async () => {
  const w = world(normal), ok = w.send;
  w.send = async () => { throw new Error("mail down"); };
  await assert.rejects(daily(w, { now }));
  w.send = ok;
  assert.equal(await daily(w, { now }), "sent");
});
// ---- RevenueCat ----
const sec = (day) => Date.parse(day + "T00:00:00Z") / 1000;
function withRc(appleReady, rcStatus = 200) {
  const w = world((type, day) => (w.ready ? normal(type, day) : { status: 404, body: notYet })), toApple = w.fetch;
  w.ready = appleReady; w.rc = [];
  Object.assign(w, { REVENUECAT_KEY: "sk_test", REVENUECAT_PROJECT: "proj1" });
  w.fetch = async (url, o) => {
    if (!url.startsWith("https://api.revenuecat.com/")) return toApple(url, o);
    w.rc.push(url); assert.equal(o.headers.Authorization, "Bearer sk_test");
    if (rcStatus !== 200) return new Response("account-detail", { status: rcStatus });
    const u = new URL(url), p = u.pathname, q = u.searchParams, old = q.get("start_date") === "2027-01-01";
    if (p.endsWith("/overview")) return Response.json({ metrics: [["active_trials", 9], ["active_subscriptions", 64], ["mrr", 212.5], ["revenue", 540]].map(([id, value]) => ({ id, value })) });
    if (p.endsWith("/revenue")) return Response.json({ value: (q.get("revenue_type") === "proceeds" ? 21 : 30) - (old ? 10 : 0) });
    const [x, y] = p.endsWith("actives_new") ? [3, 5] : [2, 4];
    return Response.json({ values: [{ cohort: sec("2027-01-01"), measure: 0, value: x }, { cohort: sec("2027-01-02"), measure: 1, value: 99 }, { cohort: sec("2027-01-02"), measure: 0, value: y }] });
  };
  return w;
}
await t("Apple late: RevenueCat goes out at once, everything follows once", async () => {
  const w = withRc(false);
  w.db.prepare("INSERT INTO state VALUES ('rc_now', ?)").run(JSON.stringify({ "2026-12-31": { active: 1 }, "2027-01-01": { active: 60, trials: 7, mrr: 200, month: 500 } }));
  w.db.prepare("INSERT INTO clicks VALUES ('2027-01-02','fbstore','facebook',18)").run();
  assert.equal(await daily(w, { now }), "sent without Apple");
  assert.equal(w.rc.length, 7);
  const m = readMail(w.mails[0]);
  for (const s of ["Paying, when this was sent: 64 (day before: 60)", "New paid subscriptions: 5 (day before: 3)", "New free trials: 4 (day before: 2)",
    "before Apple's share and taxes: $30.00 (day before: $20.00)", "after Apple's share and taxes: $21.00 (day before: $11.00)", "Monthly recurring revenue: $212.50 (day before: $200.00)",
    "App Store link on Facebook: 18", "They follow in a second email"]) assert.ok(m.text.includes(s), s + "\n" + m.text);
  assert.ok(!m.text.includes("New downloads"));
  if (process.argv[3]) writeFileSync(process.argv[3], m.html);
  assert.deepEqual(Object.keys(JSON.parse(w.db.prepare("SELECT v FROM state WHERE k='rc_now'").get().v)), ["2027-01-01", "2027-01-02"]);
  assert.equal(await daily(w, { now }), "waiting for Apple");
  assert.equal(w.rc.length, 7); // nothing asked again while waiting
  w.ready = true;
  assert.equal(await daily(w, { now }), "sent");
  assert.equal(await daily(w, { now }), "already sent");
  const all = readMail(w.mails[1]);
  assert.ok(all.text.includes("New downloads: 6") && all.text.includes("Paying, when this was sent: 64 (day before: 60)") && !all.text.includes("! "));
  assert.equal(w.mails.length, 2);
  if (process.argv[2]) writeFileSync(process.argv[2], all.html);
});
await t("RevenueCat failing never holds the report back or shows details", async () => {
  const w = withRc(true, 403);
  assert.equal(await daily(w, { now }), "sent");
  const m = readMail(w.mails[0]);
  assert.ok(m.text.includes("RevenueCat answered 403") && m.text.includes("New downloads: 6") && !m.text.includes("account-detail"));
  assert.ok(m.text.includes("New paid subscriptions: –"));
});
await t("unknown shapes from RevenueCat are dashes, not zeros", () => {
  assert.equal(onDay({ values: [[sec("2027-01-02"), 7]] }, "2027-01-02"), 7);
  assert.equal(onDay({ values: [] }, "2027-01-02"), null);
  assert.equal(onDay({ values: [{ cohort: sec("2027-01-02"), measure: 0, value: "7" }] }, "2027-01-02"), null);
  assert.deepEqual(overview({}), { active: null, trials: null, mrr: null, month: null });
});
// ---- Reviews ----
const review = (id, day, o = {}) => ({ id, type: "customerReviews", attributes: { rating: o.stars || 5, title: o.title || "Great", body: o.words || "Works", reviewerNickname: "Ann", createdDate: day + "T10:00:00-07:00", territory: o.country || "USA" } });
function store(list) {
  const w = world(normal);
  w.list = list;
  w.fetch = async (url, o) => { assert.match(o.headers.Authorization, /^Bearer /); return w.list === "down" ? new Response("x", { status: 503 }) : new Response(JSON.stringify({ data: w.list })); };
  return w;
}
await t("a new review is mailed once, an old one never, a changed one again", async () => {
  const w = store([review("1", "2027-01-02", { stars: 2, title: "<b>Hm</b>", words: "a & b" }), review("2", "2027-01-01", { country: "GBR" }), review("9", "2026-09-03")]);
  assert.equal(await reviews(w, { now }), "sent 2");
  const m = readMail(w.mails[0]);
  assert.ok(m.text.includes("★★☆☆☆  <b>Hm</b>") && m.text.includes("GBR") && m.html.includes("&lt;b&gt;Hm&lt;/b&gt;") && !m.html.includes("<b>Hm"));
  assert.equal(await reviews(w, { now }), "no new reviews");
  w.list[0] = review("1", "2027-01-03", { stars: 4 });
  assert.equal(await reviews(w, { now }), "sent 1");
  assert.equal(w.mails.length, 2);
});
await t("nothing is lost when Apple or the mail is down", async () => {
  const w = store("down"), ok = w.send;
  await assert.rejects(reviews(w, { now }), /503/);
  w.list = [review("2", "2027-01-01")];
  w.send = async () => { throw new Error("mail down"); };
  await assert.rejects(reviews(w, { now }));
  w.send = ok; assert.equal(await reviews(w, { now }), "sent 1");
});
await t("the daily report says when the reviews can no longer be read", async () => {
  const w = world(normal);
  w.db.prepare("UPDATE state SET v = '2027-01-01T00:00:00Z'").run();
  await daily(w, { now }); assert.ok(readMail(w.mails[0]).text.includes("reviews couldn't be read for a day"));
  const x = world(normal);
  x.db.prepare("DELETE FROM state").run();
  await daily(x, { now }); assert.ok(readMail(x.mails[0]).text.includes("reviews couldn't be read for a day")); // also when it never has
});
await t("a tidy subject", () => {
  assert.equal(reviewEmail([{ stars: 5, title: "Two\nlines", words: "", who: "A", country: "USA", at: 0 }]).subject, "AltitudeAlert review: ★★★★★ Two lines");
});
console.log(`report worker: ${n} tests ok`);
