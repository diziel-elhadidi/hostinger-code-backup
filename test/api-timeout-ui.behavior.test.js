'use strict';
// test/api-timeout-ui.behavior.test.js — API-NO-TIMEOUT (مهلة الـapi في public/app.js) — تيست سلوك.
// بياخد الدوال الحقيقية من public/app.js ويشغّلها في sandbox بـfetch مزيّف، وبيقيس اللي بيحصل فعلًا:
// مهلة افتراضية، سقف طويل للمسارات المعروفة، إعادة محاولة للـGET بس، وعدم إعادة المحاولة للكتابة،
// وإلغاء المستخدم. مش بيقيس وجود نص في الملف.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const APP = path.join(__dirname, '..', 'public', 'app.js');
const SRC = fs.readFileSync(APP, 'utf8');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

// استخراج دالة كاملة من الملف بعدّ الأقواس مع تجاهل النصوص والتعليقات.
function extract(startMarker) {
  const i = SRC.indexOf(startMarker);
  if (i < 0) return null;
  const rel = startMarker.lastIndexOf('{');
  let j = rel >= 0 ? i + rel : SRC.indexOf('{', i), depth = 0, k = j;
  for (; k < SRC.length; k++) {
    const c = SRC[k], n = SRC[k + 1];
    if (c === '/' && n === '/') { k = SRC.indexOf('\n', k); if (k < 0) break; continue; }
    if (c === '/' && n === '*') { k = SRC.indexOf('*/', k) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') { const q = c; k++; while (k < SRC.length) { if (SRC[k] === '\\') { k += 2; continue; } if (SRC[k] === q) break; k++; } continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return SRC.slice(i, k + 1); }
  }
  return null;
}

const consts = (SRC.match(/const API_TIMEOUT_MS = \d+;/) || [''])[0] + '\n'
  + (SRC.match(/const API_LONG_TIMEOUT_MS = \d+;/) || [''])[0] + '\n'
  + (SRC.match(/const API_LONG_PATH = \/.*\/i;/) || [''])[0];
const fTo = extract('function apiTimeoutFor(path, o)');
const fCore = extract('async function apiRawCore(path, o = {}) {');
ok(!!consts && !!fTo && !!fCore, 'الدوال والثوابت اتفكّت من app.js', { consts: !!consts, fTo: !!fTo, fCore: !!fCore });

// ---------- sandbox ----------
function mkCtx(fetchImpl) {
  const calls = [];
  const ctx = {
    console, setTimeout, clearTimeout, AbortController, encodeURIComponent, unescape,
    fetch: (url, opts) => { calls.push({ url, opts }); return fetchImpl(url, opts, calls.length); },
    window: {}, location: { hash: '' }, navigator: { userAgent: 'test' }, document: { getElementById: () => null, body: { contains: () => true } },
    localStorage: { getItem: () => null, setItem: () => {} }, sessionStorage: { getItem: () => null, setItem: () => {} },
    APP: 'test', S: {}, PLACE_AR: new Map(), placeAr: (x) => x, WROTE_AT: 0,
    dzSampleBadgeLive: () => {}, dzTestHidden: () => {}, dzLogFault: () => {}, dzFourEyesBanner: () => {},
    closeModal: () => {}, showEntry: () => {}, must2faBanner: () => {}, legalGate: () => {}, toast: () => {}, fail: () => {},
  };
  vm.createContext(ctx);
  vm.runInContext(consts + '\n' + fTo + '\n' + fCore + '\nthis.__to = apiTimeoutFor; this.__core = apiRawCore;', ctx);
  return { ctx, calls };
}

// fetch مزيّف بيحترم الإشارة: بيرفض بـAbortError لما تتلغى (زي fetch الحقيقي)
const hanging = (url, opts) => new Promise((_, rej) => {
  const s = opts && opts.signal;
  if (!s) return;
  if (s.aborted) return rej(Object.assign(new Error('aborted'), { name: 'AbortError' }));
  s.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })));
});

