// Emails Raymond when someone writes or changes an App Store review of AltitudeAlert.
//
// It reads Apple's public list of the newest written reviews, one list per country, so it needs no key. Star ratings
// without words are never in that list; Apple shows those only as totals. Apple can take a day or more to publish a review.
import * as L from "./lib.js";

// Every country is one request, and Cloudflare allows 50 per run, so this is the list of the likely ones, not all 175.
export const COUNTRIES = { us: "United States", gb: "United Kingdom", ca: "Canada", au: "Australia", nz: "New Zealand", ie: "Ireland", de: "Germany",
  at: "Austria", ch: "Switzerland", fr: "France", be: "Belgium", nl: "Netherlands", es: "Spain", pt: "Portugal", it: "Italy", dk: "Denmark", se: "Sweden",
  no: "Norway", fi: "Finland", pl: "Poland", cz: "Czechia", gr: "Greece", tr: "Türkiye", ae: "United Arab Emirates", za: "South Africa", in: "India",
  sg: "Singapore", jp: "Japan", kr: "South Korea", br: "Brazil", mx: "Mexico", ar: "Argentina", pa: "Panama" };
const RECENT = 14 * 86400000; // older reviews are never announced, so the first run doesn't send years of them

export const feedUrl = (c) => `https://itunes.apple.com/${c}/rss/customerreviews/page=1/id=${L.APP_ID}/sortby=mostrecent/json`;

// Apple's list to simple reviews. One review comes as an object, several as a list, none is missing altogether.
export function read(feed, country) {
  const e = feed.feed.entry;
  return (e ? [].concat(e) : []).filter((x) => x["im:rating"]).map((x) => ({
    // The date is part of the key, so a review that is changed later is announced again.
    key: `${x.id.label}|${x.updated.label}`, at: Date.parse(x.updated.label), stars: Math.min(5, Math.max(0, parseInt(x["im:rating"].label, 10) || 0)),
    version: x["im:version"]?.label || "?", title: x.title?.label || "", words: x.content?.label || "", who: x.author?.name?.label || "?", country,
  }));
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const stars = (n) => "★".repeat(n) + "☆".repeat(5 - n);
export function reviewEmail(list) {
  const link = `https://appstoreconnect.apple.com/apps/${L.APP_ID}`, about = (r) => `${r.who}, ${COUNTRIES[r.country]}, version ${r.version}, ${L.shortDay(new Date(r.at).toISOString().slice(0, 10))}`;
  const foot = "New or changed reviews. You can answer in App Store Connect, under Ratings and Reviews:";
  return {
    subject: list.length === 1 ? `AltitudeAlert review: ${stars(list[0].stars)} ${list[0].title.replace(/\s+/g, " ").slice(0, 60)}` : `AltitudeAlert: ${list.length} App Store reviews`,
    text: list.map((r) => `${stars(r.stars)}  ${r.title}\n${r.words}\n(${about(r)})`).join("\n\n") + `\n\n${foot} ${link}\n`,
    html: `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#fff;color:#1d2529;font:15px/1.45 -apple-system,Helvetica,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;padding:20px">${list.map((r) =>
      `<div style="padding:0 0 14px;margin:0 0 14px;border-bottom:1px solid #e3e7ea"><p style="margin:0;font-size:18px;color:#b87a00">${stars(r.stars)}</p><p style="margin:4px 0;font-weight:bold">${esc(r.title)}</p><p style="margin:0 0 6px;white-space:pre-line">${esc(r.words)}</p><p style="margin:0;color:#56636b;font-size:12px">${esc(about(r))}</p></div>`).join("")}<p style="margin:0;color:#56636b;font-size:12px">${foot} <a href="${link}">open</a></p></div></body></html>`,
  };
}

export async function reviews(env, { now = new Date() } = {}) {
  let answered = 0;
  const all = (await Promise.all(Object.keys(COUNTRIES).map(async (c) => {
    try {
      const res = await env.fetch(feedUrl(c), { signal: AbortSignal.timeout(15000) });
      if (!res.ok) return [];
      const list = read(await res.json(), c); answered++; return list;
    } catch { return []; } // one country that doesn't answer is tried again next hour
  }))).flat().filter((r) => now - r.at < RECENT);
  // Remembered so that the daily report can say when Apple's list has stopped working.
  if (answered) await env.DB.prepare("INSERT INTO state (k, v) VALUES ('reviews_ok', ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").bind(now.toISOString()).run();
  const fresh = [];
  for (const r of all) if (!(await env.DB.prepare("SELECT 1 AS y FROM reviews WHERE key = ?").bind(r.key).first())) fresh.push(r);
  if (!fresh.length) return `no new reviews (${answered} countries)`;
  fresh.sort((a, b) => b.at - a.at);
  await env.send(L.mime(reviewEmail(fresh), { from: env.REPORT_FROM, to: env.REPORT_TO, now }));
  // After the mail, so that a failed mail is tried again. Only the key is kept, not the words or the name.
  for (const r of fresh) await env.DB.prepare("INSERT OR IGNORE INTO reviews (key) VALUES (?)").bind(r.key).run();
  return `sent ${fresh.length}`;
}
