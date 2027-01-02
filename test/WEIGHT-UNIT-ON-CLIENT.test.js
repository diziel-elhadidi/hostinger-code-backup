'use strict';
// ============================================================================
// WEIGHT-UNIT-ON-CLIENT — شاشة تفاصيل النقلة عند العميل (`portalShipment`):
//   WEIGHT-SHOWN-AS-TONS-ON-CLIENT (٣ خانات بتعرض الكيلو بتسمية الطن)
//   + PRICE-BASIS-MAX-AGREED-ACTUAL (قرار محمد: أساس الحساب = الأعلى من المتفق والفعلي).
//   نفس هارنس SCREEN-EN-SHIPMENT: بنقتطع دالة الشاشة الحقيقية من public/app.js
//   وبنرسمها في jsdom ونقرا النص اللي ظهر — مش فحص نص في الكود.
//   التشغيل: node test/WEIGHT-UNIT-ON-CLIENT.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), path = require('path');
const { JSDOM } = need('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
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
    try { new Function(code); } catch (e) { continue; }
    out.push('/* ' + name + ' */\n' + code);
    if (dep < maxDepth) for (const id of new Set(code.match(/[A-Za-z_$][\w$]*/g) || [])) if (!KW.has(id) && !seen.has(id) && declOf(id)) q.push([id, dep + 1]); }
  return { code: out.join('\n'), names: [...seen] };
}

