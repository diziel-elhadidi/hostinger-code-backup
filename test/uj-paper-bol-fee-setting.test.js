'use strict';
// ============================================================================
// PAPER-BOL-FEE-SETTING · الفلوس — رسم البوليصة الورقية إعداد واحد، افتراضي ٢٥٠
//   القاعدة (قرار محمد ٢٢ ديسمبر): الرسم بند مارّ على العميل، بيظهر بس لما البوليصة الورقية مطلوبة
//   فعلًا، ومش داخل قاعدة العمولة. القيمة من settings.paper_bol_fee وافتراضيها ٢٥٠ في الكود.
//   node test/uj-paper-bol-fee-setting.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujpbfee');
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
const INV = require('../invoices');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const FEE = 'رسم بوليصة ورقية';
const baseOp = (over) => Object.assign({
  code: 'OP-PBF-1', c_rate: 5000, c_cur: 'جنيه', c_calc: 'نقلة', c_ton: null,
  need_waybill: 'نعم', paper_waybill_status: 'مطلوبة', client_price: null,
}, over || {});
const linesOf = (o) => { const r = INV.linesFor(o); return Array.isArray(r) ? r : (r && Array.isArray(r.lines) ? r.lines : []); };
const feeLine = (lines) => (lines || []).find((l) => String(l.description) === FEE) || null;

t('١) الافتراضي ٢٥٠ من غير أي إعداد محفوظ', () => {
  const l = feeLine(linesOf(baseOp()));
  ok(!!l, 'السطر مش موجود: ' + JSON.stringify(linesOf(baseOp()).map((x) => x.description)));
  ok(+l.line_total === 250, 'القيمة: ' + l.line_total);
});

t('٢) الإعداد بيغيّر الرسم (٣٠٠)', () => {
  D.setSetting('paper_bol_fee', 300);
  const l = feeLine(linesOf(baseOp()));
  ok(!!l && +l.line_total === 300, 'القيمة بعد الإعداد: ' + (l && l.line_total));
  D.setSetting('paper_bol_fee', null);
});

t('٣) بوليصة مش مطلوبة ⇒ مفيش سطر رسم', () => {
  const l = feeLine(linesOf(baseOp({ need_waybill: 'لا' })));
  ok(!l, 'السطر ظهر رغم إن البوليصة مش مطلوبة: ' + (l && l.line_total));
});

t('٤) الحالة «غير مطلوبة» ⇒ مفيش سطر رسم', () => {
  const l = feeLine(linesOf(baseOp({ paper_waybill_status: 'غير مطلوبة' })));
  ok(!l, 'السطر ظهر والحالة «غير مطلوبة»: ' + (l && l.line_total));
});

t('٥) الرسم سطر منفصل ومش مدموج في «قيمة النقل»', () => {
  const lines = linesOf(baseOp({ client_price: 5000 }));
  ok(!!feeLine(lines), 'السطر مش موجود لما فيه سعر عميل صريح: ' + JSON.stringify(lines.map((x) => x.description)));
  ok(lines.filter((x) => String(x.description) === FEE).length === 1, 'السطر متكرر');
});

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
