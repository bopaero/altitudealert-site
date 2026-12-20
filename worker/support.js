// altitudealert-support: receives the altitudealertapp.com contact form and emails it
// to Raymond via Cloudflare Email Routing (send_email binding "SEND").
// The sender's address goes in Reply-To, so replying in Outlook answers them directly.
import { EmailMessage } from "cloudflare:email";
import { FROM, TO, ORIGINS, rateLimited, clean, mime } from "./lib.js";

function reply(status, obj, origin) {
  const h = { "Content-Type": "application/json" };
  if (origin && ORIGINS.has(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Vary"] = "Origin";
  }
  return new Response(JSON.stringify(obj), { status, headers: h });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (request.method === "OPTIONS") {
      if (!ORIGINS.has(origin)) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "POST",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
          Vary: "Origin",
        },
      });
    }
    if (request.method !== "POST") return reply(405, { ok: false, error: "Use the form on altitudealertapp.com/contact." }, origin);
    if (!ORIGINS.has(origin)) return reply(403, { ok: false, error: "Use the form on altitudealertapp.com/contact." }, origin);
    if (rateLimited(request.headers.get("CF-Connecting-IP"))) {
      return reply(429, { ok: false, error: "Too many messages in a short time. Please wait a few minutes." }, origin);
    }
    let input;
    try { input = await request.json(); } catch { return reply(400, { ok: false, error: "The form data was unreadable." }, origin); }
    const c = clean(input);
    if (!c.ok) return reply(400, c, origin);
    if (c.data.website) return reply(200, { ok: true }, origin); // honeypot: pretend success
    try {
      await env.SEND.send(new EmailMessage(FROM, TO, mime(c.data)));
    } catch (e) {
      console.log("send failed", e && e.message);
      return reply(502, { ok: false, error: "Your message couldn't be sent right now." }, origin);
    }
    return reply(200, { ok: true }, origin);
  },
};
