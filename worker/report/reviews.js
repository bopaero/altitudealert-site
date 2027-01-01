// Emails Raymond when someone writes or changes an App Store review of AltitudeAlert.
//
// It asks Apple's official service for the newest written reviews, from every country, with the same key as the daily
// report. Star ratings without words are not in that list; Apple shows those only as totals. Apple can take a day or
// more to publish a review. (Apple's public review lists need no key, but they refuse requests from Cloudflare.)
import * as L from "./lib.js";

const RECENT = 14 * 86400000; // older reviews are never announced, so the first run doesn't send years of them
export const reviewsUrl = `https://api.appstoreconnect.apple.com/v1/apps/${L.APP_ID}/customerReviews?sort=-createdDate&limit=50`;

// Apple's answer to simple reviews.
export function read(answer) {
  return answer.data.map(({ id, attributes: a }) => ({
    // The date is part of the key, so that a review with a new date is announced again.
    key: `${id}|${a.createdDate}`, at: Date.parse(a.createdDate), stars: Math.min(5, Math.max(0, a.rating || 0)),
    title: a.title || "", words: a.body || "", who: a.reviewerNickname || "?", country: a.territory || "?",
  }));
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const stars = (n) => "★".repeat(n) + "☆".repeat(5 - n);
export function reviewEmail(list) {
  const link = `https://appstoreconnect.apple.com/apps/${L.APP_ID}`, about = (r) => `${r.who}, ${r.country}, ${L.shortDay(new Date(r.at).toISOString().slice(0, 10))}`;
  const foot = "New or changed reviews. You can answer in App Store Connect, under Ratings and Reviews:";
  return {
    subject: list.length === 1 ? `AltitudeAlert review: ${stars(list[0].stars)} ${list[0].title.replace(/\s+/g, " ").slice(0, 60)}` : `AltitudeAlert: ${list.length} App Store reviews`,
    text: list.map((r) => `${stars(r.stars)}  ${r.title}\n${r.words}\n(${about(r)})`).join("\n\n") + `\n\n${foot} ${link}\n`,
    html: `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#fff;color:#1d2529;font:15px/1.45 -apple-system,Helvetica,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;padding:20px">${list.map((r) =>
      `<div style="padding:0 0 14px;margin:0 0 14px;border-bottom:1px solid #e3e7ea"><p style="margin:0;font-size:18px;color:#b87a00">${stars(r.stars)}</p><p style="margin:4px 0;font-weight:bold">${esc(r.title)}</p><p style="margin:0 0 6px;white-space:pre-line">${esc(r.words)}</p><p style="margin:0;color:#56636b;font-size:12px">${esc(about(r))}</p></div>`).join("")}<p style="margin:0;color:#56636b;font-size:12px">${foot} <a href="${link}">open</a></p></div></body></html>`,
  };
}

export async function reviews(env, { now = new Date() } = {}) {
  const token = await L.appleToken({ keyId: env.ASC_KEY_ID, issuerId: env.ASC_ISSUER_ID, pem: env.ASC_KEY });
  const res = await env.fetch(reviewsUrl, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Apple answered ${res.status} for the reviews`); // tried again next hour
  const all = read(await res.json()).filter((r) => now - r.at < RECENT);
  // Remembered so that the daily report can say when this has stopped working.
  await env.DB.prepare("INSERT INTO state (k, v) VALUES ('reviews_ok', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(now.toISOString()).run();
  const fresh = [];
  for (const r of all) if (!(await env.DB.prepare("SELECT 1 AS y FROM reviews WHERE key = ?").bind(r.key).first())) fresh.push(r);
  if (!fresh.length) return "no new reviews";
  await env.send(L.mime(reviewEmail(fresh), { from: env.REPORT_FROM, to: env.REPORT_TO, now }));
  // After the mail, so that a failed mail is tried again. Only the key is kept, not the words or the name.
  for (const r of fresh) await env.DB.prepare("INSERT OR IGNORE INTO reviews (key) VALUES (?)").bind(r.key).run();
  return `sent ${fresh.length}`;
}
