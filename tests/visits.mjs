// CHECKS THE VISIT COUNTING IN A REAL BROWSER
//
// What it is for: opens the built pages, scrolls and clicks like a person, and checks what the page would tell the weekly
//   report Worker. Everything stays on this Mac: a small server here stands in for the Worker.
// When to use it: after a change to assets/visits.js, the simulator's buttons, the videos or the contact form.
// How to run it: node tests/visits.mjs    (about 25 seconds, needs Google Chrome). It builds the site with counting on, and
//   builds it again the normal way at the end.
import { spawn, execFileSync } from "child_process"; import { createServer } from "http"; import { readFileSync, existsSync, mkdtempSync, rmSync } from "fs"; import { tmpdir } from "os"; import { join, extname } from "path"; import assert from "assert/strict";
const nap = (t) => new Promise((r) => setTimeout(r, t)), repo = new URL("..", import.meta.url).pathname, root = join(repo, "_site");
let got = [];
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
const server = createServer((q, a) => {
  const path = new URL(q.url, "http://x").pathname;
  if (q.method === "POST") { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { if (path === "/v") got.push(JSON.parse(b)); a.writeHead(path === "/support" ? 200 : 204, { "Content-Type": "application/json" }).end(path === "/support" ? '{"ok":true}' : ""); }); return; }
  let f = join(root, path), code = 200; if (f.endsWith("/")) f += "index.html";
  if (!existsSync(f)) { f = join(root, "404.html"); code = 404; }
  let body = readFileSync(f);
  // never the real Workers
  if (f.endsWith(".html")) body = body.toString().replace(/data-report="[^"]*"/, 'data-report=""').replace(/data-endpoint="[^"]*"/, 'data-endpoint="/support"');
  a.writeHead(code, { "Content-Type": TYPES[extname(f)] || "application/octet-stream" }).end(body);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const site = `http://127.0.0.1:${server.address().port}`, port = 9400 + Math.floor(Math.random() * 400), home = mkdtempSync(join(tmpdir(), "visits"));
const build = (on) => execFileSync("python3", ["build.py"], { cwd: repo, env: { ...process.env, ...(on ? { VISIT_ENDPOINT: site } : {}) } });
let chrome, failed = null;
try {
  build(true);
  chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--disable-gpu", "--mute-audio", "--window-size=1200,800", "--remote-debugging-port=" + port, "--user-data-dir=" + home, "about:blank"], { stdio: "ignore" });
  let tab; for (let i = 0; i < 60 && !tab; i++) { await nap(200); try { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === "page"); } catch {} }
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = {}, faults = []; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait[d.id](d.result || d); if (d.method === "Runtime.exceptionThrown") faults.push(d.params.exceptionDetails.exception?.description); };
  const c = (method, params = {}) => new Promise((r) => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => (await c("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;
  await c("Page.enable"); await c("Runtime.enable");
  const open = async (path) => { await c("Page.navigate", { url: site + path }); await nap(900); };
  const leave = async () => { await c("Page.navigate", { url: "about:blank" }); await nap(400); const g = got; got = []; return g; };
  // a real mouse click in the middle of the thing
  const press = async (sel) => {
    const [x, y] = JSON.parse(await js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});e.scrollIntoView({block:"center",behavior:"instant"});const r=e.getBoundingClientRect();return JSON.stringify([r.x+r.width/2,r.y+r.height/2])})()`));
    for (const type of ["mousePressed", "mouseReleased"]) await c("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); await nap(250);
  };
  const robot = await js("navigator.webdriver"); // this Chrome may say so itself; real visitors' browsers don't

  await open("/"); let g = await leave();
  assert.equal(g.length, 1); assert.equal(g[0].path, "/"); assert.equal(g[0].view, "desktop"); assert.equal(g[0].first, true); assert.deepEqual(g[0].did, []); assert.deepEqual(g[0].spots, []); assert.equal(!!g[0].robot, robot);
  assert.deepEqual(Object.keys(g[0]).filter((k) => k !== "robot").sort(), ["did", "first", "path", "spots", "view"], "nothing else may be sent");

  await open("/"); await press("#sim-mine"); await press("#sim-fast"); g = await leave();
  assert.equal(g[0].did.filter((x) => x === "sim").length, 1); assert.equal(g[0].spots.length, 2); assert.ok(g[0].spots.every((y) => y >= 0 && y <= 9));
  await open("/"); await js("scrollTo({top:1e6,behavior:'instant'})"); await nap(300); g = await leave();
  assert.deepEqual(g[0].did, ["scroll_25", "scroll_50", "scroll_75", "scroll_100"]);

  // put in the background and brought back: the visit counts once, what happens later is added
  const hide = (s) => js(`Object.defineProperty(document,"visibilityState",{value:"${s}",configurable:true});document.dispatchEvent(new Event("visibilitychange"))`);
  await open("/how-to-and-support/"); await hide("hidden"); await hide("visible"); await press("a[data-yt]"); g = await leave();
  assert.deepEqual(g.map((x) => x.first), [true, false]); assert.ok(g[1].did.includes("video"));

  // the contact form, filled in with made-up words: none of them may be in the messages
  await open("/contact/");
  await js(`(()=>{const f=document.getElementById("support-form");f.querySelector("input[name=topic][value=Question]").click();
    for(const [k,v] of Object.entries({subject:"SECRETWORD",message:"SECRETWORD",name:"SECRETWORD",email:"SECRETWORD@example.com",email2:"SECRETWORD@example.com"})){f[k].value=v;f[k].dispatchEvent(new Event("input",{bubbles:true}))}
    f.querySelectorAll("[required]").forEach(e=>{if(!e.value&&e.tagName==="SELECT")e.selectedIndex=1;else if(!e.value)e.value="x"});f.requestSubmit()})()`);
  await nap(700); g = await leave();
  const did = g.flatMap((x) => x.did); assert.ok(did.includes("form_started") && did.includes("form_sent"), did.join()); assert.ok(!/SECRET/i.test(JSON.stringify(g)));

  for (const p of ["/guide/", "/guide/vnav.html", "/guide/v3/", "/privacy/", "/about/"]) { await open(p); g = await leave(); assert.equal(g.length, 1, p); assert.equal(g[0].path, p); }
  await open("/no-such-page"); g = await leave(); assert.equal(g[0].path, "missing");
  await open("/guide/app.html"); assert.deepEqual(await leave(), [], "the copy for version 3 of the app must stay untouched");
  await c("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true }); await open("/"); g = await leave(); assert.equal(g[0].view, "phone");

  build(false); await open("/"); assert.ok(!(await js("document.documentElement.outerHTML")).includes("visits.js") || JSON.parse(readFileSync(join(repo, "data/app.json"))).visitEndpoint, "off must mean off");
  assert.deepEqual(faults, []);
  console.log("visit counting: ok");
} catch (e) { failed = e; } finally { chrome?.kill(); server.close(); server.closeAllConnections(); await nap(300); try { rmSync(home, { recursive: true, force: true }); } catch {} build(false); }
if (failed) { console.error(failed); process.exit(1); }