(async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: 'https://test.diziel.app/' });
  const document = dom.window.document, window = dom.window;
  const makeTr = require('./_tri18n');
  const { tr: realTr, trf: realTrf } = await makeTr();
  const LANG = { v: 'ar', lang: 'ar' };
  const tr = (s) => (LANG.v === 'en' ? realTr(String(s == null ? '' : s)) : String(s == null ? '' : s));
  const trf = (s, o) => (LANG.v === 'en' ? realTrf(String(s == null ? '' : s), o) : String(s == null ? '' : s).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] != null ? String(o[k]) : m)));
  function h(tag, attrs, ...kids) { const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v === false || v == null) continue;
      if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v; else if (k === 'value') el.value = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
    for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; el.append(kid && kid.nodeType ? kid : document.createTextNode(tr(kid))); }
    return el; }
  const ANY = new Proxy(function () { }, { get: (o, k) => { if (k === Symbol.toPrimitive) return () => ''; if (k === 'then') return undefined; if (k === 'length') return 0; return ANY; }, apply: () => ANY });
  const captured = [];
  // الفيكستشر: نفس أرقام الرحلة الحقيقية — كيلو مخزّن، والمتفق ٥ طن
  const SHIP = { code: 'OP-W-1', from_place: 'CAI', to_place: 'ALX', from_name: 'القاهرة', to_name: 'الإسكندرية', plate: 'ABC-123', driver_name: 'سامي', cargo: 'أسمنت',
    status: 'تم التسليم', started_at: '2026-12-30T10:00:00Z', tons: 5, load_weight: 15000, unload_weight: 14980, weight_diff: 20,
    timeline: [], pod: 'مرفوع', settle_status: 'معتمد للصرف', currency: 'EGP', client_ok: 'موافق', stage: 3, calc: { terms: 'بالوزن' } };
  const sb = { document, window, console, String, Number, Object, JSON, Math, Date, Array, Set, Map, Promise, isNaN, parseInt, parseFloat, encodeURIComponent, decodeURIComponent,
    L10N: LANG, h, tr, trf, dzVal: (x) => document.createTextNode(String(x == null ? '' : x)), curLabel: () => 'EGP', curOf: (c) => String(c || 'EGP'),
    toast: () => { }, dzSilent: () => false, $: () => null, api: async () => SHIP, RegExp, Error, Boolean, setTimeout, clearTimeout, stepper: () => null,
    portalShell: (r, ...nodes) => { const d = document.createElement('div'); nodes.flat(Infinity).forEach((n) => { if (n && n.nodeType) d.append(n); else if (n != null) d.append(document.createTextNode(String(n))); }); captured.push(d); return d; },
    portalTripActions: () => null, ratingBox: () => null, detParty: () => null, mapBox: null, podBoxFor: () => null, closeBox: () => null, closeFacts: () => null,
    row: (l, v) => (v == null || v === '' ? null : h('div', {}, h('span', {}, l), h('span', {}, v))) };

  // البوابات: لو الشاشة أو العرض الجديد مش موجود، الرسالة تقول كده صريح — مش كراش ولا نجاح كدّاب.
  const missing = ['portalShipment', 'wDisp', 'wBasisLine'].filter((n) => !declOf(n));
  if (missing.length) {
    console.log('✗ الشاشة/العرض مش موجود في public/app.js: ' + missing.join(' · '));
    console.log('  يعني الوزن لسه بيتعرض بالطن على العميل — الفحص فشل زي المتوقع على الكود القديم.');
    process.exit(1);
  }
  const b = bundle(['portalShipment', 'tripTitle', 'fmtDate', 'fmtNum', 'pMoney', 'P_STAGES', 'accLabel', 'accOf', 'PSTATUS', 'ACC_BG', 'tripsWord', 'p2', 'DZ_MONTHS', 'dzDigits', 'wKg', 'wDisp', 'wBasisLine'], Object.keys(sb), 0, 60);
  const declared = new Set(b.names);
  const free = [...new Set((b.code.match(/[A-Za-z_$][\w$]*/g) || []))].filter((id) => !declared.has(id) && !KW.has(id) && !(id in sb));
  const fn = new Function(...Object.keys(sb), ...free, b.code + '\nreturn portalShipment;')(...Object.keys(sb).map((k) => sb[k]), ...free.map(() => ANY));

  await fn('OP-W-1');
  const txt = String((captured[captured.length - 1] || {}).textContent || '');

  t('١) الشاشة اترسمت وفيها بيانات الرحلة', txt.length > 100 && /بيانات الرحلة/.test(txt), txt.slice(0, 120));
  t('٢) وزن التحميل معروض كيلو + طن في قوسين (مش «15,000 طن»)', /15,000\s*كجم/.test(txt) && /\(15\s*طن\)/.test(txt), txt.slice(0, 400));
  t('٣) وزن التفريغ كمان (14,980 كجم = 14.98 طن)', /14,980\s*كجم/.test(txt) && /14\.98\s*طن/.test(txt), txt.slice(0, 400));
  t('٤) العجز بالوحدة الصح (٢٠ كجم)', /20\s*كجم/.test(txt), txt.slice(0, 400));
  t('٥) مفيش أي «15,000 طن» ولا «14,980 طن» في الشاشة', !/15,000\s*طن(?!\s*\()/.test(txt) && !/14,980\s*طن(?!\s*\()/.test(txt), txt.slice(0, 400));
  t('٦) وفيها سطر «أساس حساب الوزن»', /أساس حساب الوزن/.test(txt), txt.slice(0, 500));
  t('٧) والسطر بيقول إن الأساس هو الفعلي لأنه أعلى من المتفق', /الفعلي\s*14\.98\s*طن/.test(txt) && /المتفق\s*5\s*طن/.test(txt), txt.slice(0, 500));

  // الضابط السالب: حمولة أقل من المتفق ⇒ الأساس يبقى المتفق
  SHIP.load_weight = 3000; SHIP.unload_weight = 2950; SHIP.weight_diff = 50; SHIP.tons = 5;
  captured.length = 0;
  await fn('OP-W-1');
  const txt2 = String((captured[captured.length - 1] || {}).textContent || '');
  t('٨) لو الفعلي أقل من المتفق: الأساس = المتفق', /المتفق\s*5\s*طن/.test(txt2) && /أعلى من الفعلي/.test(txt2), txt2.slice(0, 500));

  // النسخة الإنجليزية: نفس الشاشة — الوحدات لازم تترجم ومفيش عربي في الصفوف
  SHIP.load_weight = 15000; SHIP.unload_weight = 14980; SHIP.weight_diff = 20; SHIP.tons = 5;
  LANG.v = 'en'; LANG.lang = 'en'; captured.length = 0;
  await fn('OP-W-1');
  const en = String((captured[captured.length - 1] || {}).textContent || '');
  t('٩) بالإنجليزي الوحدات kg/t مش عربي', /15,000 kg/.test(en) && /\(15 t\)/.test(en) && /14\.98 t/.test(en), en.slice(0, 400));
  t('١٠) وبالإنجليزي سطر أساس الوزن مترجم', /Weight basis/.test(en) && /Actual 14\.98 t/.test(en) && /agreed 5 t/.test(en), en.slice(0, 500));
  // بيانات المستخدم (اسم السواق/البضاعة) بتفضل زي ما هي — اللي بنتحقق منه هو الوحدات والعناوين
  t('١١) مفيش «طن»/«كجم» عربي في الشاشة الإنجليزية', !/طن/.test(en) && !/كجم/.test(en), en.slice(0, 500));
  // WEIGHT-UNIT-ON-CLIENT (إنجليزي): «بالوزن» قيمة نظامية (أساس الحساب) — لازم تتترجم زي باقي القيم
  t('١٢) وقيمة «بالوزن» اتترجمت (by weight) مش عربي', !/بالوزن/.test(en) && /by weight/i.test(en), en.slice(0, 600));

  console.log('\nWEIGHT-UNIT-ON-CLIENT: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
