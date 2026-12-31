// LOOKS AT THE SIMULATOR IN A REAL BROWSER
//
// What it is for: opens the home page at many sizes, plays each scene, and checks that nothing is cut off, that the page is never
//   wider than the screen, that the selected altitude is the largest number, and that the page has no errors. Then it presses every key.
// When to use it: after a change to assets/sim.js, its styles, or the simulator's part of src/index.html.
// How to run it: python3 build.py, a server for _site, then: node tests/sim/page.mjs http://127.0.0.1:8931/ <folder for pictures>
//   It takes under a minute, needs Google Chrome, and changes nothing.
import { spawn } from "child_process"; import { writeFileSync, mkdtempSync, rmSync } from "fs"; import { tmpdir } from "os"; import { join } from "path";
const [url, out] = process.argv.slice(2), port = 9400 + Math.floor(Math.random() * 400), home = mkdtempSync(join(tmpdir(), "sim"));
const SIZES = [[1440, 900], [1280, 800], [1024, 768], [932, 430], [844, 390], [768, 1024], [667, 375], [590, 440], [568, 320], [640, 900], [440, 956], [402, 874], [375, 667], [320, 568]];
// scene, and how many simulated seconds into it: chosen to show each look of the screen
const LOOKS = [["vnav", 0], ["vnav", 60], ["vnav", 520], ["whole", 340], ["drift", 60], ["minimums", 190], ["mine", 80], ["oxygen", 40], ["basic", 50], ["basic", 110]];
const p = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--mute-audio", "--remote-debugging-port=" + port, "--user-data-dir=" + home, "about:blank"], { stdio: "ignore" });
const nap = t => new Promise(r => setTimeout(r, t)); let tab;
for (let i = 0; i < 60 && !tab; i++) { await nap(200); try { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === "page"); } catch {} }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0, bad = 0; const wait = {}, wrong = t => { bad++; console.log("WRONG", t); };
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) wait[d.id]?.(d.result || d); if (d.method === "Runtime.exceptionThrown") wrong(d.params.exceptionDetails.exception?.description); };
const c = (method, params = {}) => new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
const ev = async e => { const r = await c("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) wrong(r.exceptionDetails.exception?.description); return r.result?.value; };
// Anything whose words are wider or taller than its box, or that sticks out of the screen
const FIT = `(()=>{const o=[],W=innerWidth;if(document.documentElement.scrollWidth>W)o.push('page '+document.documentElement.scrollWidth);
 document.querySelectorAll('#sim .key,#sim .f-sel,#sim .f-vnav,#sim .f-state,#sim .f-top p,#sim .v-now b,#sim .f-vnav p,#sim .watch,#sim .watch>*,#sim .face,#sim .phone,#sim .sim-vs').forEach(e=>{if(!e.offsetParent)return;const r=e.getBoundingClientRect();
  if(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)o.push((e.id||e.className)+' "'+e.innerText.slice(0,30).replace(/\\n/g,' ')+'" '+e.scrollWidth+'>'+e.clientWidth+' '+e.scrollHeight+'>'+e.clientHeight);
  const t=e.closest('.phone');if(t&&e!==t){const q=t.getBoundingClientRect();if(r.right>q.right-3||r.bottom>q.bottom-3)o.push((e.id||e.className)+' leaves the phone')}});return o.join('; ')})()`;
await c("Page.enable"); await c("Runtime.enable");
for (const [w, h] of SIZES) {
  await c("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 950 });
  await c("Page.navigate", { url }); await nap(700); await ev("document.fonts.ready.then(()=>1)");
  await ev("document.getElementById('sim-pause').click()");
  for (const [i, [scene, sec]] of LOOKS.entries()) {
    await ev(`(()=>{const s=document.getElementById('sim').sim;s.start('${scene}');s.skip(${sec})})()`);
    const f = await ev(FIT); if (f) wrong(`${w}x${h} ${scene} ${sec}: ${f}`);
    if (out && [1280, 844, 590, 402].includes(w)) {
      const y = await ev("Math.round(document.getElementById('sim').getBoundingClientRect().top+scrollY)"), H = await ev("document.getElementById('sim').offsetHeight");
      const r = await c("Page.captureScreenshot", { captureBeyondViewport: true, clip: { x: 0, y: i ? y : 0, width: w, height: i ? H : y + H, scale: 1 } });
      writeFileSync(join(out, `sim-${w}-${i}-${scene}.png`), Buffer.from(r.data, "base64"));
    }
  }
}
// Every key, as a visitor would press it
const say = await ev(`(async()=>{const q=i=>document.getElementById(i),o=[],z=t=>new Promise(r=>setTimeout(r,t)),t=(n,b)=>{if(!b)o.push(n)};q('sim').scrollIntoView();await z(300);
 const s=q('sim').sim,f=()=>s.flight();document.querySelector('[data-scene=vnav]').click();await z(500);t('it does not fly',f().t>1);
 document.querySelector('[data-pull="1"]').click();t('climb',!f().auto&&f().want===500);document.querySelector('[data-pull="1"]').click();t('climb twice',f().want===1000);
 document.querySelector('[data-pull="-1"]').click();t('down from a climb',f().want<=0);document.querySelector('[data-pull="0"]').click();t('level',f().want===0);
 document.querySelector('[data-step="-1000"]').click();t('select',f().engine.s.sel===12000);q('sim-alerts').click();q('sim-cancel').click();t('alerts off',f().engine.alertsOff);q('sim-resume').click();t('resume',!f().engine.alertsOff);
 q('sim-mins').click();q('sim-mins').click();t('arm',f().engine.armed);q('sim-mode').click();t('basic',f().engine.s.basic);q('sim-tape').click();t('tap to hold',f().engine.held!==null);q('sim-hold').click();t('end hold',f().engine.held===null);
 q('sim-mode').click();q('sim-auto').click();t('auto',f().auto);q('sim-pause').click();const a=f().t;await z(300);t('pause',f().t===a);q('sim-pause').click();await z(300);t('play',f().t>a);q('sim-sound').click();q('sim-sound').click();q('sim-fast').click();q('sim-again').click();t('again',f().t<5);
 scrollTo(0,document.body.scrollHeight);await z(400);const b=f().t;await z(300);t('it flies while nobody looks',f().t===b);return o.join(', ')})()`);
if (say) wrong("keys: " + say);
console.log(bad ? `FAIL  ${bad} things to look at` : `PASS  ${SIZES.length} sizes, ${LOOKS.length} looks each, and every key`);
ws.close(); p.kill(); await nap(500); try { rmSync(home, { recursive: true, force: true }); } catch {} process.exit(bad ? 1 : 0);
