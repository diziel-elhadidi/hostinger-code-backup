'use strict';
// ============================================================================
// test/uj-price-20-weight-tiers.test.js — UJ-PRICE-20
//   شرائح الوزن (weight_tiers) لازم تتحفظ أرقام من أي شكل توصل بيه:
//   مصفوفة كائنات · مصفوفة أزواج [حتى, نسبة] · خريطة مفاتيح {"40":{pct}} · نص JSON.
//   القديم: Array.isArray بس — أي شكل تاني كان بيتحفظ فاضي (زيادة الوزن تختفي من السعر)
//   أو الشاشة تشوف «[object Object]». الشكل الغلط لازم يرمي خطأ، مش يتحفظ صامت.
//   node test/uj-price-20-weight-tiers.test.js
//   إثبات الفشل على الكود القديم: PRICING_JS=/path/to/old/pricing.js node test/uj-price-20-weight-tiers.test.js
// ============================================================================
const fs = require('node:fs');

const DIR = require('./_drill').mk('.uj-price-20-');
{ const { tmpRefusedByGuard } = require('../ops/tmpguard');
  if (tmpRefusedByGuard(DIR, __dirname)) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} console.log('SKIP: حارس /tmp رفض مجلد مؤقت — شغّل من الـCI (TMPDIR=$RUNNER_TEMP)'); process.exit(0); } }

const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const settings = { lists: { truck_types: ['تريلا', 'جامبو'] } };
stub('../db', {
  DATA_DIR: DIR, now: () => new Date().toISOString(), audit: () => {}, getRow: () => null, bump: () => {},
  getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; },
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({ changes: 0 }) }) },
});

const MOD = process.env.PRICING_JS || '../pricing';
let PR;
try { PR = require(MOD); } catch (e) { console.log('✗ تحميل ' + MOD + ' فشل: ' + (e && e.message)); process.exit(1); }

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const run = (label, fn) => { try { fn(); } catch (e) { fails++; console.log('✗ ' + label + ' — رمى خطأ: ' + (e && e.message)); } };
const bad = (m) => { throw Object.assign(new Error(String(m)), { status: 400 }); };
const clean = (wt) => PR.clean(Object.assign({}, PR.defaults(), { weight_tiers: wt }), bad);
const at = (o, i) => (o.weight_tiers || [])[i] || {};
const shape = (o) => (o.weight_tiers || []).map((t) => [t.upto, t.pct, typeof t.pct].join('|')).join(' ; ');

// ١) مصفوفة كائنات بقيم نصية (اللي الشاشة بتبعته)
run('١) مصفوفة كائنات', () => { const o = clean([{ upto: '40', pct: '0.01' }, { upto: null, pct: '0.02' }]);
  ok(o.weight_tiers.length === 2, '١) كائنان اتحفظوا', shape(o));
  ok(at(o, 0).upto === 40 && typeof at(o, 0).upto === 'number', '١) حتى = رقم 40', shape(o));
  ok(at(o, 1).pct === 0.02 && typeof at(o, 1).pct === 'number', '١) النسبة = رقم 0.02', shape(o));
  ok(at(o, 1).upto === null, '١) الشريحة الأخيرة مفتوحة (null)', shape(o)); });

// ٢) خريطة مفاتيح {"0":{...}} — الشكل اللي كان بيتحفظ فاضي
run('٢) خريطة كائنات', () => { const o = clean({ 0: { upto: '40', pct: '0.01' }, 1: { upto: null, pct: '0.02' } });
  ok(o.weight_tiers.length === 2, '٢) خريطة الكائنات اتحفظت (مش فاضية)', shape(o));
  ok(at(o, 0).pct === 0.01, '٢) النسبة رقم مش نص', shape(o)); });

// ٣) خريطة مفاتيح بالمفتاح = حد الشريحة {"40": 0.01}
run('٣) خريطة بالمفتاح', () => { const o = clean({ 40: 0.01, 60: 0.02 });
  ok(o.weight_tiers.length === 2 && at(o, 0).upto === 40, '٣) المفتاح بقى حد الشريحة', shape(o)); });

// ٤) نص JSON (شاشة قديمة / نموذج form-data)
run('٤) نص JSON', () => { const o = clean('[{"upto":40,"pct":0.01}]');
  ok(o.weight_tiers.length === 1 && at(o, 0).pct === 0.01, '٤) نص JSON اتقرا', shape(o)); });

// ٥) أزواج [حتى, نسبة]
run('٥) أزواج', () => { const o = clean([[40, 0.01], [null, 0.02]]);
  ok(o.weight_tiers.length === 2 && at(o, 0).upto === 40 && at(o, 1).pct === 0.02, '٥) الأزواج اتحولت كائنات', shape(o)); });

// ٦) شكل غلط = خطأ صريح مش حفظ صامت
{ let threw = false; try { clean('مش JSON خالص'); } catch (e) { threw = true; }
  ok(threw, '٦) النص الغلط بيرمي خطأ بدل ما يتحفظ فاضي'); }
{ let threw = false; try { clean([{ upto: '40', pct: 'كلام' }]); } catch (e) { threw = true; }
  ok(threw, '٦) نسبة مش رقم بترمي خطأ'); }

// ٧) دورة الحفظ والقراءة: اللي بيتخزن في الإعدادات هو نفسه اللي بيترجع بعد الحفظ
run('٧) دورة الحفظ', () => { const o = clean({ 0: { upto: '40', pct: '0.0075' } });
  settings.pricing = JSON.parse(JSON.stringify(o));
  const back = PR.get();
  ok(JSON.stringify(back.weight_tiers) === JSON.stringify([{ upto: 40, pct: 0.0075 }]), '٧) القيمة بعد الحفظ زي اللي دخلت', JSON.stringify(back.weight_tiers));
  ok(JSON.stringify(back).indexOf('[object Object]') < 0, '٧) مفيش [object Object] في الإعدادات المحفوظة');
  ok(typeof at(back, 0).pct === 'number', '٧) النسبة المحفوظة رقم'); });

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
