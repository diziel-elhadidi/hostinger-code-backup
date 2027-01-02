'use strict';
// ============================================================================
// EXPENSE-EDIT-500-0102 — ٢ يناير ٢٠٢٧
//   أي تعديل مصروف على برود كان بيرجع ٥٠٠ من غير كتابة:
//   server.js كان `const patch = {}` وبعدين بلوك المصروفات بيعمل `patch = _el2.patch`
//   ⇒ TypeError: Assignment to constant variable.
//   التيست: إيجابي (٢٠٠ + المبلغ بيتغير فعلًا) وسالب (مبلغ مش صالح ⇒ ٤٠٠ مش ٥٠٠).
//
//   node test/EXPENSE-EDIT-500-0102.test.js
// ============================================================================
const H = require('./_evharness').boot('expenseedit500');
const D = H.D;
const now = D.now();

let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const S = (r) => r.status + ' ' + String((r && r.body) || '').slice(0, 140);

H.ins('employees', { code: 'EMP-EX', name: 'محاسب', role: 'محاسب', status: 'نشط', created_at: now });
H.ins('expenses', { code: 'EX-500', date: '2027-01-02', category: 'بوابات', amount: 600, bearer: 'على الشركة', status: 'بانتظار الاعتماد', details: 'بوابات طريق', created_at: now, created_by: 'qa.admin' });
const ADMIN = H.sess(H.user('qa.admin', 'admin'));

(async () => {
  // ---------- ١) الإيجابي: تعديل مبلغ ⇒ ٢٠٠ والمبلغ بيتكتب ----------
  const c1 = await H.call('PUT', '/api/expenses/EX-500', { cookie: ADMIN, body: { amount: 620, details: "بوابات طريق" } });
  ok('١) تعديل مبلغ المصروف ⇒ ٢٠٠ (كان ٥٠٠ Assignment to constant variable)', c1.status === 200, S(c1));
  try { D.bump(); } catch (e) { }
  const r1 = D.db.prepare('SELECT amount FROM expenses WHERE code=?').get('EX-500');
  ok('١) المبلغ اتغير فعلًا ٦٠٠ ⇒ ٦٢٠', Number(r1.amount) === 620, r1.amount);

  // ---------- ٢) السالب: مبلغ سالب ⇒ ٤٠٠ (مش ٥٠٠) ----------
  const c2 = await H.call('PUT', '/api/expenses/EX-500', { cookie: ADMIN, body: { amount: -100, details: 'بوابات طريق' } });
  ok('٢) مبلغ سالب ⇒ ٤٠٠ (رفض مفهوم، مش ٥٠٠)', c2.status === 400, S(c2));
  try { D.bump(); } catch (e) { }
  const r2 = D.db.prepare('SELECT amount FROM expenses WHERE code=?').get('EX-500');
  ok('٢) المبلغ ما اتغيّرش (٦٢٠)', Number(r2.amount) === 620, r2.amount);

  // ---------- ٣) السالب: مبلغ مش رقم ⇒ ٤٠٠ (مش ٥٠٠) ----------
  const c3 = await H.call('PUT', '/api/expenses/EX-500', { cookie: ADMIN, body: { amount: 'مش رقم', details: 'بوابات طريق' } });
  ok('٣) مبلغ مش رقم ⇒ ٤٠٠ (مش ٥٠٠)', c3.status === 400, S(c3));
  try { D.bump(); } catch (e) { }
  const r3 = D.db.prepare('SELECT amount FROM expenses WHERE code=?').get('EX-500');
  ok('٣) المبلغ ما اتغيّرش (٦٢٠)', Number(r3.amount) === 620, r3.amount);

  // ---------- ٤) تعديل بند تاني (مش مبلغ) لسه شغال ----------
  const c4 = await H.call('PUT', '/api/expenses/EX-500', { cookie: ADMIN, body: { details: 'بوابات طريق — مصحح' } });
  ok('٤) تعديل البيان بس ⇒ ٢٠٠', c4.status === 200, S(c4));
  try { D.bump(); } catch (e) { }
  const r4 = D.db.prepare('SELECT details FROM expenses WHERE code=?').get('EX-500');
  ok('٤) البيان اتكتب', String(r4.details || '').indexOf('مصحح') >= 0, r4.details);

  console.log('\nEXPENSE-EDIT-500-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
  try { H.done && H.done(); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
