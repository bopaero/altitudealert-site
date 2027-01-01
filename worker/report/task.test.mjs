// node worker/report/task.test.mjs   Checks what the one schedule does at each time of the day. (report.js itself needs Cloudflare, so only `task` is read from it.)
import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
const src = readFileSync(new URL("./report.js", import.meta.url), "utf8").match(/export (function task[\s\S]*?\n})/)[1], task = new Function(src + "; return task")();
const at = (s) => task(new Date(`2027-01-02T${s}:00Z`));
for (let h = 0; h < 24; h++) { const t = String(h).padStart(2, "0"); assert.equal(at(t + ":10").job, "reviews"); assert.equal(at(t + ":30").job, h >= 16 && h <= 22 ? "daily" : "none"); assert.equal(!!at(t + ":30").last, h === 22); }
console.log("schedule ok");
