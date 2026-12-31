'use strict';
// SALES-OPS-SCOPE (٣١ ديسمبر ٢٠٢٦) — DEF: مندوب المبيعات كان بيشوف صفر نقلات دايمًا.
//   السبب: scope.js RULES.operations لدور sales كان بيقرا o.client، وoperations مفيهاش عمود client
//   (العميل على offers.offer.client) — فالشرط بيرجع false لكل نقلة.
//   الإصلاح: الوصول للعميل عن طريق الـoffer المرتبط بالنقلة. التيست بيثبت السلوك على الـAPI الحقيقي.
const fs = require('fs'), path = require('path');
const H = require('./_evharness').boot('salesops');
const { D, ins, user, sess, call, ok } = H;

const codes = (j) => (Array.isArray(j) ? j : (j && (j.rows || j.data)) || []).map((x) => String(x.code || ''));

(async () => {
  // ١) بنية: القاعدة ما بقتش تقرا o.client
  const src = fs.readFileSync(path.join(__dirname, '..', 'scope.js'), 'utf8');
  const i = src.indexOf('operations(o, u, c) {');
  const body = i < 0 ? '' : src.slice(i, src.indexOf('\n  },', i));
  ok(body.length > 0, 'قاعدة operations موجودة في scope.js');
  ok(!/c\.maps\.par\.get\(o\.client\)/.test(body), 'القاعدة ما بتقراش o.client (عمود مش موجود)');
  ok(/c\.maps\.off\.get\(o\.offer\)/.test(body), 'بتوصل للـoffer من النقلة');

  // ٢) داتا: عميلين، كل واحد مسنّد لمندوب، وعرض ونقلة لكل واحد، ونقلة من غير عميل
  const seed = (n) => {
    ins('parties', { code: 'CL-SC-' + n, name: 'عميل نطاق ' + n, type: 'عميل مباشر', status: 'نشط', sales_emp: 'EM-QA' + n, created_by: 'ops.seed' });
    ins('offers', { code: 'OF-SC-' + n, client: 'CL-SC-' + n, status: 'مقبول', created_by: 'ops.seed', deliver_by: '2027-01-31', weigh_tol: 0.003, unit: 'طن', price: 0 });
    ins('operations', { code: 'OP-SC-' + n, offer: 'OF-SC-' + n, created_by: 'ops.seed', start_date: '2026-12-30' });
  };
  seed(1); seed(2);
  ins('operations', { code: 'OP-SC-NO-CLIENT', offer: '', created_by: 'ops.seed', start_date: '2026-12-30' });

  // ٣) مندوب العميل ١
  const c1 = sess(user('qa.scope.s1', 'sales', { employee: 'EM-QA1' }));
  const r1 = await call('GET', '/api/operations', { cookie: c1 });
  const l1 = codes(r1.json);
  ok(r1.status === 200, 'المندوب بيقرا /api/operations (200)', String(r1.status));
  ok(l1.includes('OP-SC-1'), 'مندوب مسنّد له العميل بيشوف نفقته (OP-SC-1)');
  ok(!l1.includes('OP-SC-2'), 'مايشوفش نقلة عميل تاني (OP-SC-2)');
  ok(!l1.includes('OP-SC-NO-CLIENT'), 'مايشوفش نقلة من غير عميل مرتبط');

  // ٤) مندوب العميل ٢ — نفس القاعدة بالعكس
  const c2 = sess(user('qa.scope.s2', 'sales', { employee: 'EM-QA2' }));
  const r2 = await call('GET', '/api/operations', { cookie: c2 });
  const l2 = codes(r2.json);
  ok(l2.includes('OP-SC-2'), 'مندوب العميل التاني بيشوف نفقته (OP-SC-2)');
  ok(!l2.includes('OP-SC-1'), 'مايشوفش نقلة العميل الأول');

  H.done('sales-ops-scope-via-offer', { pass: H.T.pass, fail: H.T.fail.length });
})();
