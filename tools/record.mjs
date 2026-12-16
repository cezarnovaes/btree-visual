// Records one full loop of index.html as video frames, on a virtual clock: every frame is exactly 1/fps
// apart no matter how long the screenshot takes, so the motion is smooth and deterministic.
// usage: node record.mjs <html> <outDir> <width> <height> <fps> <maxSeconds> [query]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const [html, outDir, w, h, fpsArg, maxArg, query = '?rec'] = process.argv.slice(2);
const fps = +fpsArg, maxS = +maxArg, dt = 1000 / fps;
mkdirSync(outDir, { recursive: true });
const port = 9800 + Math.floor(Math.random() * 150);
const proc = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${path.join(os.tmpdir(), 'btrec-' + Date.now())}`, '--hide-scrollbars', `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let t; for (let i = 0; i < 60; i++) { try { t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (t.find(x => x.type === 'page')) break; } catch {} await sleep(200); }
const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = new Map(); const logs = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result?.result?.value;

// virtual clock: performance.now, Date.now, timers and requestAnimationFrame only move when we say so
const clock = `(() => {
  let vt = 0, tid = 1, rafs = []; const timers = new Map(), d0 = Date.now();
  performance.now = () => vt; Date.now = () => d0 + vt;
  window.setTimeout = (fn, ms = 0, ...a) => { const i = tid++; timers.set(i, { t: vt + Math.max(0, +ms || 0), fn, a }); return i; };
  window.setInterval = (fn, ms = 0, ...a) => { const i = tid++; timers.set(i, { t: vt + Math.max(1, +ms || 1), fn, a, every: Math.max(1, +ms || 1) }); return i; };
  window.clearTimeout = window.clearInterval = i => timers.delete(i);
  window.requestAnimationFrame = fn => { rafs.push(fn); return rafs.length; };
  window.__advance = step => {
    const end = vt + step;
    for (;;) { let b = null; for (const e of timers) if (e[1].t <= end && (!b || e[1].t < b[1].t)) b = e; if (!b) break;
      const [i, tm] = b; vt = Math.max(vt, tm.t); if (tm.every) tm.t += tm.every; else timers.delete(i);
      try { typeof tm.fn === 'function' ? tm.fn(...tm.a) : 0; } catch (err) { console.error(err); } }
    vt = end; const f = rafs; rafs = []; f.forEach(cb => { try { cb(vt); } catch (err) { console.error(err); } });
    return vt;
  };
})();`;
await send('Runtime.enable'); await send('Page.enable'); await send('Animation.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: clock });
await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: +(process.env.SCALE || 1), mobile: false });
await send('Page.navigate', { url: pathToFileURL(html).href + query });
await sleep(2500);
await ev('document.fonts.ready.then(() => 1)');
await sleep(300);

let n = 0, sawRows = false, realStart = Date.now();
for (;;) {
  const vt = await ev(`__advance(${dt})`);
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
  writeFileSync(path.join(outDir, `f${String(n).padStart(5, '0')}.jpg`), Buffer.from(shot.result.data, 'base64'));
  n++;
  // CSS transitions run on real time; slow them to match the virtual clock
  if (n === 20) { const real = (Date.now() - realStart) / n; await send('Animation.setPlaybackRate', { playbackRate: Math.min(1, dt / real) }); }
  if (n % 15 === 0) {
    const rows = await ev('window.__bt ? __bt.heap.length : 0');
    if (rows > 0) sawRows = true;
    if (sawRows && rows === 0) break;            // the loop faded out and reset: one full story recorded
    if (n % 300 === 0) console.log('frame', n, 'virtual s', (vt / 1000).toFixed(1));
  }
  if (n >= maxS * fps) break;
}
console.log('frames', n, logs.length ? logs.join('\n') : 'no errors');
ws.close(); proc.kill();
