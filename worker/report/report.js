// altitudealert-report: counts link clicks for altitudealertapp.com, and emails Raymond the day's numbers from Apple.
// See README.md in this folder for the settings it needs.
import { EmailMessage } from "cloudflare:email";
import { web, daily } from "./job.js";

const LAST = "30 22 * * *"; // the final try of the day; must be one of the crons in wrangler.toml

export default {
  fetch: web,
  async scheduled(event, env, ctx) {
    const real = {
      ...env,
      fetch: (...a) => fetch(...a),
      send: (raw) => env.SEND.send(new EmailMessage(env.REPORT_FROM, env.REPORT_TO, raw)),
    };
    ctx.waitUntil(daily(real, { now: new Date(event.scheduledTime), last: event.cron === LAST }).then((r) => console.log(r)));
  },
};
