// Reads AltitudeAlert's subscription numbers from RevenueCat for the daily report.
//
// Why: RevenueCat hears about a purchase within moments, while Apple's own reports can be most of a day late.
// Needs two Cloudflare secrets, entered by Raymond with set-revenuecat.sh: REVENUECAT_KEY (a v2 secret key that may only
// READ metrics) and REVENUECAT_PROJECT. Without them this part is simply left out of the report.
// Days are UTC days here. Apple's are Pacific days, so the two never match exactly and are never added together.
import { addDays } from "./lib.js";

export const isOn = (env) => !!(env.REVENUECAT_KEY && env.REVENUECAT_PROJECT);

// The addresses asked for one report: 7 requests (RevenueCat allows 25 a minute).
export function urls(project, day) {
  const base = `https://api.revenuecat.com/v2/projects/${encodeURIComponent(project)}`, prev = addDays(day, -1);
  const revenue = (d, type) => `${base}/metrics/revenue?start_date=${d}&end_date=${d}&currency=USD&revenue_type=${type}`;
  const chart = (name) => `${base}/charts/${name}?start_date=${prev}&end_date=${day}&resolution=0&currency=USD`; // resolution 0 = by day
  return {
    overview: `${base}/metrics/overview?currency=USD`,
    gross: revenue(day, "revenue"), net: revenue(day, "proceeds"), grossPrev: revenue(prev, "revenue"), netPrev: revenue(prev, "proceeds"),
    subs: chart("actives_new"), trials: chart("trials_new"),
  };
}

const number = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// The numbers of "right now". One that RevenueCat doesn't send stays null and shows as a dash, never as a zero.
export function overview(answer) {
  const get = (id) => number((answer.metrics || []).find((m) => m.id === id)?.value);
  return { active: get("active_subscriptions"), trials: get("active_trials"), mrr: get("mrr"), month: get("revenue") };
}

// One day's value from a chart. A chart's points come as { cohort: start of the day in seconds, measure, value } or as
// [start of the day, value, …]. The chart's first measure is the count itself. Anything else gives null.
export function onDay(answer, day) {
  const start = Date.parse(day + "T00:00:00Z") / 1000;
  for (const v of answer.values || []) {
    if (Array.isArray(v)) { if (v[0] === start) return number(v[1]); }
    else if (v && v.cohort === start && (v.measure === undefined || v.measure === 0)) return number(v.value);
  }
  return null;
}

// Everything for one report: { now, day, prev, problems }. A failed request only costs its own numbers.
export async function revenuecat(env, day) {
  const problems = new Set(), got = {};
  await Promise.all(Object.entries(urls(env.REVENUECAT_PROJECT, day)).map(async ([k, url]) => {
    try {
      const res = await env.fetch(url, { headers: { Authorization: `Bearer ${env.REVENUECAT_KEY}` }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`RevenueCat answered ${res.status}`); // never the body: it could repeat account details
      got[k] = await res.json();
    } catch (e) {
      problems.add(/^RevenueCat answered \d+$/.test(e.message) ? e.message : "RevenueCat didn't answer properly");
    }
  }));
  const of = (k, f) => (got[k] ? f(got[k]) : null), value = (a) => number(a.value);
  const side = (d, gross, net) => ({ gross: of(gross, value), net: of(net, value), subs: of("subs", (a) => onDay(a, d)), trials: of("trials", (a) => onDay(a, d)) });
  return {
    now: of("overview", overview), day: side(day, "gross", "net"), prev: side(addDays(day, -1), "grossPrev", "netPrev"),
    problems: problems.size ? [`Some RevenueCat numbers are missing: ${[...problems].join("; ")}.`] : [],
  };
}
