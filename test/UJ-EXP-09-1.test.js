'use strict';
// ============================================================================
// UJ-EXP-09-1 — المصروف الفعلي مقابل العهدة: شاشة/تقرير بيقارن الاتنين.
//   الفحص بينشئ نقلة بعهدة ١٠٠٠ على العميل، ويسجل مصروف معتمد ٦٠٠ ومصروف بانتظار الاعتماد ٢٠٠،
//   وبينادي المسار الحقيقي GET /api/operations/<code>/custody-recon.
//   node test/UJ-EXP-09-1.test.js
// ============================================================================
const H = require('./_evharness').boot('ujexp091');
const D = H.D;
const ADMIN = H.sess(H.user('e9_admin', 'admin', {}));
const OPS = H.sess(H.user('e9_ops', 'operations', { employee: 'EMP-E9' }));
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const S = (r) => r.status + ' ' + String(r.body || '').slice(0, 160).replace(/\n/g, ' ');

H.ins('operations', { code: 'OP-E9', truck: 'TR-E9', driver: null, status: 'جاري التنفيذ', start_date: '2026-12-30', c_rate: 9000, s_rate: 7000, c_cur: 'EGP', s_cur: 'EGP', created_at: D.now() });
H.ins('custody', { operation: 'OP-E9', side: 'العميل فقط', amount: 1000, review: 'معتمدة', void: 'لا', created_at: D.now() });
H.ins('expenses', { code: 'EX-E9-1', date: '2026-12-30', category: 'كارتة الطريق', amount: 600, bearer: 'على الشركة', status: 'معتمد', operation: 'OP-E9', requested_by: 'ops1', created_at: D.now() });
H.ins('expenses', { code: 'EX-E9-2', date: '2026-12-30', category: 'بوابات', amount: 200, bearer: 'على الشركة', status: 'بانتظار الاعتماد', operation: 'OP-E9', requested_by: 'ops1', created_at: D.now() });
try { D.bump(); } catch (e) {}

(async () => {
  const r = await H.call('GET', '/api/operations/OP-E9/custody-recon', { cookie: OPS });
  ok(r.status === 200, 'المسار بيرد ٢٠٠ للتشغيل', S(r));
  const j = r.json || {};
  ok(j.custody && Number(j.custody.total) === 1000, 'العهدة = ١٠٠٠', JSON.stringify(j.custody));
  ok(j.spent && Number(j.spent.approved) === 600, 'المصروف المعتمد = ٦٠٠', JSON.stringify(j.spent));
  ok(j.spent && Number(j.spent.pending) === 200, 'المصروف المنتظر = ٢٠٠ (مش داخل الفرق)', JSON.stringify(j.spent));
  ok(Number(j.diff) === 400, 'الفرق = ٤٠٠ (١٠٠٠ − ٦٠٠)', String(j.diff));
  ok(/باقي/.test(String(j.state || '')), 'الحالة بتقول «باقي عهدة مش مصروفة»', String(j.state));
  ok(j.by_category && Number(j.by_category['كارتة الطريق']) === 600, 'التفصيل حسب البند موجود', JSON.stringify(j.by_category));

  const anon = await H.call('GET', '/api/operations/OP-E9/custody-recon', {});
  ok(anon.status === 401 || anon.status === 403, 'من غير جلسة مرفوض', String(anon.status));

  // مصروف أكتر من العهدة
  H.ins('expenses', { code: 'EX-E9-3', date: '2026-12-31', category: 'موازين', amount: 900, bearer: 'على الشركة', status: 'معتمد', operation: 'OP-E9', requested_by: 'ops1', created_at: D.now() });
  try { D.bump(); } catch (e) {}
  const r2 = await H.call('GET', '/api/operations/OP-E9/custody-recon', { cookie: ADMIN });
  ok(Number(r2.json && r2.json.diff) === -500 && /أكتر/.test(String(r2.json && r2.json.state)), 'مصروف ١٥٠٠ مقابل عهدة ١٠٠٠ = −٥٠٠ وحالة «مصروف أكتر»', JSON.stringify({ d: r2.json && r2.json.diff, s: r2.json && r2.json.state }));

  // الشاشة: البانل متوصل في صفحة النقلة (tripExpensesBox) وبيقرا نفس المسار
  const fs = require('node:fs'), path = require('node:path');
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const seg = APP.slice(APP.indexOf('function tripExpensesBox('), APP.indexOf('function tripExpensesBox(') + 9000);
  ok(seg.indexOf("'/custody-recon'") > 0, 'البانل بينادي مسار custody-recon', '');
  ok(/العهدة مقابل المصروف الفعلي/.test(seg), 'البانل عنوانه «العهدة مقابل المصروف الفعلي»', '');
  ok(/cr\.custody\.total/.test(seg) && /cr\.spent\.approved/.test(seg) && /cr\.diff/.test(seg), 'البانل بيعرض العهدة والمعتمد والفرق', '');

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