(async () => {
  // ---------- ١) المهلة المحسوبة بالمسار ----------
  {
    const { ctx } = mkCtx(hanging);
    ok(ctx.__to('meta', {}) === 15000, 'النداء العادي بياخد ١٥ ثانية', ctx.__to('meta', {}));
    ok(ctx.__to('reports/monthly', {}) === 60000, 'التقارير بتاخد ٦٠ ثانية', ctx.__to('reports/monthly', {}));
    ok(ctx.__to('export/csv', {}) === 60000, 'التصدير بياخد ٦٠ ثانية', ctx.__to('export/csv', {}));
    ok(ctx.__to('meta', { timeout: 3000 }) === 3000, 'o.timeout بيعدّي أي سقف صريحًا', ctx.__to('meta', { timeout: 3000 }));
  }

  // ---------- ٢) GET واقف: بيتكرر مرة واحدة وبعدها رسالة واضحة ----------
  {
    const { ctx, calls } = mkCtx(hanging);
    let err = null;
    try { await ctx.__core('meta', { timeout: 40 }); } catch (e) { err = e; }
    ok(!!err && /السيرفر بطيء/.test(err.message), 'الـGET الواقف بيرجّع رسالة «السيرفر بطيء — جرّب تاني.»', err && err.message);
    ok(calls.length === 2, 'الـGET اتعادت محاولته مرة واحدة بس (٢ نداء)', calls.length);
    ok(calls.every((c) => (c.opts.method || 'GET') === 'GET'), 'المحاولتين GET', calls.map((c) => c.opts.method));
    ok(calls[0].opts.signal && calls[0].opts.signal.aborted === true, 'الإشارة الأولى اتلغت بالمهلة (AbortController شغّال)');
  }

  // ---------- ٣) كتابة واقفة: مابتتكررش أبدًا ----------
  {
    const { ctx, calls } = mkCtx(hanging);
    let err = null;
    try { await ctx.__core('operations', { method: 'POST', body: { a: 1 }, timeout: 40 }); } catch (e) { err = e; }
    ok(!!err && /السيرفر بطيء/.test(err.message), 'الكتابة الواقفة بترجّع نفس الرسالة', err && err.message);
    ok(calls.length === 1, 'الكتابة ماتعادتش (نداء واحد)', calls.length);
  }

  // ---------- ٤) إلغاء المستخدم: رسالة مختلفة ومفيش إعادة ----------
  {
    const { ctx, calls } = mkCtx((url, opts) => { const s = opts && opts.signal; return new Promise((_, rej) => { if (s && s.aborted) return rej(Object.assign(new Error('x'), { name: 'AbortError' })); if (s) s.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' }))); }); });
    const ac = new AbortController(); setTimeout(() => ac.abort(), 20);
    let err = null;
    try { await ctx.__core('operations', { method: 'POST', body: {}, timeout: 5000, signal: ac.signal }); } catch (e) { err = e; }
    ok(!!err && /تم إلغاء الرفع/.test(err.message), 'إلغاء المستخدم بيرجّع «تم إلغاء الرفع.» مش «السيرفر بطيء»', err && err.message);
    ok(calls.length === 1, 'إلغاء المستخدم مابيعملش إعادة محاولة', calls.length);
  }

  // ---------- ٥) نجاح عادي: مفيش إلغاء ولا إعادة ----------
  {
    const { ctx, calls } = mkCtx(() => Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ a: 1 }) }));
    let err = null;
    try { await ctx.__core('meta', { timeout: 5000 }); } catch (e) { err = e; }
    ok(!err, 'الطلب الناجح مابيرميش', err && err.message);
    ok(calls.length === 1, 'الطلب الناجح نداء واحد', calls.length);
    ok(calls[0].opts.signal && calls[0].opts.signal.aborted === false, 'الإشارة موجودة ولسه مااتلغتش بعد النجاح');
    ok(calls[0].opts.credentials === 'same-origin', 'الطلب بيروح بنفس الجلسة (same-origin)');
  }

  console.log('\nAPI-TIMEOUT-UI behavior — ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ crash :: ' + (e && e.stack || e)); console.log('\nAPI-TIMEOUT-UI behavior — ' + pass + ' ✓ / ' + (fail + 1) + ' ✗'); process.exit(1); });
