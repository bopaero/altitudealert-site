// Pure logic for the daily report Worker (testable in Node, no network and no database here).

// ---- What we are reporting on ----
export const APP_ID = "1458647184"; // AltitudeAlert in the App Store. TakeoffAlert is in the same Apple account and is left out.
export const STORE_URL = `https://apps.apple.com/app/id${APP_ID}`;
// The two subscriptions, by product ID. Apple's sales report lists a purchase under its own ID, not under the app's.
export const PRODUCTS = {
  "com.raymondChase.AltitudeAlertAppUniversal.monthlySubscription": "Monthly",
  "com.raymondChase.AltitudeAlertAppUniversal.annualSubscription": "Annual",
};

// ---- Clicks ----
export const ORIGINS = new Set(["https://www.altitudealertapp.com", "https://altitudealertapp.com"]);
// what: "store" = App Store link on the site, "bopaero" = link to bop Aero, "fbvisit" = arrived on the site from
// Facebook, "fbstore" = the App Store link in a Facebook post (goes through this Worker, /app).
export const KINDS = ["store", "bopaero", "fbvisit", "fbstore"];
// Only these words are ever stored as the place, so a stranger can't fill the database with text of their own.
export const PLACES = ["home", "about", "guide", "support", "contact", "legal", "other", "header", "footer", "facebook"];

// The body the site sends, checked. Returns null when it isn't one of ours.
export function click(input) {
  if (!input || typeof input !== "object") return null;
  const { what, place } = input;
  if (!["store", "bopaero", "fbvisit"].includes(what)) return null; // fbstore is counted only by /app
  return { what, place: PLACES.includes(place) ? place : "other" };
}

// Link previews and search robots open links too. They must not count as people.
// Facebook's own in-app browser ("FBAN", "FBAV") is a person and does count.
export function isBot(ua) {
  return !ua || /bot\b|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|meta-external|whatsapp|curl|wget|python|headless|monitor/i.test(ua);
}

/* Best-effort limit in this copy of the Worker's memory only: at most 20 clicks a minute from one address. The address
   is never stored. It keeps a stuck page or a prank from filling the report. */
const hits = new Map();
export function tooMany(ip, now = Date.now()) {
  if (!ip) return false;
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60000);
  recent.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(ip, recent);
  return recent.length > 20;
}

// ---- Days ----
// Apple's daily sales reports use the Pacific day, so the clicks do too. That keeps one column = one day.
export const pacificDay = (date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
const noon = (day) => new Date(day + "T12:00:00Z"); // noon, so a change to summer time can't move it to another day
export function addDays(day, n) {
  const d = noon(day);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const words = (day, style) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: style, month: style, day: "numeric" }).format(noon(day));
export const longDay = (day) => words(day, "long");
export const shortDay = (day) => words(day, "short");

// ---- Signing in to Apple ----
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const text64 = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
// A pass that lasts 10 minutes (Apple allows up to 20). `pem` is the .p8 key's text, kept only as a Cloudflare secret.
export async function appleToken({ keyId, issuerId, pem }, now = Date.now()) {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const iat = Math.floor(now / 1000);
  const head = `${text64({ alg: "ES256", kid: keyId, typ: "JWT" })}.${text64({ iss: issuerId, iat, exp: iat + 600, aud: "appstoreconnect-v1" })}`;
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(head));
  return `${head}.${b64url(sig)}`;
}

export const REPORTS = {
  sales: { reportType: "SALES", reportSubType: "SUMMARY", version: "1_0" },
  events: { reportType: "SUBSCRIPTION_EVENT", reportSubType: "SUMMARY", version: "1_3" },
  plans: { reportType: "SUBSCRIPTION", reportSubType: "SUMMARY", version: "1_3" },
};
export function reportUrl(kind, day, vendor) {
  const q = new URLSearchParams({ "filter[frequency]": "DAILY", "filter[reportDate]": day, "filter[vendorNumber]": vendor });
  for (const [k, v] of Object.entries(REPORTS[kind])) q.set(`filter[${k}]`, v);
  return `https://api.appstoreconnect.apple.com/v1/salesReports?${q}`;
}
// Apple answers 404 both for "nothing sold that day" and for "not ready yet". Only the words tell them apart.
export function notFoundMeans(body) {
  let detail = "";
  try { detail = JSON.parse(body).errors.map((e) => `${e.title} ${e.detail}`).join(" "); } catch { /* not the usual form: treat as not ready */ }
  return /there were no /i.test(detail) ? "empty" : "wait";
}

