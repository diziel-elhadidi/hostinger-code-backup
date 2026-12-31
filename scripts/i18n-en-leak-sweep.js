#!/usr/bin/env node
/* i18n-en-leak-sweep.js — مسح شاشات الواجهة في وضع EN ولقط أي عربي فاضل (CDP مباشر، من غير puppeteer).
   الفكرة: الترجمة عندنا بتمرّ على الـDOM كله (L10N.ready pass + observer). أي نص عربي بيفضل ظاهر
   في وضع EN = مفتاح مش موجود في الكتالوج. السكربت بيمشي على راوتس، بياخد صورة، وبيطلّع JSON:
   - texts: كل عقدة نص ظاهرة فيها عربي (النص + المكان)
   - attrs: placeholder/title/aria-label فيها عربي
   - miss: window.__l10nMiss (المفاتيح اللي tr() دور عليها وملقهاش)
   الاستخدام:
     node scripts/i18n-en-leak-sweep.js --base http://127.0.0.1:3999 --cookie csid=... \
       --routes home,contracts,requests --out /tmp/i18n-sweep --wait 3000
*/
const fs = require('fs');
const { spawn } = require('child_process');

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('base', 'http://127.0.0.1:3999');
const COOKIE = arg('cookie', '');
const ROUTES = arg('routes', '').split(',').map((s) => s.trim()).filter(Boolean);
const OUT = arg('out', '/tmp/i18n-sweep');
const W = Number(arg('w', '1280'));
const H = Number(arg('h', '900'));
const WAIT = Number(arg('wait', '3000'));
const LANG = arg('lang', 'en');
if (!ROUTES.length) { console.error('لازم --routes'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

const CHROME = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
if (!CHROME) { console.error('مفيش كروم'); process.exit(2); }
const PORT = 9722 + Math.floor(Math.random() * 400);
const profile = fs.mkdtempSync('/tmp/cdp-prof-');
const child = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars',
  '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--window-size=' + W + ',' + H, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jget = async (p) => { const r = await fetch('http://127.0.0.1:' + PORT + p); return r.json(); };

const SCAN = `(() => {
  const AR = /[\\u0600-\\u06FF]/;
  const SKIP = new Set(['SCRIPT','STYLE','NOSCRIPT','TEXTAREA']);
  const vis = (el) => { try { const s = getComputedStyle(el); if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false; const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2; } catch (e) { return false; } };
  const where = (el) => el.tagName + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).slice(0,2).join('.') : '');
  const texts = []; const attrs = [];
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const t = (n.nodeValue || '').trim(); if (!t || !AR.test(t)) continue;
    const p = n.parentElement; if (!p || SKIP.has(p.tagName)) continue; if (!vis(p)) continue;
    texts.push({ t: t.slice(0, 240), at: where(p) });
  }
  document.querySelectorAll('[placeholder],[title],[aria-label],[alt]').forEach((el) => {
    if (!vis(el)) return;
    for (const a of ['placeholder','title','aria-label','alt']) { const v = el.getAttribute(a); if (v && AR.test(v)) attrs.push({ a, v: v.slice(0, 160), at: where(el) }); }
  });
  const seen = new Set(); const uniq = [];
  for (const x of texts) { const k = x.t; if (seen.has(k)) continue; seen.add(k); uniq.push(x); }
  return JSON.stringify({ url: location.href, dir: document.documentElement.dir, miss: (window.__l10nMiss || []).slice(0, 600), texts: uniq.slice(0, 400), attrs: attrs.slice(0, 120) });
})()`;

(async () => {
  let ver = null;
  for (let i = 0; i < 80; i++) { try { ver = await jget('/json/version'); break; } catch (e) { await sleep(250); } }
  if (!ver) { console.error('كروم مش فتح'); child.kill(); process.exit(3); }
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  const send = (method, params, sessionId) => new Promise((res, rej) => {
    const mid = ++id; pending.set(mid, { res, rej });
    ws.send(JSON.stringify({ id: mid, method, params: params || {}, sessionId }));
  });
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); }
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
  await S('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('dz-prefs', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('dz-prefs')||'{}'),{lang:${JSON.stringify(LANG)}})))}catch(e){}` });
  await S('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  if (COOKIE) {
    const [k, ...rest] = COOKIE.split('=');
    const u = new URL(BASE);
    await S('Network.setCookie', { name: k, value: rest.join('='), domain: u.hostname, path: '/' });
  }
  await S('Page.navigate', { url: BASE + '/#/' + ROUTES[0] });
  await sleep(WAIT + 2500); // أول تحميل: كتالوج + meta

  const summary = [];
  for (const route of ROUTES) {
    await S('Runtime.evaluate', { expression: `location.hash = '#/${route}'`, returnByValue: true });
    await sleep(WAIT);
    let scan = {};
    try {
      const r = await S('Runtime.evaluate', { expression: SCAN, returnByValue: true, awaitPromise: false });
      scan = JSON.parse((r.result && r.result.value) || '{}');
    } catch (e) { scan = { error: String(e.message || e) }; }
    let shot = null;
    try {
      const cap = await S('Page.captureScreenshot', { format: 'png' });
      shot = OUT + '/' + route.replace(/[^\w-]+/g, '_') + '.png';
      fs.writeFileSync(shot, Buffer.from(cap.data, 'base64'));
    } catch (e) { }
    const rec = { route, shot, url: scan.url, dir: scan.dir, miss: scan.miss || [], texts: scan.texts || [], attrs: scan.attrs || [], error: scan.error };
    fs.writeFileSync(OUT + '/' + route.replace(/[^\w-]+/g, '_') + '.json', JSON.stringify(rec, null, 1));
    summary.push({ route, texts: rec.texts.length, attrs: rec.attrs.length, miss: rec.miss.length, shot: !!shot, error: rec.error });
  }
  fs.writeFileSync(OUT + '/_summary.json', JSON.stringify(summary, null, 1));
  console.log(JSON.stringify(summary, null, 1));
  child.kill();
  process.exit(0);
})().catch((e) => { console.error('FAIL: ' + (e && e.message)); try { child.kill(); } catch (x) { } process.exit(1); });
