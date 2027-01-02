// The weekly website report: checks what a page sends, works out one week, writes the email. No network, no database here.
import { addDays, pacificDay } from "../report/lib.js";

// Every page that is counted, in the order of the email. Any other address is counted together as "other".
export const PAGES = {
  "/": "Home", "/how-to-and-support/": "How to & support", "/about/": "About", "/contact/": "Contact",
  "/guide/": "Guide: Quick start", "/guide/flight.html": "Guide: Flight screen", "/guide/alerts.html": "Guide: Alerts",
  "/guide/vnav.html": "Guide: VNAV", "/guide/device.html": "Guide: Your device", "/guide/ios.html": "Guide: iOS and Watch",
  "/guide/settings.html": "Guide: Settings and help", "/guide/version3.html": "Guide: From version 3", "/guide/v3/": "Version 3 guide",
  "/privacy/": "Privacy", "/eula/": "User agreement", missing: "Page not found", other: "Other pages",
};
export const DID = ["scroll_25", "scroll_50", "scroll_75", "scroll_100", "sim", "video", "form_started", "form_sent"];
export const WEEKS = 4;                                // the average is over this many weeks before
const CLICKS_SINCE = "2026-12-31";                     // the day the link clicks began to be counted (../report)
// Same rule as the bop Aero website report: this many visits to one page in a day, and almost nobody scrolls = automated.
const BURST_VISITS = 20, BURST_MAX_SCROLLED = 0.05;

// What a page sent, checked, because anyone can send here. Only our own words are ever stored. Null = not ours.
export function visit(b, bot = false) {
  if (!b || typeof b !== "object" || typeof b.path !== "string") return null;
  let path = b.path.replace(/index\.html$/, "").replace(/^\/(privacy|eula)(\.html)?$/, "/$1/");
  if (!Object.hasOwn(PAGES, path)) path = Object.hasOwn(PAGES, path + "/") ? path + "/" : "other";
  const view = b.view === "phone" ? "phone" : "desktop";
  // A robot that says so is counted as one, and nothing else of it is kept.
  if (bot || b.robot) return b.first === true ? { path, view, names: ["robots"], spots: {} } : null;
  const names = [...new Set(Array.isArray(b.did) ? b.did : [])].filter((n) => DID.includes(n));
  if (b.first === true) names.unshift("visits");
  const spots = {};
  for (const y of (Array.isArray(b.spots) ? b.spots : []).slice(0, 50)) if (Number.isInteger(y) && y >= 0 && y <= 9) spots[y] = (spots[y] || 0) + 1;
  return { path, view, names, spots };
}

// Monday of the last complete Monday-to-Sunday week, in Pacific days.
export function lastWeek(now) {
  const today = pacificDay(now), weekday = new Date(today + "T12:00:00Z").getUTCDay();
  return addDays(today, -((weekday + 6) % 7) - 7);
}

// Totals of the 7 days from `from`.
export function week(visits, clicks, from) {
  const end = addDays(from, 7), within = (r) => r.day >= from && r.day < end;
  const groups = {}, pages = {}, total = {}, links = {};
  for (const r of visits.filter(within)) ((groups[`${r.day}|${r.path}|${r.view}`] ||= { path: r.path, view: r.view, m: {} }).m)[r.name] = r.n;
  let burst = 0;
  for (const { path, view, m } of Object.values(groups)) {
    const scrolled = m.scroll_25 || 0;
    if (m.visits >= BURST_VISITS && scrolled <= BURST_MAX_SCROLLED * m.visits) { burst += m.visits - scrolled; m.visits = scrolled; }
    if (view === "phone") m.phone = m.visits || 0;
    for (const [k, n] of Object.entries(m)) { (pages[path] ||= {})[k] = (pages[path][k] || 0) + n; total[k] = (total[k] || 0) + n; }
  }
  for (const c of clicks.filter(within)) { total[c.what] = (total[c.what] || 0) + c.n; (links[c.what] ||= {})[c.place] = (links[c.what][c.place] || 0) + c.n; }
  return { pages, total, links, burst };
}