// ---- Reading Apple's reports (text with tabs, first line = column names) ----
export function rows(tsv) {
  const lines = tsv.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const names = lines[0].split("\t").map((s) => s.trim());
  return lines.slice(1).map((l) => {
    const c = l.split("\t");
    return Object.fromEntries(names.map((name, i) => [name, (c[i] || "").trim()]));
  });
}
const num = (s) => { const v = parseFloat(String(s || "").replace(/,/g, "")); return Number.isFinite(v) ? v : 0; };
// Reads a value that must be there. Without this, a column Apple renames would quietly report zeros.
function need(row, name) {
  if (!(name in row)) throw new Error(`Apple's report has no "${name}" column any more`);
  return row[name];
}

export function sales(list) {
  const r = { downloads: 0, again: 0, updates: 0, purchases: 0, refunds: 0, byProduct: {}, byVersion: {}, proceeds: {} };
  for (const x of list) {
    const type = need(x, "Product Type Identifier"), units = num(need(x, "Units"));
    if (need(x, "Apple Identifier") === APP_ID) {
      // 1… = first download, 3… = downloaded again, 7… = update. The letter after it is only the kind of device.
      if (/^1/.test(type)) r.downloads += units;
      else if (/^3/.test(type)) r.again += units;
      else if (/^7/.test(type)) { const v = x.Version || "?"; r.updates += units; r.byVersion[v] = (r.byVersion[v] || 0) + units; }
      continue;
    }
    const name = PRODUCTS[need(x, "SKU")];
    if (!name) continue; // another app
    // A free trial is in the list as a purchase at price 0. It is counted under subscriptions, not as money.
    // Apple's help page calls the column "(per unit)", the file itself may not.
    const each = Math.abs(num("Developer Proceeds (per unit)" in x ? x["Developer Proceeds (per unit)"] : need(x, "Developer Proceeds")));
    if (!each) continue;
    if (units < 0) r.refunds -= units;
    else { r.purchases += units; r.byProduct[name] = (r.byProduct[name] || 0) + units; }
    const cur = need(x, "Currency of Proceeds");
    r.proceeds[cur] = (r.proceeds[cur] || 0) + units * each; // a refund has negative units, so it is taken off
  }
  return r;
}

// Apple's own names for what happened to subscriptions that day, sorted into groups.
export function events(list) {
  const r = { started: 0, paid: 0, canceled: 0, renewed: 0, refunded: 0 };
  for (const x of list) {
    if (need(x, "App Apple ID") !== APP_ID) continue;
    const e = need(x, "Event"), q = num(need(x, "Quantity"));
    if (/^(start |subscribe$|opt-in$|reactivate)/i.test(e)) r.started += q;
    else if (/^paid subscription from/i.test(e)) r.paid += q;
    else if (/^cancel/i.test(e)) r.canceled += q;
    else if (/^refund/i.test(e)) r.refunded += q;
    else if (/^renew/i.test(e)) r.renewed += q;
  }
  return r;
}

export function plans(list) {
  const r = { paid: 0, trial: 0 };
  for (const x of list) {
    if (need(x, "App Apple ID") !== APP_ID) continue;
    r.paid += num(need(x, "Active Standard Price Subscriptions"));
    for (const [k, v] of Object.entries(x)) if (/^Active Free Trial/i.test(k)) r.trial += num(v);
  }
  return r;
}

// Database rows { what, place, n } to totals and, per kind, how many at each place.
export function clicks(list) {
  const r = Object.fromEntries(KINDS.map((k) => [k, { n: 0, places: {} }]));
  for (const x of list) if (r[x.what]) { r[x.what].n += x.n; r[x.what].places[x.place] = (r[x.what].places[x.place] || 0) + x.n; }
  return r;
}

