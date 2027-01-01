'use strict';
// ============================================================================
// REQUEST-MODAL-29 — تلات حاجات في مودال «طلب نقل جديد»:
//   ١) العنوان كان بيتجمع بلزق: «New transport request — الحمولة والبضاعة (3 من 6)»
//      — عربي جوه إنجليزي في سطر واحد.
//   ٢) تسميات الخطوات الستة كانت بتتقص بنقط («...ب وتاريخه» · «From / A...»).
//   ٣) placeholder القايمتين («اختار وصف الشاحنة» · «اختار محلي ولا دولي») كانوا
//      نصوص عربية مباشرة، فمابيتترجموش في الوضع الإنجليزي.
//
//   التيست بياخد التعبيرات الحقيقية من public/app.js وينفّذها على خريطة الترجمة
//   الحقيقية (public/i18n-en.js) — يعني بيقيس المخرج اللي الشاشة بتكتبه فعلاً.
//   node test/test_REQUEST-MODAL-29_title-labels-placeholders.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
const win = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8'))(win);
const EN = win.I18N_EN;

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } };
const AR = /[\u0600-\u06FF]/;

// دوال الترجمة الحقيقية في وضع EN: tr بترجم لو موجود، trf بتستبدل المعاملات
const tr = (s) => (Object.prototype.hasOwnProperty.call(EN, s) ? EN[s] : s);
const trf = (s, v) => tr(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const ARN = (n) => String(n);

// ---------- ١) عنوان المودال ----------
const titleLine = /const t = modalEl\.querySelector\('h3'\); if \(t\) t\.textContent = (.+);\n/.exec(APP);
ok('لقيت سطر عنوان المودال في الكود', !!titleLine);
const stepsM = /const REQ_STEPS = \[([^\]]*)\];/.exec(APP);
ok('لقيت تسميات الخطوات', !!stepsM);
const REQ_STEPS = stepsM ? [...stepsM[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : [];
ok('ست خطوات', REQ_STEPS.length === 6, REQ_STEPS.length);

if (titleLine && REQ_STEPS.length === 6) {
  const build = new Function('tr', 'trf', 'REQ_STEPS', 'ARN', 'step', 'return ' + titleLine[1] + ';');
  let bad = [];
  for (let s = 1; s <= 6; s++) {
    let out = '';
    try { out = String(build(tr, trf, REQ_STEPS, ARN, s)); } catch (e) { out = 'ERR:' + e.message; }
    if (AR.test(out)) bad.push(out);
  }
  ok('عنوان المودال في الوضع الإنجليزي مافيهوش حرف عربي', bad.length === 0, bad);
  const t3 = String(build(tr, trf, REQ_STEPS, ARN, 3));
  ok('وعنوان الخطوة ٣ إنجليزي بالكامل', !AR.test(t3) && t3 === 'New transport request — Load and cargo (3 of 6)', t3);
}

// ---------- ٢) تسميات الخطوات: مفيش قص بنقط ----------
const dom = new JSDOM('<!doctype html><html><head></head><body><div class="dz-stepper"><button class="dz-stp"><i>3</i><span>الحمولة والبضاعة</span></button></div></body></html>');
const w = dom.window;
const st = w.document.createElement('style'); st.textContent = CSS; w.document.head.appendChild(st);
const span = w.document.querySelector('.dz-stp span');
const stepper = w.document.querySelector('.dz-stepper');
ok('التسمية مابتتقصّش بنقط (text-overflow مش ellipsis)', w.getComputedStyle(span).textOverflow !== 'ellipsis', w.getComputedStyle(span).textOverflow);
ok('التسمية بتلف بدل ما تتقص (white-space مش nowrap)', w.getComputedStyle(span).whiteSpace !== 'nowrap', w.getComputedStyle(span).whiteSpace);
ok('شريط الخطوات بيلف على أكتر من سطر (flex-wrap)', w.getComputedStyle(stepper).flexWrap === 'wrap', w.getComputedStyle(stepper).flexWrap);
try { dom.window.close(); } catch (e) { }

// ---------- ٣) placeholders القايمتين ----------
const got = [];
const stub = (vals, ph) => { got.push(ph); return null; };
const sites = [
  ['القايمة المنسدلة لنوع النقل (محلي/دولي)', /sheetPicker\(\(\) => Object\.keys\(TRANSPORT_TREE\), ((?:[^()]|\([^()]*\))+)\)/],
  ['قايمة وصف الشاحنة', /sheetPicker\(\(\) => DESC_LIST, ((?:[^()]|\([^()]*\))+)\)/]
];
for (const [name, re] of sites) {
  const m = re.exec(APP);
  ok('لقيت مكان: ' + name, !!m);
  if (!m) continue;
  const run = new Function('sheetPicker', 'tr', 'TRANSPORT_TREE', 'DESC_LIST', 'return ' + m[1] + ';');
  const ph = run(stub, tr, { محلي: 1, دولي: 1 }, []);
  ok(name + ': placeholder بيعدّي على الترجمة (مفيش عربي في الوضع الإنجليزي)', typeof ph === 'string' && ph.length > 0 && !AR.test(ph), ph);
}

console.log('\nREQUEST-MODAL-29: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
