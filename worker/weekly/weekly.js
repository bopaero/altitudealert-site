// altitudealert-weekly: counts page visits on altitudealertapp.com and emails Raymond the week's numbers every Monday.
// See README.md in this folder.
import { EmailMessage } from "cloudflare:email";
import { web, run } from "./job.js";

export default {
  fetch: web,
  async scheduled(event, env, ctx) {
    const send = (raw) => env.SEND.send(new EmailMessage(env.REPORT_FROM, env.REPORT_TO, raw));
    ctx.waitUntil(run({ ...env, send }, new Date(event.scheduledTime)).then((r) => console.log(r)));
  },
};
