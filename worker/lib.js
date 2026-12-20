// Pure logic for the support Worker (testable in Node).
export const FROM = "support-form@bopaeroservices.com";
export const TO = "ray@altitudealertapp.com";

export const ORIGINS = new Set([
  "https://www.altitudealertapp.com",
  "https://altitudealertapp.com",
  "https://www.takeoffalertapp.com",
  "https://takeoffalertapp.com",
  "https://bopaero.github.io", // previews of both sites
]);

// One Worker serves both apps' contact forms; the form sends which app it is.
const APPS = ["AltitudeAlert", "TakeoffAlert"];

const LIMITS = {
  app: 20, topic: 20, device: 40, model: 80, os: 20, appVersion: 20, altRef: 20, externalGps: 80,
  subject: 120, message: 5000, steps: 3000, name: 80, email: 120, page: 300, website: 200,
};
const TOPICS = ["Problem", "Question", "Subscription", "Suggestion"];
const EMAIL_RE = /^[^\s@<>"(),;:]+@[^\s@<>"(),;:]+\.[^\s@<>"(),;:]+$/;

/* Best-effort per-isolate limit: a burst from one IP, not a quota. The honeypot and
   the origin check do most of the work. */
const hits = new Map();
export function rateLimited(ip, now = Date.now()) {
  if (!ip) return false;
  const recent = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 5;
}

// Returns { ok, data } or { ok:false, error } with a message fit to show the visitor.
export function clean(input) {
  if (!input || typeof input !== "object") return { ok: false, error: "The form data was unreadable." };
  const d = {};
  for (const [k, max] of Object.entries(LIMITS)) {
    let v = input[k] == null ? "" : String(input[k]);
    // Strip control characters except newlines/tabs in the long fields.
    v = k === "message" || k === "steps"
      ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
      : v.replace(/[\u0000-\u001F\u007F]/g, " ");
    d[k] = v.trim().slice(0, max);
  }
  if (!APPS.includes(d.app)) d.app = "AltitudeAlert";
  if (!TOPICS.includes(d.topic)) return { ok: false, error: "Choose what your message is about." };
  if (!d.name) return { ok: false, error: "Name is required." };
  if (!EMAIL_RE.test(d.email)) return { ok: false, error: "Email doesn't look like a complete address." };
  if (!d.subject) return { ok: false, error: "Summary is required." };
  if (!d.message) return { ok: false, error: "Details are required." };
  if (d.topic === "Problem" && (!d.device || !d.os || !d.appVersion)) {
    return { ok: false, error: `For a problem report, include your device, iOS version and ${d.app} version.` };
  }
  return { ok: true, data: d };
}

const b64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};
const encWord = (s) => (/^[\x20-\x7E]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
// ASCII names as a quoted-string, others as an encoded word: either way a ":" or "@"
// in the name stays part of the name.
const displayName = (s) => {
  const n = s.replace(/["\\]/g, "");
  return /^[\x20-\x7E]*$/.test(n) ? `"${n}"` : encWord(n);
};
const wrap = (s) => s.replace(/.{1,76}/g, "$&\r\n");

export function body(d) {
  const row = (label, v) => (v ? `${label.padEnd(22)}${v}\n` : "");
  return (
    `${d.topic} from ${d.name} <${d.email}>\n` +
    `Reply to this email to answer them directly.\n\n` +
    row("Device:", [d.device, d.model].filter(Boolean).join(", ")) +
    row("iOS / iPadOS:", d.os) +
    row(`${d.app}:`, d.appVersion) +
    row("Altitude reference:", d.altRef) +
    row("External GPS:", d.externalGps) +
    `\nSummary: ${d.subject}\n\n${d.message}\n` +
    (d.steps ? `\nWhat they were doing:\n${d.steps}\n` : "") +
    `\n--\nSent from ${d.page || d.app.toLowerCase() + "app.com/contact"}\n`
  );
}

export function mime(d, { from = FROM, to = TO, now = new Date(), id = crypto.randomUUID() } = {}) {
  const subject = `${d.app} ${d.topic.toLowerCase()}: ${d.subject}`;
  // Every header value is single-line (clean() removed control chars) and the
  // address was validated, so nothing here can inject a header.
  return [
    `From: ${encWord(`${d.app} contact form`)} <${from}>`,
    `To: <${to}>`,
    `Reply-To: ${displayName(d.name)} <${d.email}>`,
    `Subject: ${encWord(subject)}`,
    `Date: ${now.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${id}@bopaeroservices.com>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap(b64(body(d))),
  ].join("\r\n");
}

