'use strict';
// MONEY-EDIT-REASON-NOT-A-GATE — السبب للتتبع مش للمنع (١ يناير ٢٠٢٧، أمر main)
//   العيب: تعديل مبلغ بعد الإصدار/التحصيل كان بيترفض ٤٠٠ «محتاج سبب مكتوب» — واللي المفروض يعدّل
//   (المحاسب المسؤول / moneyboss) هو اللي كان بيتقفل عليه، فالليدج يقف.
//   الإصلاح: التعديل بيمشي، والسبب (X-Edit-Reason) بيتكتب في السجل. تعديل من غير سبب بيمشي ومابيتكتبش
//   سطر سبب — مش بنخترع سبب.
//   الضابط السالب: تعديل من غير سبب ⇒ مفيش سطر 'op_price_edit' جديد.
// node test/MONEY-EDIT-REASON-NOT-A-GATE.test.js
const H = require('./_evharness').boot('editreason');
const D = H.D;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const reasonRows = () => Number(D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='op_price_edit'").get().c);

(async () => {
try {
  H.ins('parties', { code: 'ER-CO', name: 'عميل تعديل', type: 'عميل', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 5000000 });
  H.ins('offers', { code: 'OF-ER', client: 'ER-CO', date: '2027-01-01', client_price: 10000, currency: 'EGP', c_cur: 'EGP', status: 'مقبول', tons: 3, calc: 'بالوزن (طن)', unit: 'طن', cargo: 'بضائع' });
  H.ins('operations', { code: 'OP-ER', offer: 'OF-ER', client: 'ER-CO', status: 'جاري التنفيذ', start_date: '2027-01-01', c_cur: 'EGP', client_price: 10000, c_rate: 10000, qty_plan: 1, tons: 3 });
  // moneyBoss = أدمن أو محاسب مسؤول (lead) — scope.js:208
  const uid = H.user('er_boss', 'admin');
  const ck = H.sess(uid);
  // بعد أول دفعة التعديل للمصرّح لهم في pay_gate_mode_authorized (قرار ٢٦ ديسمبر)
  try { D.setSetting('pay_gate_mode_authorized', JSON.stringify([uid])); } catch (e) { console.log('authz set: ' + e.message); }
  D.bump();

  // ---------- ١) تعديل مبلغ بعد التسليم + سبب ⇒ يعدّي والسبب في السجل ----------
  const before = reasonRows();
  const r1 = await H.call('PUT', '/api/operations/OP-ER', { cookie: ck, body: { c_rate: 10500, price_override: 'تصحيح سعر بعد مراجعة الفاتورة' } });
  ok(r1.status === 200, '١) المحاسب المسؤول يعدّل السعر قبل أول دفعة + سبب ⇒ ٢٠٠', r1.status + ' · ' + String(r1.body).slice(0, 160));
  const row1 = D.db.prepare('SELECT c_rate FROM operations WHERE code=?').get('OP-ER');
  ok(row1 && Number(row1.c_rate) === 10500, '٢) المبلغ اتغيّر فعلًا في القاعدة', row1 && row1.c_rate);
  ok(reasonRows() === before + 1, '٣) السبب اتسجل في سطر تعديل', reasonRows() + ' مقابل ' + before);
  const last = D.db.prepare("SELECT detail FROM audit WHERE action='op_price_edit' ORDER BY id DESC LIMIT 1").get();
  ok(!!last && /مراجعة الفاتورة/.test(String(last.detail)), '٤) السطر فيه نص السبب', last && String(last.detail).slice(0, 120));

  // ---------- ٢) الضابط السالب: تعديل من غير سبب ⇒ يعدّي ومفيش سطر سبب مخترع ----------
  const before2 = reasonRows();
  const r2 = await H.call('PUT', '/api/operations/OP-ER', { cookie: ck, body: { c_rate: 10800 } });
  ok(r2.status === 200, '٥) تعديل قبل الدفعة من غير سبب بيمشي (السبب للتتبع مش للمنع)', r2.status + ' · ' + String(r2.body).slice(0, 160));
  ok(reasonRows() === before2, '٦) مفيش سطر سبب جديد لما مفيش سبب (مفيش اختراع)', reasonRows() + ' مقابل ' + before2);

  // ---------- ٣) بعد أول دفعة: السبب إجباري (ده اللي بيغيّر الدفتر فعلًا) ----------
  H.ins('bol_payments', { operation: 'OP-ER', amount: 1000, cur: 'EGP', paid_at: '2027-01-02T10:00:00Z', status: 'مدفوعة', ref: 'ER-PAY-1', created_by: 'er_boss', created_at: D.now() });
  D.bump();
  const before3 = reasonRows();
  const r3 = await H.call('PUT', '/api/operations/OP-ER', { cookie: ck, body: { c_rate: 11000 } });
  ok(r3.status === 400, '٧) بعد أول دفعة من غير سبب ⇒ ٤٠٠ (التعديل بيغيّر دفتر)', r3.status + ' · ' + String(r3.body).slice(0, 140));
  ok(reasonRows() === before3, '٨) ومفيش تعديل اتسجل (اتمنع قبل الكتابة)', reasonRows() + ' مقابل ' + before3);
  const r4 = await H.call('PUT', '/api/operations/OP-ER', { cookie: ck, body: { c_rate: 11000, price_override: 'تسوية مع العميل بعد التحصيل' } });
  ok(r4.status === 200, '٩) وبسبب ⇒ ٢٠٠', r4.status + ' · ' + String(r4.body).slice(0, 140));
} catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
H.done();
process.exit(fail ? 1 : 0);
})();
