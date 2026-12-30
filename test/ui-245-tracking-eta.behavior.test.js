'use strict';
// test/ui-245-tracking-eta.behavior.test.js — UI-245 (شاشة التتبع: وقت الوصول المتوقع + رابط تتبع للعميل)
// تيست سلوك: بياخد دالة العرض الحقيقية `select` من public/app.js ويشغّلها في sandbox بـapi مزيّف
// وبيرد بيانات رحلة، وبعدين يقرا الشجرة اللي اتبنت فعلًا (النصوص والأزرار اللي المستخدم بيشوفها).
// مش بيقيس وجود نص في الملف.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

function extractFn(marker) {
  const i = SRC.indexOf(marker);
  if (i < 0) return null;
  const rel = marker.lastIndexOf('{');
  let depth = 0;
  for (let k = (rel >= 0 ? i + rel : SRC.indexOf('{', i)); k < SRC.length; k++) {
    const c = SRC[k], n = SRC[k + 1];
    if (c === '/' && n === '/') { k = SRC.indexOf('\n', k); if (k < 0) break; continue; }
    if (c === '/' && n === '*') { k = SRC.indexOf('*/', k) + 1; continue; }
    if (c === '"' || c === "'" || c === '`') { const q = c; k++; while (k < SRC.length) { if (SRC[k] === '\\') { k += 2; continue; } if (SRC[k] === q) break; k++; } continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return SRC.slice(i, k + 1); }
  }
  return null;
}

const SEL = extractFn('async function select(code, fly) {');
ok(!!SEL, 'دالة العرض select اتفكّت من public/app.js');

// ---------- أشجار وهمية بسيطة ----------
function mkH() {
  const mk = (tag, attrs, kids) => ({ tag, attrs: attrs || {}, children: kids });
  const h = (tag, attrs, ...kids) => {
    const flat = [];
    const push = (x) => { if (x == null || x === false || x === true) return; if (Array.isArray(x)) return x.forEach(push); flat.push(x); };
    kids.forEach(push);
    return mk(tag, attrs, flat);
  };
  return h;
}
const textOf = (n) => { if (n == null) return ''; if (typeof n === 'string' || typeof n === 'number') return String(n); if (typeof n !== 'object') return ''; return (n.children || []).map(textOf).join(' '); };
const findAll = (n, pred, out = []) => { if (!n || typeof n !== 'object') return out; if (pred(n)) out.push(n); (n.children || []).forEach((c) => findAll(c, pred, out)); return out; };

function harness(trip) {
  const h = mkH();
  const calls = { share: [], driver: [] };
  const infoEl = { tag: 'div', attrs: {}, children: [], replaceChildren: (...k) => { infoEl.children = k; } };
  const ctx = {
    console, Date, Math, JSON, Number, String, Array, Object,
    h, encodeURIComponent, setInterval: () => 0, clearInterval: () => {},
    api: async () => trip,
    infoEl,
    cur: null, line: null, lastPin: null, first: false, markers: new Map(),
    map: { setView: () => {}, getZoom: () => 10, fitBounds: () => {} },
    L: { polyline: () => ({ addTo: () => ({ remove: () => {}, getBounds: () => ({ pad: () => ({}) }) }) }), marker: () => ({ addTo: () => ({ remove: () => {}, on() { return this; } }) }) },
    pinIcon: () => ({}), tripTitle: (t) => t.code + ' — ' + (t.from_place || '') + ' ← ' + (t.to_place || ''),
    liveBadge: () => 'مباشر', dzLoc: () => 'en-GB', fmtAt: (iso) => new Date(iso).toISOString().slice(11, 16),
    gmaps: () => 'https://maps.example/x', driverLink: (t) => { calls.driver.push(t.code); return Promise.resolve(); },
    shareLinkDialog: (t) => { calls.share.push(t.code); }, refresh: () => {}, drawList: () => {}, drawMarkers: () => {},
    toast: () => {}, S: {},
  };
  vm.createContext(ctx);
  vm.runInContext(SEL + '\nthis.__select = select;', ctx);
  return { ctx, infoEl, calls, h };
}