// ---- The email ----
function money(p) {
  const all = Object.entries(p || {}).filter(([, v]) => Math.abs(v) >= 0.005).sort(([a], [b]) => (b === "USD") - (a === "USD") || a.localeCompare(b));
  return all.length ? all.map(([c, v]) => new Intl.NumberFormat("en-US", { style: "currency", currency: c }).format(v)).join(" + ") : "$0.00";
}
const PLACE_NAMES = {
  home: "home page", about: "About", guide: "guide", support: "How to & support", contact: "Contact", legal: "legal pages",
  other: "other pages", header: "top of a page", footer: "foot of a page", facebook: "Facebook",
};
const most = (o, names = {}) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${names[k] || k} ${v}`).join(", ");

// a = yesterday, b = the day before. Each is { sales, events, plans, clicks, rc, rcNow }; a part that hasn't come is null.
// rc = RevenueCat's numbers of that day, rcNow = its numbers at the moment that day's report was made.
// Returns groups of lines: [label, yesterday, the day before, note].
export function table(a, b) {
  const pick = (d, part, f) => (d && d[part] ? f(d[part]) : null);
  const line = (label, part, f, note) => [label, pick(a, part, f), pick(b, part, f), (note && pick(a, part, note)) || ""];
  const usd = (v) => (v === null ? null : money({ USD: v }));
  const rc = a.rc || a.rcNow ? [["Subscriptions, from RevenueCat", [
    line("Paying, when this was sent", "rcNow", (r) => r.active),
    line("In a free trial, when this was sent", "rcNow", (r) => r.trials),
    line("New paid subscriptions", "rc", (r) => r.subs),
    line("New free trials", "rc", (r) => r.trials),
    line("Revenue, before Apple's share and taxes", "rc", (r) => usd(r.gross)),
    line("Revenue, after Apple's share and taxes", "rc", (r) => usd(r.net)),
    line("Monthly recurring revenue", "rcNow", (r) => usd(r.mrr)),
    line("Revenue, last 28 days, before Apple's share", "rcNow", (r) => usd(r.month)),
  ]]] : [];
  return [
    ...rc,
    ["App Store", [
      line("New downloads", "sales", (s) => s.downloads),
      line("Downloaded again", "sales", (s) => s.again),
      line("Updates", "sales", (s) => s.updates, (s) => most(s.byVersion)),
    ]],
    ["Money", [
      line("Paid subscription charges", "sales", (s) => s.purchases, (s) => most(s.byProduct)),
      line("Refunds", "sales", (s) => s.refunds),
      line("Your proceeds, after Apple's share", "sales", (s) => money(s.proceeds)),
    ]],
    ["Subscriptions, from Apple", [
      line("Started, trials included", "events", (e) => e.started),
      line("Trial turned into paid", "events", (e) => e.paid),
      line("Canceled", "events", (e) => e.canceled),
      line("Paying now", "plans", (p) => p.paid),
      line("In a free trial now", "plans", (p) => p.trial),
    ]],
    ["Clicks", [
      line("App Store link on the website", "clicks", (c) => c.store.n, (c) => most(c.store.places, PLACE_NAMES)),
      line("App Store link on Facebook", "clicks", (c) => c.fbstore.n),
      line("Facebook to the website", "clicks", (c) => c.fbvisit.n),
      line("Website to bop Aero", "clicks", (c) => c.bopaero.n, (c) => most(c.bopaero.places, PLACE_NAMES)),
    ]],
  ];
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const show = (v) => (v === null ? "–" : String(v));

// `early` = the first mail of a day on which Apple is late: groups with nothing in them yet are left out.
export function email(day, a, b, problems = [], early = false) {
  const groups = table(a, b).filter(([, ls]) => !early || ls.some(([, x]) => x !== null)), prev = addDays(day, -1), s = a.sales;
  const gross = a.rc && a.rc.gross;
  const subject = early
    ? `AltitudeAlert ${shortDay(day)}: ${typeof gross === "number" ? `${money({ USD: gross })} revenue, ` : ""}Apple's numbers to follow`
    : s
    ? `AltitudeAlert ${shortDay(day)}: ${s.downloads} new, ${s.updates} updates, ${money(s.proceeds)}`
    : `AltitudeAlert ${shortDay(day)}: Apple's numbers are missing`;
  const foot = "Days are Pacific time, as in Apple's reports." + (a.rc || a.rcNow ? " RevenueCat's days are UTC, so its numbers and Apple's don't match exactly." : "") + " Clicks are not people: someone who clicks twice counts twice. A dash means there was no number.";
  const text = [
    `AltitudeAlert, ${longDay(day)}`, ...problems.map((p) => `! ${p}`),
    ...groups.map(([g, ls]) => `\n${g.toUpperCase()}\n` + ls.map(([l, x, y, note]) => `${l}: ${show(x)} (day before: ${show(y)})${note ? ` [${note}]` : ""}`).join("\n")),
    `\n${foot}`,
  ].join("\n");
  // Mail apps ignore style sheets, so every style is written on the element itself.
  const grey = "color:#56636b;", td = "padding:7px 0;border-bottom:1px solid #e3e7ea;vertical-align:top;", right = td + "text-align:right;white-space:nowrap;padding-left:14px;";
  const head = (d) => `<td style="text-align:right;${grey}font-size:12px;padding-left:14px;white-space:nowrap">${esc(shortDay(d))}</td>`;
  const row = ([l, x, y, note]) => `<tr><td style="${td}">${esc(l)}${note ? `<br><span style="${grey}font-size:12px">${esc(note)}</span>` : ""}</td><td style="${right}font-weight:bold">${esc(show(x))}</td><td style="${right}${grey}">${esc(show(y))}</td></tr>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#fff;color:#1d2529;font:15px/1.4 -apple-system,Helvetica,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;padding:20px">
<h1 style="font-size:20px;margin:0 0 2px">AltitudeAlert</h1><p style="margin:0 0 14px;${grey}">${esc(longDay(day))}</p>
${problems.map((p) => `<p style="margin:0 0 12px;padding:10px 12px;background:#fff4d6;border-left:4px solid #ffc400">${esc(p)}</p>`).join("")}
<table style="width:100%;border-collapse:collapse" cellpadding="0" cellspacing="0"><tr><td></td>${head(day)}${head(prev)}</tr>
${groups.map(([g, ls]) => `<tr><td colspan="3" style="padding:16px 0 4px;font-weight:bold;color:#003666">${esc(g)}</td></tr>${ls.map(row).join("")}`).join("\n")}
</table><p style="margin:16px 0 0;${grey}font-size:12px">${esc(foot)}</p></div></body></html>`;
  return { subject, text, html };
}

