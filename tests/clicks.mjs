// CHECKS THE CLICK COUNTING IN A REAL BROWSER
//
// What it is for: opens the built pages, clicks the real links, and checks what the page would tell the report Worker. Everything
//   stays on this Mac: a small server here stands in for the Worker, and the links are stopped before they open Apple or bop Aero.
// When to use it: after a change to the counting in assets/site.js, or to the App Store and bop Aero links.
// How to run it: python3 build.py, then: node tests/clicks.mjs    (about 15 seconds, needs Google Chrome)
import { spawn } from "child_process"; import { createServer } from "http"; import { readFileSync, existsSync, mkdtempSync, rmSync } from "fs"; import { tmpdir } from "os"; import { join, extname } from "path"; import assert from "assert/strict";
const nap = (t) => new Promise((r) => setTimeout(r, t)), root = new URL("../_site", import.meta.url).pathname;
let got = [], on = true;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = createServer((q, a) => {
  const path = new URL(q.url, "http://x").pathname;
  if (path === "/c") { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { got.push(Object.values(JSON.parse(b)).join(" ")); a.writeHead(204).end(); }); return; }
  let f = join(root, path); if (f.endsWith("/")) f += "index.html";
  if (!existsSync(f)) return a.writeHead(404).end();
  let body = readFileSync(f);
  // The built site has no report address until Raymond switches it on; here it gets this server's.
  if (f.endsWith(".html")) body = body.toString().replace(/data-report="[^"]*"/, `data-report="${on ? `http://127.0.0.1:${server.address().port}` : ""}"`);
  a.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream" }).end(body);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const site = `http://127.0.0.1:${server.address().port}`, port = 9400 + Math.floor(Math.random() * 400), home = mkdtempSync(join(tmpdir(), "clicks"));
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--disable-gpu", "--mute-audio", "--remote-debugging-port=" + port, "--user-data-dir=" + home, "about:blank"], { stdio: "ignore" });
let failed = null;
try {
  let tab; for (let i = 0; i < 60 && !tab; i++) { await nap(200); try { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === "page"); } catch {} }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = {}; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait[d.id](d.result || d); };
  const c = (method, params = {}) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  await c("Page.enable");
  await c("Page.addScriptToEvaluateOnNewDocument", { source: "for(const t of ['click','auxclick'])addEventListener(t,e=>{if(e.target.closest&&e.target.closest('a'))e.preventDefault()})" });
  // Opens a page, clicks every link that matches, and returns what was reported
  const visit = async (path, links, referrer) => {
    got = []; await c("Page.navigate", { url: site + path, ...(referrer ? { referrer, referrerPolicy: "unsafeUrl" } : {}) }); await nap(900);
    if (links) await c("Runtime.evaluate", { expression: `document.querySelectorAll(${JSON.stringify(links)}).forEach(a=>a.click())` });
    await nap(500); return got.sort();
  };
  const store = "a[href*='apps.apple.com']", bop = "a[href='https://www.bopaero.com/']";
  assert.deepEqual(await visit("/", store), ["store footer", "store home", "store home"]);
  assert.deepEqual(await visit("/", bop), ["bopaero footer", "bopaero home"]);
  const about = await visit("/about/", bop); assert.ok(about.length >= 3 && about.every((x) => /^bopaero (about|footer)$/.test(x)), about.join());
  assert.deepEqual(await visit("/privacy/", store), ["store footer"]);
  assert.deepEqual(await visit("/", "nav a, a[href^='mailto:'], a[href^='/']").then((x) => x.filter((y) => y !== "store footer")), [], "other links must not count");
  assert.deepEqual(await visit("/?fbclid=abc"), ["fbvisit home"]);
  got = []; await c("Page.reload"); await nap(1200); assert.deepEqual(got, [], "a reload must not count again");
  assert.deepEqual(await visit("/contact/", null, "https://l.facebook.com/"), ["fbvisit contact"]);
  assert.deepEqual(await visit("/contact/", null, "https://www.google.com/"), []);
  on = false; assert.deepEqual(await visit("/?fbclid=abc", store), [], "switched off, nothing may be sent");
  console.log("click counting: ok");
} catch (e) { failed = e; } finally { chrome.kill(); server.close(); server.closeAllConnections(); await nap(300); try { rmSync(home, { recursive: true, force: true }); } catch {} }
if (failed) { console.error(failed.message); process.exit(1); }