const LINES = [
  ["Page visits", "visits"], ["Visits on phones", "phone"], ["Scrolled a quarter of the page", "scroll_25"],
  ["Used the flight simulator", "sim"], ["Played a video", "video"],
  ["App Store clicks on the website", "store", 1], ["App Store clicks from Facebook posts", "fbstore", 1],
  ["Arrived from Facebook", "fbvisit", 1], ["Clicks to bop Aero", "bopaero", 1],
  ["Started the contact form", "form_started"], ["Sent the contact form", "form_sent"],
];
const PLACE = { home: "home page", about: "About", guide: "guide", support: "How to & support", contact: "Contact", legal: "legal pages", other: "other pages", header: "top of a page", footer: "foot of a page" };

// Everything the email shows.
export function report({ from, since, visits, clicks, spots }) {
  const at = (i) => week(visits, clicks, addDays(from, -7 * i));
  const now = at(0), before = Array.from({ length: WEEKS }, (_, i) => ({ from: addDays(from, -7 * (i + 1)), ...at(i + 1) }));
  // Weeks from before counting began are not zeros: they are left out, and shown as a dash.
  const lines = LINES.map(([label, k, link]) => {
    const ok = before.filter((w) => w.from >= (link ? CLICKS_SINCE : since)), val = (w) => w.total[k] || 0;
    return [label, val(now), ok[0] === before[0] && ok.length ? val(before[0]) : null, ok.length ? (ok.reduce((s, w) => s + val(w), 0) / ok.length).toFixed(1) : null];
  });
  const notes = [], t = now.total;
  if (since > from) notes.push(`Counting of visits began on ${date(since)}, so this week isn't complete.`);
  if (!t.visits && !t.robots && !now.burst) notes.push("No visits were counted all week. The counting may have stopped: ask Claude to check it.");
  if ((t.form_started || 0) >= 5 && !t.form_sent) notes.push(`${t.form_started} people started the contact form and nobody sent it. Try the form yourself to rule out a fault.`);
  if (now.burst) notes.push(`${now.burst} visits came in one-day bursts where almost nobody scrolled. They look automated and are left out of every visit number here.`);
  const last = before[0].from >= since ? before[0] : null, n = (w, p, k) => (w.pages[p] && w.pages[p][k]) || 0;
  const table = Object.keys(PAGES).filter((p) => n(now, p, "visits") || (last && n(last, p, "visits")))
    .map((p) => ({ name: PAGES[p], visits: n(now, p, "visits"), before: last && n(last, p, "visits"), half: n(now, p, "scroll_50"), end: n(now, p, "scroll_100") }));
  const heat = Object.keys(PAGES).map((p) => {
    const row = Array(10).fill(0);
    for (const s of spots) if (s.path === p) row[s.y] += s.n;
    return { name: PAGES[p], row };
  }).filter((h) => h.row.some(Boolean));
  const store = Object.entries(now.links.store || {}).sort((a, b) => b[1] - a[1]).map(([p, c]) => `${PLACE[p] || p} ${c}`).join(", ");
  return { from, to: addDays(from, 6), lines, notes, table, heat, store, robots: t.robots || 0 };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const date = (d, o = {}) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...o });
const show = (v) => (v === null ? "–" : String(v));

