'use strict';
// ============================================================================
// SCREEN-EN-BOLS — شاشة «بوالص الشحن» بتترسم بالإنجليزي فعلًا.
//   الهارنس محدود: بيقتطع دالة الشاشة + الدوال اللي بتستخدمها من public/app.js
//   (مش تحميل الملف كله)، وبيرسمها في jsdom، وبيقرا النص اللي ظهر.
//   محرك الترجمة هو **الحقيقي** (test/_tri18n.js) مش نسخة مقلّدة.
//   التشغيل: node test/SCREEN-EN-BOLS.test.js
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
  const BOL = { bols: [{ bol_no: 'BOL-1', op_code: 'OP-1', status: 'صالحة', version: 2, dec_label: 'مقبول', decision: 'approved', verify_code: 'VX1', from_place: 'CAI', to_place: 'ALX', issued_at: '2026-12-30', cargo: 'Steel', tons: 22.5, plate: 'ABC-123' }] };
  const sb = { document, window, console, String, Number, Object, JSON, Math, Date, Array, Set, Map, Promise, isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent, RegExp, Error, Boolean, setTimeout, clearTimeout,
    L10N: LANG, h, tr, trf, dzVal: (x) => document.createTextNode(String(x == null ? '' : x)), curLabel: () => 'EGP', curOf: (c) => String(c || 'EGP'),
    toast: () => { }, dzSilent: () => false, $: () => null, api: async () => BOL,
    portalShell: (r, ...nodes) => { const d = document.createElement('div'); nodes.flat(Infinity).forEach((n) => { if (n && n.nodeType) d.append(n); else if (n != null && n !== false) d.append(document.createTextNode(tr(n))); }); captured.push(d); document.body.append(d); return d; } };
  const b = bundle(['portalBols'], Object.keys(sb), 2, 40);
  const declared = new Set(b.names);
  const free = [...new Set((b.code.match(/[A-Za-z_$][\w$]*/g) || []))].filter((id) => !declared.has(id) && !KW.has(id) && !(id in sb));
  const fn = new Function(...Object.keys(sb), ...free, b.code + '\nreturn portalBols;')(...Object.keys(sb).map((k) => sb[k]), ...free.map(() => ANY));

  LANG.v = 'en';
  await fn();
  const en = String((captured[captured.length - 1] || {}).textContent || '');
  const arChunks = [...new Set((en.match(/[\u0600-\u06FF][\u0600-\u06FF\s]*/g) || []).map((s) => s.trim()).filter(Boolean))];
  t('١) الشاشة اترسمت بالإنجليزي', en.length > 100, en.slice(0, 120));
  t('٢) مفيش أي نص عربي في الواجهة الإنجليزية', arChunks.length === 0, arChunks);
  t('٢ب) التاريخ إنجليزي مش عربي', /2026-12-30/.test(en), en.slice(0, 240));
  t('٣) العنوان Waybills', /Waybills/.test(en), en.slice(0, 160));
  t('٤) سطر الشرح إنجليزي', /electronic waybills/i.test(en), en.slice(0, 200));
  t('٥) حالة البوليصة إتترجمت (Valid)', /Valid/.test(en), en.slice(0, 240));
  t('٦) «نسخة 2» بقت Copy 2', /Copy 2/.test(en), en.slice(0, 240));
  t('٧) قرار العميل إتترجم', /Accepted/.test(en), en.slice(0, 240));
  t('٨) كود التحقق بلافته', /Verification code/.test(en), en.slice(0, 260));
  t('٩) زرار الفتح إنجليزي', /Open the waybill/.test(en), en.slice(0, 300));
  t('١٠) الوحدة «طن» بقت إنجليزي (مش عربي)', /22\.5\s*t\b/.test(en) && !/طن/.test(en), en.slice(0, 300));
  t('١١) رقم البوليصة والكود زي ما هما (بيانات مش نص)', /BOL-1/.test(en) && /VX1/.test(en), en.slice(0, 300));

  // النسخة العربية زي ما هي — نفس الشاشة
  LANG.v = 'ar'; LANG.lang = 'ar'; captured.length = 0;
  await fn();
  const ar = String((captured[captured.length - 1] || {}).textContent || '');
  t('١٢) النسخة العربية لسه عربي', /بوالص الشحن/.test(ar) && /طن/.test(ar), ar.slice(0, 160));

  console.log('\nSCREEN-EN-BOLS: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
