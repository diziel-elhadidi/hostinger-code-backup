'use strict';
// ============================================================================
// UJ-TX-07 — تقرير الضريبة لكل عميل (اتشال في 5b5419e6 واترجّع في 82ca32f0)
//   العيب: مسار GET /api/tax/by-party موجود وبينادي byParty، والدالة نفسها متشالة،
//   فالشاشة بتضرب خطأ والمحاسب مش قادر يطلّع تقرير الضريبة مجمّع لكل عميل.
//   القياس سلوكي: نفس الطلب بيرد 200 بأرقام لكل طرف (عدد الحركات · الوعاء · الضريبة)
//   ومحصور في الشهر المطلوب.
//   الإصلاح: 82ca32f0 · الأب: 82ca32f0^
//   node test/uj-tx-07-by-party.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('tx07-');
const K = require('../compute');
const TAX = require('../tax');
let pass = 0, fail = 0;
const CODE = 'UJ-TX-07';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); }
};
const OP = (code, date, price, vat) => ({ code, client: 'CL-1', c_cur: K.BASE, c_rate: 100, _due: true, c_vat_amt: vat, client_price: price, c_vat_rate: 14, c_vat_at: date, start_date: date });
K.computeAll = () => ({
  R: { operations: [OP('OP-11', '2026-11-10', 1000, 140), OP('OP-10', '2026-10-05', 500, 70)], ledger: [] },
  maps: { par: new Map([['CL-1', { name: 'شركة النور', tax_no: 'TN-1' }]]) },
});
const call = async (urlStr, role) => {
  let out = null;
  const ctx = { req: {}, res: {}, url: new URL('http://x' + urlStr), p: urlStr.replace('/api/', '/').split('?')[0].split('/').filter(Boolean), method: 'GET',
    u: { username: 'acc1', name: 'محاسب', role: role || 'accountant' }, send: (r, st, b) => { out = { status: st, body: b }; }, readBody: async () => ({}),
    bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m); e.status = 403; return e; }, nf: () => { const e = new Error('nf'); e.status = 404; return e; } };
  await TAX.route(ctx);
  return out;
};
(async () => {
  let out = null, err = null;
  try { out = await call('/api/tax/by-party?month=2026-11'); } catch (e) { err = e; }
  ok('المسار بيرد من غير خطأ (byParty موجودة)', !err, err && (err.message || String(err)));
  ok('والرد 200', !!(out && out.status === 200), out && out.status);
  const b = (out && out.body) || {};
  ok('فيه صف واحد للعميل', Array.isArray(b.rows) && b.rows.length === 1, Array.isArray(b.rows) && b.rows.length);
  const r0 = (b.rows || [])[0] || {};
  ok('اسم العميل صح', r0.client === 'شركة النور', r0.client);
  ok('الرقم الضريبي بيتقرا من ملف الطرف', r0.tax_no === 'TN-1', r0.tax_no);
  ok('عدد الحركات ١', r0.invoices === 1, r0.invoices);
  ok('الوعاء ١٠٠٠', r0.base === 1000, r0.base);
  ok('الضريبة ١٤٠', r0.vat === 140, r0.vat);
  ok('الإجمالي: عميل واحد · حركة واحدة · ضريبة ١٤٠', b.totals && b.totals.clients === 1 && b.totals.invoices === 1 && b.totals.vat === 140, b.totals);
  ok('محصور في الشهر المطلوب (حركة أكتوبر بره)', b.totals && b.totals.invoices === 1 && r0.invoices === 1, { invoices: b.totals && b.totals.invoices });
  ok('الفترة مكتوبة في الرد', b.period === '2026-11' && b.from === '2026-11-01' && b.to === '2026-11-30', { period: b.period, from: b.from, to: b.to });
  let forb = null;
  try { await call('/api/tax/by-party?month=2026-11', 'driver'); } catch (e) { forb = e; }
  ok('الدور غير المالي ممنوع (403)', !!(forb && forb.status === 403), forb && forb.status);
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
