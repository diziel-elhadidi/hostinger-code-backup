'use strict';
// ============================================================================
// SCREEN-EN-QUOTES — شاشة «عروض أسعاري» (`portalQuotes`) بتترسم بالإنجليزي فعلًا.
//   الهارنس محدود: بيقتطع دالة الشاشة + الدوال اللي بتستخدمها من public/app.js
//   (مش تحميل الملف كله)، وبيرسمها في jsdom، وبيقرا النص اللي ظهر.
//   محرك الترجمة هو **الحقيقي** (test/_tri18n.js) مش نسخة مقلّدة.
//   التشغيل: node test/SCREEN-EN-QUOTES.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), path = require('path');
const { JSDOM } = need('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const AR = /[\u0600-\u06FF]/;
const KW = new Set('if for while return const let var function async await new typeof of in else try catch finally this true false null undefined Math Object JSON String Number Date Array Set Map Promise document window console parseInt parseFloat isNaN encodeURIComponent decodeURIComponent switch case default break continue do delete void instanceof throw class extends super static get set'.split(' '));
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 90000);

function declOf(name) {
  let m = new RegExp('^(?:async )?function ' + name + '\\s*\\(', 'm').exec(SRC);
  if (m) { let p = SRC.indexOf('(', m.index), pd = 0, j = p;
    for (; j < SRC.length; j++) { const c = SRC[j]; if (c === '(') pd++; else if (c === ')') { pd--; if (!pd) { j++; break; } } }
    let d = 0; for (; j < SRC.length; j++) { if (SRC[j] === '{') break; }
    for (; j < SRC.length; j++) { const c = SRC[j]; if (c === '{') d++; else if (c === '}') { d--; if (!d) return SRC.slice(m.index, j + 1); } }
    return ''; }
  m = new RegExp('^(?:const|let|var) ' + name + '\\s*=', 'm').exec(SRC);
  if (!m) return '';
  let d = 0; for (let j = m.index; j < SRC.length; j++) { const c = SRC[j]; if ('({['.includes(c)) d++; else if (')}]'.includes(c)) d--; else if (c === ';' && d === 0) return SRC.slice(m.index, j + 1); }
  return '';
}
function bundle(roots, skip, maxDepth, cap) {
  const out = [], seen = new Set(skip); let q = roots.map((n) => [n, 0]);
  while (q.length && out.length < cap) { const [name, dep] = q.shift(); if (seen.has(name)) continue; seen.add(name);
    const code = declOf(name); if (!code) continue;
    try { new Function(code); } catch (e) { continue; }               // تعريف مش سليم؟ يفضل للـANY
    out.push('/* ' + name + ' */\n' + code);
    if (dep < maxDepth) for (const id of new Set(code.match(/[A-Za-z_$][\w$]*/g) || [])) if (!KW.has(id) && !seen.has(id) && declOf(id)) q.push([id, dep + 1]); }
  return { code: out.join('\n'), names: [...seen] };
}