function b64(s) {
  let bin = "";
  for (const x of new TextEncoder().encode(s)) bin += String.fromCharCode(x);
  return btoa(bin);
}
// The whole mail as text. `from` and `to` come from the Worker's settings; no address is written in this public code.
export function mime(m, { from, to, now = new Date(), id = crypto.randomUUID() }) {
  const part = (type, s) => `--${id}\r\nContent-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(s).replace(/.{76}/g, "$&\r\n")}\r\n`;
  // The subject can hold a sign such as €, so it is always sent encoded, in pieces short enough for the mail rules.
  const pieces = [""];
  for (const c of m.subject) { if ((pieces[pieces.length - 1] + c).length > 15) pieces.push(""); pieces[pieces.length - 1] += c; }
  return [
    `From: "AltitudeAlert report" <${from}>`, `To: <${to}>`, `Subject: ${pieces.map((s) => `=?UTF-8?B?${b64(s)}?=`).join("\r\n ")}`,
    `Date: ${now.toUTCString().replace("GMT", "+0000")}`, `Message-ID: <${id}@${from.split("@")[1]}>`, "MIME-Version: 1.0",
    `Content-Type: multipart/alternative;\r\n boundary="${id}"`, "", "",
  ].join("\r\n") + part("text/plain", m.text) + part("text/html", m.html) + `--${id}--\r\n`;
}
