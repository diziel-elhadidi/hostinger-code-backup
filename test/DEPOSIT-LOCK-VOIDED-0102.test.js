'use strict';
// ============================================================================
// DEPOSIT-LOCK-VOIDED-0102 — ٢ يناير ٢٠٢٧
//   قفل سعر النقلة كان بيعدّ **أي صف** في deposit_receipts / bol_payments / invoice_payments —
//   حتى الملغي. فدفعة اتلغت (وقيدها اتقفل) كانت بتسيب النقلة مقفولة للأبد ⇒ مفيش تعديل سعر مورد ⇒
//   مفيش بوليصة (بوابة الطباعة بتطلب money.C).
//   القاعدة نفسها ما اتغيّرتش: أول دفعة **سارية** = قفل. اللي اتغيّر إن الملغي مابقاش دفعة.
// ============================================================================
const H = require('./_evharness').boot('deplock0102');
const D = H.D;
const TS = require('../tripsplit');
const now = D.now();

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const S = (r) => r.status + ' ' + String((r && r.body) || '').slice(0, 110);

H.ins('employees', { code: 'EMP-DL', name: 'سيلز', role: 'سيلز', status: 'نشط', created_at: now });
H.ins('operations', { code: 'OP-DL', client: 'CL-DL', truck: 'TRK-DL', status: 'جاري', start_date: '2027-01-02', c_cur: 'EGP', c_rate: 1000, s_rate: 1500, tons: 20, qty_plan: 20 });
const ADMIN = H.sess(H.user('qa.dl.admin', 'admin'));
const dep = (code, status, voidAt) => {
  try { D.db.prepare("INSERT INTO deposit_receipts(code, ledger_code, party, operation, currency, amount, method, received_at, status, void_at, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
    .run(code, 'LG-' + code, 'CL-DL', 'OP-DL', 'EGP', 5000, 'cash', '2027-01-02', status, voidAt || null, now); } catch (e) { console.log('DEP-ERR ' + e.message); }
};
const put = (val) => H.call('PUT', '/api/operations/OP-DL', { cookie: ADMIN, body: { s_rate: val, price_override: 'تصحيح نولون المورد بعد المراجعة' } });

(async () => {
  // ---------- ١) دفعة سارية ⇒ ٤٠٣ ----------
  dep('DEP-DL-1', 'صادرة', null);
  try { D.bump(); } catch (e) { }
  ok(TS.hasFirstPayment('OP-DL') === true, '٠) hasFirstPayment = true مع دفعة سارية');
  const c1 = await put(1800);
  ok(c1.status === 403, '١) دفعة سارية ⇒ تعديل السعر ٤٠٣', S(c1));

  // ---------- ٢) بعد الإلغاء ⇒ ٢٠٠ والسعر بيتكتب ----------
  D.db.prepare("UPDATE deposit_receipts SET status='ملغاة', void_at=?, void_reason='إلغاء اختبار' WHERE code='DEP-DL-1'").run(now);
  try { D.bump(); } catch (e) { }
  ok(TS.hasFirstPayment('OP-DL') === false, '٢) hasFirstPayment = false بعد إلغاء الدفعة');
  const c2 = await put(1540);
  ok(c2.status === 200, '٢ب) بعد الإلغاء ⇒ تعديل السعر ٢٠٠', S(c2));
  const r2 = D.db.prepare('SELECT s_rate FROM operations WHERE code=?').get('OP-DL');
  ok(Number(r2.s_rate) === 1540, '٢ج) السعر اتكتب فعلًا (١٥٤٠)', r2.s_rate);

  // ---------- ٣) دفعة سارية تانية ⇒ ٤٠٣ تاني ----------
  dep('DEP-DL-2', 'صادرة', null);
  try { D.bump(); } catch (e) { }
  const c3 = await put(2500);
  ok(c3.status === 403, '٣) دفعة سارية تانية ⇒ ٤٠٣ تاني', S(c3));

  // ---------- ٤) ضابط سالب: القاعدة نفسها شغالة (دفعة سارية بتمنع) ----------
  ok(TS.hasFirstPayment('OP-DL') === true, '٤) القاعدة نفسها ما اتشالتش: دفعة سارية = قفل');

  // ---------- ٥) دفعة بوليصة ملغية مش بتمنع ----------
  try { D.db.prepare("INSERT INTO bol_payments(bol_id, operation, amount, cur, paid_at, status, voided_at, created_by, created_at) VALUES(1,'OP-DL-2',100,'EGP','2027-01-02','مدفوعة',?,?,?)").run(now, 'qa', now); } catch (e) { console.log('BOL-ERR ' + e.message); }
  try { D.db.prepare("INSERT INTO bol_payments(bol_id, operation, amount, cur, paid_at, status, created_by, created_at) VALUES(2,'OP-DL-3',100,'EGP','2027-01-02','مدفوعة',?,?)").run('qa', now); } catch (e) { console.log('BOL-ERR2 ' + e.message); }
  try { D.bump(); } catch (e) { }
  ok(TS.hasFirstPayment('OP-DL-2') === false, '٥) دفعة بوليصة ملغية ⇒ مش قفل');
  ok(TS.hasFirstPayment('OP-DL-3') === true, '٥ب) دفعة بوليصة سارية ⇒ قفل');

  console.log('\nDEPOSIT-LOCK-VOIDED-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
  try { H.done && H.done(); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
