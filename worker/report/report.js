// altitudealert-report: counts link clicks for altitudealertapp.com, emails Raymond the day's numbers from Apple, and
// emails new App Store reviews. See README.md in this folder for the settings it needs.
import { EmailMessage } from "cloudflare:email";
import { web, daily } from "./job.js";
import { reviews } from "./reviews.js";

// Cloudflare allows only 5 schedules for the whole account, so this Worker uses ONE, twice an hour, and the minute says
// what to do. Two separate runs, because one run may only use a little computing time.
// Minute 10: look for new reviews. Minute 30: the daily report, from 16:30 to 22:30 UTC (11:30 AM to 5:30 PM Eastern in
// winter). The first try that finds all of Apple's reports sends it; 22:30 is the last try.
export function task(now) {
  const hour = now.getUTCHours();
  if (now.getUTCMinutes() < 30) return { job: "reviews" };
  return hour >= 16 && hour <= 22 ? { job: "daily", last: hour === 22 } : { job: "none" };
}

export default {
  fetch: web,
  async scheduled(event, env, ctx) {
    const real = {
      ...env,
      fetch: (...a) => fetch(...a),
      send: (raw) => env.SEND.send(new EmailMessage(env.REPORT_FROM, env.REPORT_TO, raw)),
    };
    const now = new Date(event.scheduledTime), { job, last } = task(now);
    if (job === "reviews") ctx.waitUntil(reviews(real, { now }).then((r) => console.log(r)));
    if (job === "daily") ctx.waitUntil(daily(real, { now, last }).then((r) => console.log(r)));
  },
};
