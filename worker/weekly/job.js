// The Worker's two jobs, written so that tests can run them with a stand-in for the database and the mail.
import { ORIGINS, isBot, tooMany, pacificDay, addDays, mime } from "../report/lib.js";
import * as L from "./lib.js";

const KEEP_DAYS = 90;

// ---- Counting: POST /v, sent by assets/visits.js ----
export async function web(request, env, ctx, now = new Date()) {
  const url = new URL(request.url);
  if (url.pathname !== "/v" || request.method !== "POST" || !ORIGINS.has(request.headers.get("Origin"))) return new Response("Not found", { status: 404 });
  const body = await request.text();
  let v = null;
  if (body.length < 1000) try { v = L.visit(JSON.parse(body), isBot(request.headers.get("User-Agent"))); } catch { /* not ours */ }
  // Saved beside the answer, and a failure is only logged: a visitor must never wait or see an error for it.
  if (v && !tooMany(request.headers.get("CF-Connecting-IP"))) ctx.waitUntil(save(env, v, pacificDay(now)).catch((e) => console.log("visit not saved", e && e.message)));
  return new Response(null, { status: 204 });
}

async function save(env, v, day) {
  const jobs = v.names.map((name) => env.DB.prepare("INSERT INTO visits (day, path, view, name, n) VALUES (?, ?, ?, ?, 1) ON CONFLICT (day, path, view, name) DO UPDATE SET n = n + 1").bind(day, v.path, v.view, name));
  for (const [y, n] of Object.entries(v.spots)) jobs.push(env.DB.prepare("INSERT INTO spots (day, path, y, n) VALUES (?, ?, ?, ?) ON CONFLICT (day, path, y) DO UPDATE SET n = n + excluded.n").bind(day, v.path, Number(y), n));
  if (jobs.length) await env.DB.batch(jobs);
}

// ---- The weekly report: last Monday to Sunday, once. Runs every hour, so a mail that fails is simply tried again. ----
export async function run(env, now) {
  const all = async (q, ...a) => (await env.DB.prepare(q).bind(...a).all()).results;
  const from = L.lastWeek(now), end = addDays(from, 7), back = addDays(from, -7 * L.WEEKS);
  if ((await all("SELECT 1 AS y FROM weekly_sent WHERE week = ?", from)).length) return "already sent";
  // The day counting began. Nothing is sent until a week has at least one counted day.
  const [{ since }] = await all("SELECT MIN(day) AS since FROM visits");
  if (!since || since >= end) return "counting hasn't begun";
  const r = L.report({
    from, since,
    visits: await all("SELECT day, path, view, name, n FROM visits WHERE day >= ? AND day < ?", back, end),
    clicks: await all("SELECT day, what, place, n FROM clicks WHERE day >= ? AND day < ?", back, end),
    spots: await all("SELECT path, y, SUM(n) AS n FROM spots WHERE day >= ? AND day < ? GROUP BY path, y", from, end),
  });
  await env.send(mime(L.email(r), { from: env.REPORT_FROM, to: env.REPORT_TO, now }));
  // Written down only after the mail went out.
  await env.DB.prepare("INSERT OR IGNORE INTO weekly_sent (week, at) VALUES (?, ?)").bind(from, now.toISOString()).run();
  const old = addDays(from, -KEEP_DAYS);
  for (const t of ["visits", "spots"]) await env.DB.prepare(`DELETE FROM ${t} WHERE day < ?`).bind(old).run();
  return "sent " + from;
}
