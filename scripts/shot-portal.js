#!/usr/bin/env node
/* shot-portal.js — يفتح شاشة في كروم هيدلس بكوكي جلسة وياخد سكرين شوت (CDP مباشر، من غير puppeteer).
   الاستخدام:
     node scripts/shot-portal.js --url http://127.0.0.1:3999/app/client/ --cookie csid=TOKEN --out /downloads/shot.png [--wait 8000] [--w 1280] [--h 900]
   بيطبع مسار الصورة وحجمها، وأي خطأ JS من الصفحة (عشان تعرف الشاشة فتحت ولا وقعت).
*/
const fs = require('fs');
const { spawn } = require('child_process');

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const URL_ = arg('url');
const COOKIE = arg('cookie', '');
const OUT = arg('out', '/tmp/shot.png');
const WAIT = Number(arg('wait', '8000'));
const W = Number(arg('w', '1280'));
const H = Number(arg('h', '900'));
const MOBILE = process.argv.includes('--mobile'); // إيمولاتور موبايل حقيقي (viewport 390x844)
const FULL = process.argv.includes('--full'); // صورة الصفحة كلها؛ الافتراضي قد الـviewport بس
if (!URL_) { console.error('لازم --url'); process.exit(2); }

const CHROME = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
if (!CHROME) { console.error('مفيش كروم'); process.exit(2); }
const PORT = 9222 + Math.floor(Math.random() * 500);
const profile = fs.mkdtempSync('/tmp/cdp-prof-');

const child = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile,
  '--window-size=' + W + ',' + H, 'about:blank'], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jget = async (path) => { const r = await fetch('http://127.0.0.1:' + PORT + path); return r.json(); };

(async () => {
  let ver = null;
  for (let i = 0; i < 60; i++) { try { ver = await jget('/json/version'); break; } catch (e) { await sleep(250); } }
  if (!ver) { console.error('كروم مش فتح'); child.kill(); process.exit(3); }

  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  let id = 0; const pending = new Map(); const events = [];
  const send = (method, params, sessionId) => new Promise((res, rej) => {
    const mid = ++id; pending.set(mid, { res, rej });
    ws.send(JSON.stringify({ id: mid, method, params: params || {}, sessionId }));
  });
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
    else if (m.method) events.push(m);
  });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
  // --preload: سكربت بيتنفّذ قبل أي سكربت صفحة (بنستخدمه لتتبّع مين بيغيّر الهاش)
  const PRE = arg('preload', '');
  if (PRE) await S('Page.addScriptToEvaluateOnNewDocument', { source: PRE });
  await S('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: MOBILE });

  const u = new URL(URL_);
  if (COOKIE && COOKIE.includes('=')) {
    const k = COOKIE.slice(0, COOKIE.indexOf('=')); const v = COOKIE.slice(COOKIE.indexOf('=') + 1);
    await S('Network.setCookie', { name: k, value: v, url: u.origin, path: '/', httpOnly: false });
  }
  const nav = await S('Page.navigate', { url: URL_ });
  if (nav && nav.errorText) console.log('NAV-ERR: ' + nav.errorText);
  await sleep(WAIT);

  const title = await S('Runtime.evaluate', { expression: 'document.title', returnByValue: true });
  const bodyLen = await S('Runtime.evaluate', { expression: 'document.body ? document.body.innerText.length : -1', returnByValue: true });
  const text = await S('Runtime.evaluate', { expression: 'document.body ? document.body.innerText : ""', returnByValue: true });
  const PRELOG = await S('Runtime.evaluate', { expression: 'JSON.stringify(window.__hashLog||[])', returnByValue: true });
  console.log('PRELOG: ' + String((PRELOG.result && PRELOG.result.value) || '').slice(0, 700));
  const EV = arg('eval', '');
  if (EV) { const r = await S('Runtime.evaluate', { expression: EV, returnByValue: true, awaitPromise: true });
    console.log('EVAL: ' + JSON.stringify(r.result && r.result.value).slice(0, 800)); }
  const shot = await S('Page.captureScreenshot', { format: 'png', captureBeyondViewport: FULL });
  fs.writeFileSync(OUT, Buffer.from(shot.data, 'base64'));
  const errs = events.filter((e) => e.method === 'Runtime.exceptionThrown').map((e) => (e.params.exceptionDetails.exception || {}).description || e.params.exceptionDetails.text);
  const ck = await S('Runtime.evaluate', { expression: 'document.cookie', returnByValue: true });
  console.log('COOKIE-IN-PAGE: ' + String((ck.result && ck.result.value) || '').slice(0, 80));
  console.log('TITLE: ' + (title.result && title.result.value));
  console.log('TEXT-LEN: ' + (bodyLen.result && bodyLen.result.value));
  const full = String((text.result && text.result.value) || '');
  fs.writeFileSync(OUT.replace(/\.png$/, '') + '.txt', full);
  console.log('TEXT-TAIL: ' + full.replace(/\n+/g, ' | ').slice(-900));
  if (errs.length) console.log('JS-ERRS: ' + errs.slice(0, 3).join(' ;; ').slice(0, 400));
  console.log('SHOT: ' + OUT + ' (' + fs.statSync(OUT).size + ' بايت)');
  ws.close(); child.kill(); process.exit(0);
})().catch((e) => { console.error('ERR: ' + e.message); try { child.kill(); } catch (x) {} process.exit(1); });
