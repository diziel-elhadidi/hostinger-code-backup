'use strict';
// ============================================================================
// MONEY-PATH-NO-CANCEL-FILTER — النقلة الملغاة مش إيراد ولا ربح
//   العيب: تقرير تحليل الأسعار والأرباح كان بيجمع client_price للنقلات الملغاة،
//   فالإيراد والربح متضخّمين (٣٢٢٬٢٥٠ ج على برود).
//   القياس سلوكي: بنبني نفس مدخلات compute (٣ نقلات، واحدة ملغاة) وبنقرا الأرقام
//   اللي التقرير بيرجّعها — عدد النقلات والإيراد والتكلفة والربح.
//   الإصلاح: c228b0e3 · الأب: c228b0e3^ (تحت اسمه كوميت أقدم للفلتر: 2d92a8a5)
//   node test/money-path-no-cancel-filter.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('money-nocancel-');
const D = require('../db');
const M = require('../meta');
let pass = 0, fail = 0;
const CODE = 'MONEY-PATH-NO-CANCEL-FILTER';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 200) : '')); }
};
const deal = (M.DEALS && M.DEALS[0]) || 'مباشر';
const op = (code, status, cp) => ({ id: code.length, code, status, deal, client_price: cp, supplier_price: cp / 2, margin: cp / 2, _due: true, _fx: false, start_date: '2026-12-20', crem: 0, samt: 0, camt: 0, margin_pct: 0.5 });
const OPS = [op('OP-1', 'تم التسليم', 10000), op('OP-2', 'ملغاة', 50000), op('OP-3', 'مقفلة مالياً', 20000)];
const cmpPath = require.resolve('../compute');
const realCompute = require('../compute');
const stub = Object.assign({}, realCompute, { computeAll: () => ({ R: { operations: OPS, offers: [], parties: [] }, S: {}, maps: { off: new Map(), par: new Map() } }) });
require.cache[cmpPath] = { id: cmpPath, filename: cmpPath, loaded: true, exports: stub };
const A = require('../analysis');
let out = null, err = null;
try { out = A.build(); } catch (e) { err = e; }
ok('التقرير بيتبني', !!out, err && (err.message || String(err)));
if (out) {
  const d = (out.deals || []).find((x) => x.deal === deal) || (out.deals || [])[0] || {};
  ok('عدد النقلات في التقرير ٢ (الملغاة مش شغل منفذ)', Number(d.trips) === 2, d.trips);
  ok('الإيراد ٣٠٬٠٠٠ مش ٨٠٬٠٠٠', Number(d.revenue) === 30000, d.revenue);
  ok('التكلفة ١٥٬٠٠٠ (نص الإيراد)', Number(d.cost) === 15000, d.cost);
  ok('الربح ١٥٬٠٠٠', Number(d.profit) === 15000, d.profit);
  ok('قايمة النقلات في التقرير ٢', (out.trips || []).length === 2, (out.trips || []).length);
  ok('OP-2 الملغاة مش في القايمة', !(out.trips || []).some((t) => t.code === 'OP-2'), (out.trips || []).map((t) => t.code));
}
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