export function email(r) {
  const get = (label) => r.lines.find((l) => l[0] === label)[1], many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  const clicks = get("App Store clicks on the website") + get("App Store clicks from Facebook posts");
  const subject = `AltitudeAlert website, ${date(r.from)} to ${date(r.to)}: ${many(get("Page visits"), "visit", "visits")}, ${get("Used the flight simulator")} flew the simulator, ${many(clicks, "App Store click", "App Store clicks")}`;
  const range = `${date(r.from, { weekday: "long", month: "long" })} to ${date(r.to, { weekday: "long", month: "long", year: "numeric" })}`;
  const foot = `Weekly numbers are small, so judge a change by the 4-week average. A visit is one page opened, not one person, and your own visits count. Days are Pacific time, as in the daily report. A dash means it wasn't counted yet. ${many(r.robots, "visit", "visits")} by robots that say so were left out.`;
  const text = ["AltitudeAlert website, " + range, ...r.notes.map((n) => "! " + n), "",
    ...r.lines.map(([l, a, b, v]) => `${l}: ${a} (week before ${show(b)}, 4-week average ${show(v)})`), ...(r.store ? [`App Store links used on the website: ${r.store}`] : []), "", "BY PAGE",
    ...r.table.map((p) => `${p.name}: ${p.visits} visits (week before ${show(p.before)}), ${p.half} got halfway, ${p.end} reached the end`), "",
    "WHERE THEY CLICKED (tenths of the page, top to bottom)", ...r.heat.map((h) => `${h.name}: ${h.row.join(" ")}`), "", foot].join("\n");
  // Mail apps ignore style sheets, so every style is written on the element itself.
  const grey = "color:#56636b;", cell = "padding:7px 0;border-bottom:1px solid #e3e7ea;", num = cell + "text-align:right;padding-left:12px;white-space:nowrap;";
  const th = (t, left) => `<th style="${left ? "text-align:left;" : "text-align:right;padding-left:12px;"}${grey}font-size:12px;font-weight:normal;vertical-align:bottom">${t}</th>`;
  const h2 = (t) => `<h2 style="font-size:16px;margin:26px 0 6px;color:#003666">${t}</h2>`;
  const open = '<table style="width:100%;border-collapse:collapse" cellpadding="0" cellspacing="0">';
  // White to the site's amber, #F2A51A
  const shade = (n, max) => { const a = 0.15 + 0.85 * Math.sqrt(n / max), mix = (c) => Math.round(255 + (c - 255) * a); return n ? `rgb(${mix(242)},${mix(165)},${mix(26)})` : "#f1f3f5"; };
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#fff;color:#1d2529;font:15px/1.4 -apple-system,Helvetica,Arial,sans-serif"><div style="max-width:600px;margin:0 auto;padding:20px">
<h1 style="font-size:21px;margin:0 0 2px;color:#003666">AltitudeAlert website</h1><p style="margin:0 0 14px;${grey}">${esc(range)}</p>
${r.notes.map((n) => `<p style="margin:0 0 12px;padding:10px 12px;background:#fff4d6;border:1px solid #ffc400">${esc(n)}</p>`).join("")}
${open}<tr>${th("", 1)}${th("This week")}${th("Week before")}${th("4-week average")}</tr>
${r.lines.map(([l, a, b, v]) => `<tr><td style="${cell}">${esc(l)}${l === "App Store clicks on the website" && r.store ? `<br><span style="${grey}font-size:12px">${esc(r.store)}</span>` : ""}</td><td style="${num}font-weight:bold">${a}</td><td style="${num}${grey}">${show(b)}</td><td style="${num}${grey}">${show(v)}</td></tr>`).join("")}</table>
${h2("By page")}${r.table.length ? `${open}<tr>${th("", 1)}${th("Visits")}${th("Week before")}${th("Got halfway")}${th("Reached the end")}</tr>
${r.table.map((p) => `<tr><td style="${cell}">${esc(p.name)}</td><td style="${num}font-weight:bold">${p.visits}</td><td style="${num}${grey}">${show(p.before)}</td><td style="${num}">${p.half}</td><td style="${num}">${p.end}</td></tr>`).join("")}</table>` : "<p>No visits.</p>"}
${h2("Where they clicked")}<p style="margin:0 0 8px;${grey}font-size:13px">Each row is one page, its top on the left and its foot on the right. Numbers are clicks; darker means more. Phone and computer together.</p>
${r.heat.length ? `${open}${r.heat.map((h) => { const max = Math.max(...h.row); return `<tr><td style="padding:3px 8px 3px 0;font-size:13px">${esc(h.name)}</td>${h.row.map((n) => `<td style="width:7%;height:26px;text-align:center;font-size:12px;border:1px solid #fff;background:${shade(n, max)}">${n || ""}</td>`).join("")}</tr>`; }).join("")}</table>` : "<p>No clicks.</p>"}
<p style="margin:22px 0 0;${grey}font-size:12px">${esc(foot)}</p></div></body></html>`;
  return { subject, text, html };
}