const iso = (m) => new Date(Date.now() + m * 60000).toISOString();
const baseTrip = (over) => Object.assign({
  code: 'TRK-1', path: [[30.1, 31.2], [30.2, 31.3]], status: 'جارية',
  live: { lat: 30.2, lng: 31.3, at: new Date().toISOString(), speed: 40, acc: 5, state: 'live' },
  can_manage: true, active: true, has_link: true, client_name: 'عميل تجريبي', plate: 'أ ب ج ١٢٣', driver_name: 'سواق',
  eta_minutes: 30, eta_at: iso(30), due_at: iso(50),
}, over || {});

(async () => {
  // ---------- ١) متأخر: ETA بعد الميعاد ----------
  {
    const t = baseTrip({ eta_minutes: 90, eta_at: iso(90), due_at: iso(30) });
    const H = harness(t);
    await H.ctx.__select('TRK-1', false);
    const txt = textOf({ children: H.infoEl.children });
    ok(/الوصول المتوقع: /.test(txt), 'الشاشة بتعرض «الوصول المتوقع» من بيانات الرد', txt.slice(0, 160));
    ok(/الميعاد: /.test(txt), 'وبتعرض الميعاد');
    ok(/متأخر 60 دقيقة عن الميعاد/.test(txt), 'وبتحسب التأخير صح (٦٠ دقيقة)', txt.match(/متأخر[^•]*/));
    ok(/السرعة 40/.test(txt), 'السرعة لسه بتظهر');
  }

  // ---------- ٢) في الميعاد ----------
  {
    const t = baseTrip({ eta_at: iso(10), due_at: iso(40), eta_minutes: 10 });
    const H = harness(t);
    await H.ctx.__select('TRK-1', false);
    const txt = textOf({ children: H.infoEl.children });
    ok(/في الميعاد/.test(txt), 'لما الـETA قبل الميعاد بتقول «في الميعاد»', txt.match(/في الميعاد/));
  }

  // ---------- ٣) مفيش أرقام في الرد: مفيش سطر ETA مخترع ----------
  {
    const t = baseTrip({ eta_minutes: undefined, eta_at: undefined, due_at: undefined });
    const H = harness(t);
    await H.ctx.__select('TRK-1', false);
    const txt = textOf({ children: H.infoEl.children });
    ok(!/الوصول المتوقع/.test(txt) && !/في الميعاد|متأخر \d+ دقيقة/.test(txt), 'مفيش أرقام في الرد ⇒ مفيش سطر ETA (مش مخترع)', txt.slice(0, 160));
  }

  // ---------- ٤) زرار «رابط تتبع للعميل» بينده حوار رابط المشاركة ----------
  {
    const t = baseTrip();
    const H = harness(t);
    await H.ctx.__select('TRK-1', false);
    const btns = findAll({ children: H.infoEl.children }, (n) => n.tag === 'button');
    const shareBtn = btns.find((b) => textOf(b).includes('رابط تتبع للعميل'));
    ok(!!shareBtn, 'فيه زرار «رابط تتبع للعميل» على الشاشة', btns.map((b) => textOf(b)));
    if (shareBtn) { shareBtn.attrs.onclick(); ok(H.calls.share.length === 1 && H.calls.share[0] === 'TRK-1', 'الضغط بينده shareLinkDialog بالرحلة الصح', H.calls.share); }
    const driverBtn = btns.find((b) => textOf(b).includes('رابط السائق'));
    ok(!!driverBtn, 'زرار «رابط السائق» لسه موجود (مفيش حاجة اتشالت)', btns.map((b) => textOf(b)));
    const mapLink = findAll({ children: H.infoEl.children }, (n) => n.tag === 'a' && /خرائط جوجل/.test(textOf(n)));
    ok(mapLink.length === 1, 'رابط «فتح في خرائط جوجل» لسه موجود');
  }

  // ---------- ٥) فشل النداء: رسالة خطأ مكان التفاصيل ----------
  {
    const H = harness(null);
    H.ctx.api = async () => { throw new Error('الشبكة وقعت'); };
    vm.runInContext('api = (p) => Promise.reject(new Error("الشبكة وقعت"));', H.ctx);
    await H.ctx.__select('TRK-1', false);
    const txt = textOf({ children: H.infoEl.children });
    ok(/الشبكة وقعت/.test(txt), 'فشل النداء بيظهر رسالة الخطأ مكان التفاصيل', txt.slice(0, 120));
  }

  console.log('\nUI-245 behavior — ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ crash :: ' + (e && e.stack || e)); console.log('\nUI-245 behavior — ' + pass + ' ✓ / ' + (fail + 1) + ' ✗'); process.exit(1); });
