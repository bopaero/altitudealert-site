// The two jobs of the Worker, written so that tests can run them with a stand-in for Apple, the database and the mail.
import * as L from "./lib.js";
import { isOn, revenuecat } from "./revenuecat.js";

// ---- Counting ----
export async function count(env, what, place, now = new Date()) {
  await env.DB.prepare("INSERT INTO clicks (day, what, place, n) VALUES (?, ?, ?, 1) ON CONFLICT (day, what, place) DO UPDATE SET n = n + 1")
    .bind(L.pacificDay(now), what, place).run();
}

export async function web(request, env, ctx) {
  const url = new URL(request.url);
  const person = !L.isBot(request.headers.get("User-Agent")) && !L.tooMany(request.headers.get("CF-Connecting-IP"));
  // Counting happens beside the answer, and a failure is only logged: a visitor must never wait or see an error for it.
  const later = (p) => ctx.waitUntil(p.catch((e) => console.log("count failed", e && e.message)));

  // The App Store link for Facebook posts. It always leads to the App Store, even if counting is broken.
  if (url.pathname === "/app" && (request.method === "GET" || request.method === "HEAD")) {
    if (person && request.method === "GET") later(count(env, "fbstore", "facebook"));
    return new Response(null, { status: 302, headers: { Location: L.STORE_URL, "Cache-Control": "no-store" } });
  }
  // A click on the website, sent by assets/site.js.
  if (url.pathname === "/c" && request.method === "POST" && L.ORIGINS.has(request.headers.get("Origin"))) {
    const body = await request.text();
    let c = null;
    if (body.length < 200) try { c = L.click(JSON.parse(body)); } catch { /* not ours */ }
    if (c && person) later(count(env, c.what, c.place));
    return new Response(null, { status: 204 });
  }
  return new Response("Not found", { status: 404 });
}

// ---- The daily report ----
// One of Apple's reports for one day: its rows, [] when nothing happened, or null when it isn't ready yet.
async function apple(kind, day, env, token) {
  const res = await env.fetch(L.reportUrl(kind, day, env.VENDOR_NUMBER), {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/a-gzip" }, signal: AbortSignal.timeout(20000),
  });
  if (res.status === 404) return L.notFoundMeans(await res.text()) === "empty" ? [] : null;
  if (!res.ok) throw new Error(`Apple answered ${res.status} for the ${kind} report`); // never the body: it could repeat account details
  return L.rows(await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).text());
}

const getState = async (env, k) => (await env.DB.prepare("SELECT v FROM state WHERE k = ?").bind(k).first())?.v;
const setState = (env, k, v) => env.DB.prepare("INSERT INTO state (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(k, v).run();

// Runs every hour from late morning. The first try always sends. If Apple is late, that mail has everything else, and one
// more mail with all the numbers follows when Apple's are in. `last` = the day's final try: then it sends what there is
// and says what is missing, so silence always means that the Worker itself has stopped.
export async function daily(env, { now = new Date(), last = false } = {}) {
  const day = L.addDays(L.pacificDay(now), -1), prev = L.addDays(day, -1);
  if (await env.DB.prepare("SELECT 1 AS y FROM sent WHERE day = ?").bind(day).first()) return "already sent";
  const problems = [], days = { [day]: {}, [prev]: {} };
  let waiting = false, late = false; // late = a report simply isn't there yet; other problems are faults
  try {
    const token = await L.appleToken({ keyId: env.ASC_KEY_ID, issuerId: env.ASC_ISSUER_ID, pem: env.ASC_KEY });
    await Promise.all([day, prev].flatMap((d) => ["sales", "events", "plans"].map(async (kind) => {
      try {
        const list = await apple(kind, d, env, token);
        days[d][kind] = list && L[kind](list);
        if (!list && d === day) { waiting = late = true; problems.push(`Apple's ${kind} report for this day wasn't ready.`); }
      } catch (e) {
        days[d][kind] = null; waiting = true;
        problems.push(`Problem with ${L.shortDay(d)}: ${e.message}.`);
      }
    })));
  } catch (e) {
    waiting = true;
    problems.push("Signing in to Apple failed. The key in Cloudflare may be missing or no longer valid.");
    console.log("token failed", e && e.name);
  }
  // Written down at every try, so "Apple isn't ready" and "Apple answered with an error" can be told apart afterwards.
  // `problems` holds only our own words and Apple's status number, never account details. A failure here must not stop the report.
  if (waiting) {
    console.log("report waiting", day, problems.join(" "));
    try {
      await setState(env, "report_wait", JSON.stringify({ at: now.toISOString(), day, problems }));
    } catch (e) { console.log("reason not saved", e && e.message); }
  }
  const early = waiting && !last;
  if (early && (await getState(env, "report_early")) === day) return "waiting for Apple";
  if (early && late) {
    // One friendly line instead of one per report. Real faults keep their own lines.
    const faults = problems.filter((p) => !p.endsWith("wasn't ready."));
    problems.splice(0, problems.length, "Apple's numbers for this day aren't ready yet. They follow in a second email.", ...faults);
  }
  if (isOn(env)) {
    const r = await revenuecat(env, day);
    problems.push(...r.problems);
    days[day].rc = r.day; days[prev].rc = r.prev; days[day].rcNow = r.now;
    // RevenueCat only tells how things stand now, so each day's answer is kept (totals only) for the next day's comparison.
    try {
      const kept = JSON.parse((await getState(env, "rc_now")) || "{}");
      days[prev].rcNow = kept[prev] || null;
      if (r.now) await setState(env, "rc_now", JSON.stringify({ ...(kept[prev] ? { [prev]: kept[prev] } : {}), [day]: r.now }));
    } catch (e) { console.log("RevenueCat numbers not kept", e && e.message); }
  }
  const seen = await getState(env, "reviews_ok");
  if (!seen || now - Date.parse(seen) > 26 * 3600000) problems.push("New App Store reviews couldn't be read for a day, so the review emails may be missing.");
  for (const d of [day, prev]) {
    const { results } = await env.DB.prepare("SELECT what, place, n FROM clicks WHERE day = ?").bind(d).all();
    days[d].clicks = L.clicks(results);
  }
  await env.send(L.mime(L.email(day, days[day], days[prev], problems, early), { from: env.REPORT_FROM, to: env.REPORT_TO, now }));
  // Written down only after the mail went out: if sending fails, the next hour tries again.
  if (early) { await setState(env, "report_early", day); return "sent without Apple"; }
  await env.DB.prepare("INSERT OR IGNORE INTO sent (day, at) VALUES (?, ?)").bind(day, now.toISOString()).run();
  return "sent";
}