(async () => {
  const makeTr = require('./_tri18n');
  const { tr: realTr } = await makeTr();
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: 'https://test.diziel.app/' });
  const document = dom.window.document, window = dom.window;
  const LANG = { v: 'en', lang: 'en' };
  const tr = (s) => (LANG.v === 'en' ? realTr(String(s == null ? '' : s)) : String(s == null ? '' : s));
  const trf = (s, o) => tr(s).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] != null ? String(o[k]) : m));
  function h(tag, attrs, ...kids) { const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v === false || v == null) continue;
      if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v; else if (k === 'value') el.value = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
    for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; el.append(kid && kid.nodeType ? kid : document.createTextNode(tr(kid))); }
    return el; }
  const ANY = new Proxy(function () { }, { get: (o, k) => { if (k === Symbol.toPrimitive) return () => ''; if (k === 'then') return undefined; if (k === 'length') return 0; if (['map', 'filter', 'slice', 'find', 'some'].includes(k)) return () => []; return ANY; }, apply: () => ANY });
  const captured = [];
  const SHIP = { code: 'OP-9', from_place: 'CAI', to_place: 'ALX', from_name: 'Cairo', to_name: 'Alexandria', plate: 'ABC-123', driver_name: 'Samy', cargo: 'Steel', status: 'في الطريق', stage: 2, cancelled: false, start_date: '2026-12-30', price: 15000, currency: 'EGP', settle_status: 'معتمد للصرف', live: { state: 'live', age_min: 4, speed: 60, lat: 30, lng: 31 }, tons: 20, unit: 'طن', trucks_needed: 1, can_confirm: false, pod: null, client_ok: 'موافق', timeline: [], events: [], stages: [], docs: [], offers: [], photos: [], stops: [] };
  const sb = { document, window, console, String, Number, Object, JSON, Math, Date, Array, Set, Map, Promise, isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent, RegExp, Error, Boolean, setTimeout, clearTimeout,
    L10N: LANG, h, tr, trf, dzVal: (x) => document.createTextNode(String(x == null ? '' : x)), curLabel: () => 'EGP', curOf: (c) => String(c || 'EGP'),
    toast: () => { }, dzSilent: () => false, $: () => null, api: async () => SHIP,
    PORTAL: { home: { perms: { request: true, accounts: true, price: true, map: true }, settings: {}, account: {}, shipments: [SHIP], requests: [SHIP], quotes: [Object.assign({}, SHIP, { confirmed: false, take: 1, target: 15000, cancel_until: '2027-01-02T10:00:00', can_confirm: true, client_counter: null })], drafts: [], drafts_count: 0, lists: {}, summary: {} }, q: '', filter: 'all' },
    S: { meta: { user: { role: 'client' } } },
    portalShell: (r, ...nodes) => { const d = document.createElement('div'); nodes.flat(Infinity).forEach((n) => { if (n && n.nodeType) d.append(n); else if (n != null && n !== false) d.append(document.createTextNode(tr(n))); }); captured.push(d); document.body.append(d); return d; } };
  const b = bundle(['portalQuotes', 'tripTitle', 'fmtDate', 'fmtNum', 'pMoney', 'tripsWord', 'p2', 'DZ_MONTHS', 'dzDigits', 'Q_BG'], Object.keys(sb), 0, 40);
  const declared = new Set(b.names);
  const free = [...new Set((b.code.match(/[A-Za-z_$][\w$]*/g) || []))].filter((id) => !declared.has(id) && !KW.has(id) && !(id in sb));
  const fn = new Function(...Object.keys(sb), ...free, b.code + '\nreturn portalQuotes;')(...Object.keys(sb).map((k) => sb[k]), ...free.map(() => ANY));

  LANG.v = 'en';
  await fn();
  const en = String((captured[captured.length - 1] || {}).textContent || '');
  const arChunks = [...new Set((en.match(/[\u0600-\u06FF][\u0600-\u06FF\s]*/g) || []).map((s) => s.trim()).filter(Boolean))];
  t('١) الشاشة اترسمت بالإنجليزي', en.length > 60, en.slice(0, 140));
  t('٢) مفيش نص واجهة عربي في النسخة الإنجليزية', arChunks.length === 0, arChunks);
  const plain = en.replace(/[\u00a0\u200e\u200f\u2066-\u2069]/g, ' ');   // مسافات وعَلامات اتجاه مش نص
  t('٣) العنوان Quote requests', /Quote requests/.test(en), en.slice(0, 200));
  t('٣ب) سطر الشرح إنجليزي', /requests your price on new trips/.test(en), en.slice(0, 300));
  t('٣ج) الحالة الفاضية إنجليزي', /No requests are waiting for your reply/.test(en), en.slice(0, 400));
  t('٣د) «عروض أقدم» إنجليزي', /Earlier requests/.test(en), en.slice(0, 420));
  t('٣ه) سطر العرض فيه السعر والوحدة إنجليزي', /Your price: 15,000 EGP/.test(plain) && /20 t/.test(plain), plain.slice(0, 500));
  t('٤) الأرقام لاتينية', !/[٠-٩]/.test(en), en.slice(0, 220));
  // النسخة العربية زي ما هي — نفس الشاشة
  LANG.v = 'ar'; LANG.lang = 'ar'; captured.length = 0;
  await fn();
  const ar = String((captured[captured.length - 1] || {}).textContent || '');
  t('٥) النسخة العربية لسه عربي', /[\u0600-\u06FF]/.test(ar), ar.slice(0, 200));

  console.log('\nSCREEN-EN-QUOTES: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
