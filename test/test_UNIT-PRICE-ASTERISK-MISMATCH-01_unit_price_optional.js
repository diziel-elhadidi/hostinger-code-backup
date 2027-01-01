'use strict';
// ============================================================================
// UNIT-PRICE-ASTERISK-MISMATCH-01 — نجمة إجباري على «سعر الوحدة» والكود بيسمح بتركه فاضي.
//   القرار (محمد UI-125، مسجل في public/app.js): «العميل يطلب وديزل تسعّر» — سعر الوحدة
//   اختياري. فالنجمة هي الغلط، مش الكود.
//
//   التيست:
//     ١) ليبل الحقل نفسه (المستخرج من الكود) مافيهوش نجمة.
//     ٢) النص الجديد له ترجمة إنجليزية.
//     ٣) دالة التحقق الحقيقية `validate` مابتطلبش «سعر الوحدة» — حتى لو باقي الحقول مليانة.
//     ٤) الإرسال بيبعته بس لو اتكتب (مش بيمنع الإرسال لو فاضي).
//   node test/test_UNIT-PRICE-ASTERISK-MISMATCH-01_unit_price_optional.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const win = {}; new Function('window', fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8'))(win);
const EN = win.I18N_EN;

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } };

// ١) الليبل
const m = /fld\('unit_price',\s*'([^']*)'/.exec(APP);
ok('لقيت ليبل سعر الوحدة', !!m);
const label = m ? m[1] : '';
ok('الليبل مافيهوش نجمة', !label.includes('*'), label);
ok('الليبل لسه بيقول «سعر الوحدة»', label.includes('سعر الوحدة'), label);
ok('مفيش أي ليبل تاني لسعر الوحدة فيه نجمة', !/سعر الوحدة\s*\*/.test(APP), (APP.match(/سعر الوحدة\s*\*/g) || []).length);

// ٢) الترجمة
ok('الليبل له ترجمة إنجليزية', Object.prototype.hasOwnProperty.call(EN, label) && !!String(EN[label]).trim(), EN[label]);

// ٣) التحقق الحقيقي
function grab(name) {
  const start = APP.indexOf('const ' + name);
  let d = 0, seen = false;
  for (let i = start; i < APP.length; i++) { if (APP[i] === '{') { d++; seen = true; } else if (APP[i] === '}') { d--; if (seen && d === 0) return APP.slice(start, i + 1) + ';'; } }
  throw new Error('مش لاقي ' + name);
}
const fields = (over) => new Proxy(over || {}, { get: (t, k) => (k in t ? t[k] : { value: '' }) });
const base = {
  domVal: () => '', modePicked: () => true, isoDate: (x) => x, mode: { value: 'حجز الآن' },
  w: fields({ truck_type: { value: 'محلي' } }), cargoSel: new Set(['بضاعة']), pts: { from: 1, to: 1 },
  tons: { value: '10' }, unitSel: { value: 'طن' }, piecesIn: { value: '' }, jumboSel: { value: 'عادي' },
  needsLen: () => false, TYPE_FIELDS: () => [], tfVal: () => '', reqOpsMissing: () => [],
  insOk: () => true, payOk: () => true, ptCode: () => 'immediate', papersReq: () => false,
  basisSel: { value: 'شامل' }, counterIn: { value: '' }, priceState: 'agree',
  dlv: {}, pdate: { value: '' }, ptime: { value: '' },
  String, Number, Object, Array, Math, JSON, Date, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent, decodeURIComponent, RegExp, Boolean, Set, Map
};
const scope = new Proxy(base, { has: () => true, get: (t, k) => (k in t ? t[k] : undefined) });
const validate = new Function('scope', 'with(scope){ ' + grab('validate') + ' return validate; }')(scope);
const miss = validate(1);
ok('«سعر الوحدة» مش في قايمة الناقص', !miss.some((x) => String(x).includes('سعر الوحدة')), miss);

// ٤) الإرسال شرطي
ok('الإرسال بيبعت unit_price بس لو اتكتب', /if \(\+unitPriceIn\.value > 0\) b\.unit_price =/.test(APP));
ok('مفيش فحص بيمنع الإرسال بسبب سعر الوحدة', !/miss\.push\([^)]*سعر الوحدة/.test(APP));

console.log('\nUNIT-PRICE-ASTERISK-MISMATCH-01: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
