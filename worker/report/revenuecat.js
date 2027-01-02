// Reads AltitudeAlert's subscription totals from RevenueCat for the daily report.
//
// Why: RevenueCat knows them at once, while Apple's own reports can be most of a day late.
// Needs two Cloudflare secrets, entered by Raymond with set-revenuecat.sh: REVENUECAT_KEY (a v2 secret key that may only
// READ metrics) and REVENUECAT_PROJECT. Without them this part is simply left out of the report.
//
// Only the totals of "right now". Numbers per day (revenue, new subscriptions, new trials) come from RevenueCat's charts,
// which its Free plan locks: they answer 404 "App not found". Raymond decided on 2027-01-02 to stay on Free. The code for
// the charts, never tried with real answers, is in this file's history (commit "RevenueCat: daily revenue from the revenue chart").

export const isOn = (env) => !!(env.REVENUECAT_KEY && env.REVENUECAT_PROJECT);

const number = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

// A number that RevenueCat doesn't send stays null and shows as a dash, never as a zero.
export function overview(answer) {
  const get = (id) => number((answer.metrics || []).find((m) => m.id === id)?.value);
  return { active: get("active_subscriptions"), trials: get("active_trials"), mrr: get("mrr"), month: get("revenue") };
}

// { now, problems }. A failure never holds the report back; now is then null.
export async function revenuecat(env) {
  try {
    const res = await env.fetch(`https://api.revenuecat.com/v2/projects/${encodeURIComponent(env.REVENUECAT_PROJECT)}/metrics/overview?currency=USD`,
      { headers: { Authorization: `Bearer ${env.REVENUECAT_KEY}` }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) return { now: null, problems: [`RevenueCat answered ${res.status}, so its numbers are missing.`] }; // never the body: it could repeat account details
    return { now: overview(await res.json()), problems: [] };
  } catch {
    return { now: null, problems: ["RevenueCat didn't answer properly, so its numbers are missing."] };
  }
}
