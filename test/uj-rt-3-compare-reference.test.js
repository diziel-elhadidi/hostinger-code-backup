'use strict';
// ============================================================================
// UJ-RT-3 · إدارة الأسعار لكل خط — مقارنة سعر البيع بالمرجعي
//   المرجع = قايمة رسمية لنفس المسار ونوع العربية، وإلا متوسط سوق مسجّل على نفس المسار والنوع.
//   مفيش مرجع = «مفيش مرجع» بسبب مكتوب — مش صفر ومش رقم مخترع.
//   التفاوت المسموح من الإعدادات (pricing.compare_tolerance_pct، افتراضي ٥٪).
//   node test/uj-rt-3-compare-reference.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujrt3');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {} } }; } catch (e) {}

const D = require('../db');
const PL = require('../pricelog');
const M = require('../meta');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const TO = 'مدينة اختبار RT3', TRUCK = '12م', CUR = M.BASE_CUR;
function seed(perTruck) {
  D.db.prepare('INSERT INTO price_log(at,side,kind,to_place,truck,price,basis,per_truck,currency) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(new Date().toISOString(), PL.CLI, 'offer', TO, TRUCK, perTruck, 'للعربية', perTruck, CUR);
}

t('٠) compare موجودة', () => { ok(typeof PL.compare === 'function', 'compare مش موجودة'); });

t('١) مفيش مرجع ⇒ «مفيش مرجع» بسباب مكتوب، ومفيش رقم مخترع', () => {
  const c = PL.compare({ to: 'مسار مالوش أي سجل', truck: TRUCK }, 9000);
  ok(c.ok === false && c.why === 'NO_REFERENCE', JSON.stringify(c));
  ok(c.reference === null, 'المرجع طلع رقم من غير بيانات: ' + c.reference);
  ok(String(c.reason || '').length > 5, 'مفيش سبب مكتوب');
});

t('٢) سعر بيع أعلى من المرجع بأكتر من التفاوت ⇒ «أعلى من المرجع»', () => {
  seed(10000); seed(10000);
  const c = PL.compare({ to: TO, truck: TRUCK }, 11000);
  ok(c.ok && c.reference === 10000, 'المرجع: ' + JSON.stringify(c));
  ok(c.verdict === 'أعلى من المرجع', 'الحكم: ' + c.verdict);
  ok(c.pct === 10, 'النسبة: ' + c.pct);
});

t('٣) سعر بيع أقل من المرجع بأكتر من التفاوت ⇒ «أقل من المرجع»', () => {
  const c = PL.compare({ to: TO, truck: TRUCK }, 8800);
  ok(c.verdict === 'أقل من المرجع', 'الحكم: ' + c.verdict);
  ok(c.pct === -12, 'النسبة: ' + c.pct);
});

t('٤) الفرق جوه التفاوت (٥٪) ⇒ «مطابق للمرجع»', () => {
  const c = PL.compare({ to: TO, truck: TRUCK }, 10300);
  ok(c.verdict === 'مطابق للمرجع', 'الحكم: ' + c.verdict + ' نسبة ' + c.pct);
  ok(c.tolerance_pct === 5, 'التفاوت الافتراضي: ' + c.tolerance_pct);
});

t('٥) التفاوت بيتقرا من الإعدادات — نفس السعر يبقى «أعلى» لو التفاوت صغر', () => {
  const cur = (D.getSettings() || {}).pricing || {};
  D.setSetting('pricing', Object.assign({}, cur, { compare_tolerance_pct: 1 }));
  const c = PL.compare({ to: TO, truck: TRUCK }, 10300);
  ok(c.tolerance_pct === 1, 'التفاوت: ' + c.tolerance_pct);
  ok(c.verdict === 'أعلى من المرجع', 'الحكم بعد التصغير: ' + c.verdict);
  D.setSetting('pricing', Object.assign({}, cur, { compare_tolerance_pct: 5 }));
});

t('٦) من غير سعر بيع ⇒ مفيش مقارنة (مش «مطابق» بالغلط)', () => {
  const c = PL.compare({ to: TO, truck: TRUCK }, null);
  ok(c.ok === false && c.why === 'NO_SELL', JSON.stringify(c));
});

t('٧) المرجع بيقول مصدره: سوق ولا قايمة', () => {
  const c = PL.compare({ to: TO, truck: TRUCK }, 10000);
  ok(c.source === 'market', 'المصدر: ' + c.source);
  ok(c.market && c.market.n >= 2, 'إحصاء السوق: ' + JSON.stringify(c.market));
});

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
