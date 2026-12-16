// Live screenshots of the page while it runs, through the Chrome DevTools Protocol.
// usage: node shoot.mjs <html> <outDir> <width> <height> <plan.json>
// plan: [{ "at": ms, "eval": "js", "shot": "name" }, ...]  (times from page load)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const [html, outDir, w, h, planFile] = process.argv.slice(2);
const plan = JSON.parse(readFileSync(planFile, 'utf8'));
mkdirSync(outDir, { recursive: true });
const port = 9300 + Math.floor(Math.random() * 400);
const profile = path.join(os.tmpdir(), 'bt-' + Date.now());
const proc = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--hide-scrollbars', `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let t; for (let i = 0; i < 60; i++) { try { t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (t.find(x => x.type === 'page')) break; } catch {} await sleep(200); }
const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(); const logs = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') logs.push('ERR ' + m.params.args.map(a => a.value ?? a.description).join(' ')); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: +(process.env.SCALE || 1), mobile: false });
await send('Page.navigate', { url: pathToFileURL(html).href });
const t0 = Date.now();
for (const step of plan) {
  const d = step.at - (Date.now() - t0); if (d > 0) await sleep(d);
  if (step.eval) { const r = await send('Runtime.evaluate', { expression: step.eval, awaitPromise: !!step.await, returnByValue: true }); if (step.print) console.log(step.print, JSON.stringify(r.result?.result?.value)); }
  if (step.shot) { const s = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(path.join(outDir, step.shot + '.png'), Buffer.from(s.result.data, 'base64')); }
}
console.log(logs.length ? logs.join('\n') : 'no errors');
ws.close(); proc.kill();
