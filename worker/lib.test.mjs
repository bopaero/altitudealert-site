// node worker/lib.test.mjs
import assert from "node:assert/strict";
import { clean, mime, body, rateLimited, ORIGINS } from "./lib.js";

const good = {
  topic: "Problem", device: "iPad (Wi‑Fi only)", model: "iPad mini (6th generation)", os: "26.2",
  appVersion: "3.4.1", altRef: "GPS", externalGps: "Bad Elf Pro", subject: "Callouts stop in background",
  message: "Line one\r\nLine two", steps: "", name: "Ann Pilot", email: "ann@example.com", website: "",
  page: "https://www.altitudealertapp.com/contact/",
};
let n = 0; const t = (name, fn) => { fn(); n++; };

t("accepts a complete problem report", () => { const c = clean(good); assert.ok(c.ok); assert.equal(c.data.message, "Line one\nLine two"); });
t("problem needs device fields", () => assert.equal(clean({ ...good, os: "" }).ok, false));
t("question doesn't need device fields", () => assert.ok(clean({ ...good, topic: "Question", device: "", os: "", appVersion: "" }).ok));
t("rejects unknown topic", () => assert.equal(clean({ ...good, topic: "Spam" }).ok, false));
t("rejects bad email", () => { for (const e of ["", "ann", "ann@x", "a b@x.com", "a@x.com\r\nBcc: z@z.com", "<a@x.com>"]) assert.equal(clean({ ...good, email: e }).ok, false, e); });
t("non-object input", () => { assert.equal(clean(null).ok, false); assert.equal(clean("x").ok, false); });
t("caps field lengths", () => { const c = clean({ ...good, message: "x".repeat(9000), subject: "s".repeat(500) }); assert.equal(c.data.message.length, 5000); assert.equal(c.data.subject.length, 120); });

t("header injection via name/subject is neutralised", () => {
  const c = clean({ ...good, name: "Eve\r\nBcc: victim@example.com", subject: "Hi\nBcc: x@y.com" });
  assert.ok(c.ok);
  const raw = mime(c.data, { now: new Date(0), id: "x" });
  const headers = raw.split("\r\n\r\n")[0].split("\r\n");
  assert.ok(!headers.some((h) => /^bcc:/i.test(h)), "no Bcc header");
  assert.equal(headers.length, 9);
});

t("MIME has Reply-To = sender and base64 UTF-8 body", () => {
  const raw = mime(clean({ ...good, name: "Zoë", subject: "Höhe" }).data, { now: new Date(0), id: "x" });
  assert.match(raw, /^Reply-To: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <ann@example\.com>$/m);
  assert.match(raw, /^To: <ray@altitudealertapp\.com>$/m);
  assert.match(raw, /^Subject: =\?UTF-8\?B\?/m);
  const b = raw.split("\r\n\r\n")[1].replace(/\r\n/g, "");
  const decoded = new TextDecoder().decode(Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0)));
  assert.match(decoded, /Problem from Zoë <ann@example\.com>/);
  assert.match(decoded, /iOS \/ iPadOS:\s+26\.2/);
  assert.match(decoded, /External GPS:\s+Bad Elf Pro/);
});

t("body omits empty optional rows", () => { const d = clean({ ...good, altRef: "", externalGps: "" }).data; assert.doesNotMatch(body(d), /Altitude reference|External GPS/); });
t("rate limit trips after 5 per 10 min", () => { for (let i = 0; i < 5; i++) assert.equal(rateLimited("1.2.3.4", 1000 + i), false); assert.equal(rateLimited("1.2.3.4", 2000), true); assert.equal(rateLimited("1.2.3.4", 2000 + 11 * 60 * 1000), false); });

t("TakeoffAlert requests are labelled TakeoffAlert", () => {
  const c = clean({ ...good, app: "TakeoffAlert", appVersion: "1.0.4", page: "https://www.takeoffalertapp.com/contact/" });
  assert.ok(c.ok);
  const raw = mime(c.data, { now: new Date(0), id: "x" });
  assert.match(raw, /^From: TakeoffAlert contact form </m);
  assert.match(raw, /^Subject: TakeoffAlert problem: /m);
  const b = raw.split("\r\n\r\n")[1].replace(/\r\n/g, "");
  const decoded = new TextDecoder().decode(Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0)));
  assert.match(decoded, /TakeoffAlert:\s+1\.0\.4/);
  assert.equal(clean({ ...good, os: "", app: "TakeoffAlert" }).error, "For a problem report, include your device, iOS version and TakeoffAlert version.");
});
t("missing or unknown app falls back to AltitudeAlert", () => {
  assert.equal(clean(good).data.app, "AltitudeAlert");
  assert.equal(clean({ ...good, app: "Evil\r\nBcc: x" }).data.app, "AltitudeAlert");
  assert.match(mime(clean(good).data, { now: new Date(0), id: "x" }), /^Subject: AltitudeAlert problem: /m);
});
t("allows both sites' origins", () => {
  for (const o of ["https://www.takeoffalertapp.com", "https://takeoffalertapp.com", "https://www.altitudealertapp.com"]) assert.ok(ORIGINS.has(o), o);
  assert.ok(!ORIGINS.has("https://evil.example"));
});

console.log(`${n} tests passed`);
{ const raw = mime(clean({ ...good, name: "Eve Bcc: x@y.com" }).data, { now: new Date(0), id: "x" });
  assert.match(raw, /^Reply-To: "Eve Bcc: x@y\.com" <ann@example\.com>$/m); console.log("quoted display name ok"); }
