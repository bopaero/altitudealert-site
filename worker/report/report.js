// altitudealert-report: counts link clicks for altitudealertapp.com, and emails Raymond the day's numbers from Apple.
// See README.md in this folder for the settings it needs.
import { EmailMessage } from "cloudflare:email";
import { web, daily } from "./job.js";
import { reviews } from "./reviews.js";

const LAST = "30 22 * * *"; // the final try of the day; must be one of the crons in wrangler.toml
const REVIEWS = "10 * * * *"; // every hour: look for new App Store reviews; also in wrangler.toml

export default {
  fetch: web,
  async scheduled(event, env, ctx) {
    const real = {
      ...env,
      fetch: (...a) => fetch(...a),
      send: (raw) => env.SEND.send(new EmailMessage(env.REPORT_FROM, env.REPORT_TO, raw)),
    };
    const now = new Date(event.scheduledTime);
    if (event.cron === REVIEWS) return ctx.waitUntil(reviews(real, { now }).then((r) => console.log(r)));
    ctx.waitUntil(daily(real, { now, last: event.cron === LAST }).then((r) => console.log(r)));
  },
};
