'use strict';
// ============================================================================
// INTL-CUSTOMS-NOT-VALIDATED-01 — «الدولة *» و«المنفذ الجمركي *» في مودال الطلب
// كان عليهم نجمة إجباري ومفيش أي تحقق، فطلب دولي بيعدّي من غيرهم.
//
//   التيست بينفّذ دالة التحقق الحقيقية `validate` من public/app.js (سحبها بالمطابقة
//   على الأقواس) على حقول وهمية — فبيقيس المنطق نفسه مش نص الكود.
//     • دولي + الحقلين فاضيين ⇒ ناقص
//     • دولي + الحقلين مليانين ⇒ مش ناقص
//     • محلي + الحقلين فاضيين ⇒ مش ناقص (الشرط مشروط بالنوع)
//     • و`stepMissing(1)` بيعرضهم في خطوة ١
//   node test/test_INTL-CUSTOMS-NOT-VALIDATED-01_intl_fields.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } };

function grab(name, kind) {
  const start = APP.indexOf((kind === 'const' ? 'const ' : 'function ') + name);
  if (start < 0) throw new Error('مش لاقي ' + name);
  let d = 0, seen = false;
  for (let i = start; i < APP.length; i++) {
    if (APP[i] === '{') { d++; seen = true; }
    else if (APP[i] === '}') { d--; if (seen && d === 0) return APP.slice(start, i + 1) + ';'; }
  }
  throw new Error('قوس مش مقفول: ' + name);
}

const VALIDATE = grab('validate', 'const');
const STEP_MISSING = grab('stepMissing', 'const');
const STEP_WORDS = /const STEP_WORDS = (\{[\s\S]*?\});/.exec(APP)[1];

// حقول وهمية: أي مفتاح بيرجّع {value:''} إلا اللي بنحدده
const fields = (over) => new Proxy(over || {}, { get: (t, k) => (k in t ? t[k] : { value: '' }) });

function run(over) {
  const base = {
    domVal: () => '', modePicked: () => true, isoDate: (x) => x, mode: { value: 'حجز الآن' },
    w: fields(over.fields), cargoSel: new Set(['بضاعة']), pts: { from: 1, to: 1 },
    tons: { value: '10' }, unitSel: { value: 'طن' }, piecesIn: { value: '' }, jumboSel: { value: 'عادي' },
    needsLen: () => false, TYPE_FIELDS: () => [], tfVal: () => '', reqOpsMissing: () => [],
    insOk: () => true, payOk: () => true, ptCode: () => 'immediate', papersReq: () => false,
    basisSel: { value: 'شامل' }, counterIn: { value: '' }, priceState: 'agree',
    dlv: {}, pdate: { value: '' }, ptime: { value: '' }, maxLoad: { value: '' }, trucks: { value: '' },
    // globals: الـProxy بيقول «عندي كل حاجة»، فلازم نمرر الدوال المدمجة اللي الكود بيستخدمها
    String, Number, Object, Array, Math, JSON, Date, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent, RegExp, Boolean, Set, Map
  };
  const scope = new Proxy(base, { has: () => true, get: (t, k) => (k in t ? t[k] : undefined) });
  const fn = new Function('scope', 'with(scope){ ' + VALIDATE + ' const STEP_WORDS = ' + STEP_WORDS + '; ' + STEP_MISSING + ' return { validate, stepMissing, STEP_WORDS }; }')(scope);
  return fn;
}

const INTL = { truck_type: { value: 'دولي' }, country: { value: '' }, customs_port: { value: '' } };
const INTL_FULL = { truck_type: { value: 'دولي' }, country: { value: 'السعودية' }, customs_port: { value: 'منفذ حالة عمار' } };
const LOCAL = { truck_type: { value: 'محلي' }, country: { value: '' }, customs_port: { value: '' } };

let api;
try { api = run({ fields: INTL }); } catch (e) { console.log('✗ تعذّر تجهيز الدالة: ' + e.message); process.exit(1); }

const mIntl = api.validate(1);
ok('دولي + الدولة والمنفذ فاضيين ⇒ «الدولة» ناقصة', mIntl.includes('الدولة'), mIntl);
ok('دولي + الدولة والمنفذ فاضيين ⇒ «المنفذ الجمركي» ناقص', mIntl.includes('المنفذ الجمركي'), mIntl);

const mFull = run({ fields: INTL_FULL }).validate(1);
ok('دولي + الحقلين مليانين ⇒ مفيش «الدولة»', !mFull.includes('الدولة'), mFull);
ok('دولي + الحقلين مليانين ⇒ مفيش «المنفذ الجمركي»', !mFull.includes('المنفذ الجمركي'), mFull);

const mLocal = run({ fields: LOCAL }).validate(1);
ok('محلي ⇒ مفيش «الدولة» (الشرط مشروط بالنوع)', !mLocal.includes('الدولة'), mLocal);
ok('محلي ⇒ مفيش «المنفذ الجمركي»', !mLocal.includes('المنفذ الجمركي'), mLocal);

const sm = run({ fields: INTL }).stepMissing(1);
ok('النقص بيظهر في خطوة ١ (خطوة الحقول)', sm.includes('الدولة') && sm.includes('المنفذ الجمركي'), sm);

console.log('\nINTL-CUSTOMS-NOT-VALIDATED-01: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
