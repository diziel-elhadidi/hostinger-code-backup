'use strict';
// CANCEL-REVERSES-WALLET — إلغاء نقلة مدفوعة من المحفظة يرجّع الرصيد بالظبط (١ يناير ٢٠٢٧، أمر main)
//   العيب: العميل دفع من محفظته، النقلة اتلغت، والفلوس فضلت منفذة (wallet_moves 'out' حية ومفيش عكس).
//   الإصلاح: حركة عكسية (in) بنفس المبلغ + الأصل يتعلّم reversed + إشارة للحركة العكسية + الرصيد يرجع.
//   الفحص بيفشل بالإدخال: خلي reverseMove مايعملش الحركة العكسية ⇒ الرصيد مايرجعش.
// node test/CANCEL-REVERSES-WALLET.test.js
const H = require('./_evharness').boot('cancrev');
const D = H.D;
const W = require('../clientwallet');
const INV = require('../invoices');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };

(async () => {
try {
  H.ins('parties', { code: 'CR-CO', name: 'عميل محفظة', type: 'عميل', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_limit: 5000000 });
  H.ins('offers', { code: 'OF-CR', client: 'CR-CO', date: '2027-01-01', client_price: 10000, currency: 'EGP', c_cur: 'EGP', status: 'مقبول', tons: 3, calc: 'بالوزن (طن)', unit: 'طن', cargo: 'بضائع' });
  H.ins('operations', { code: 'OP-CR', offer: 'OF-CR', client: 'CR-CO', status: 'جاري التنفيذ', start_date: '2027-01-01', c_cur: 'EGP', client_price: 10000, c_rate: 10000, qty_plan: 1, tons: 3 });
  H.ins('invoices', { op_code: 'OP-CR', party_code: 'CR-CO', invoice_no: 'INV-CR-1', status: 'صادرة', total: 10000, subtotal: 8772, currency: W.CUR, issue_date: '2027-01-01', created_at: D.now() });
  const u = { username: 'cr_acc', name: 'محاسب', role: 'accountant' };
  // رصيد محفظة ٥٠٠٠
  INV.addCredit({ party: 'CR-CO', cur: W.CUR, amount: 5000, source: 'شحن محفظة', ref: 'TOPUP-CR', user: u, spendable: true });
  D.bump();
  const before = W.balance('CR-CO').available;
  ok(Number(before) === 5000, '١) الرصيد الابتدائي ٥٠٠٠', before);

  // دفع ٣٠٠٠ من المحفظة على النقلة
  const pay = W.payTrip(u, 'CR-CO', { invoice_no: 'INV-CR-1', amount: 3000, idem: 'cr-pay-1' });
  D.bump();
  const afterPay = W.balance('CR-CO').available;
  ok(pay && pay.ok && Number(afterPay) === 2000, '٢) بعد الدفع: الرصيد ٢٠٠٠', JSON.stringify({ pay, afterPay }));
  const mv = D.db.prepare("SELECT * FROM wallet_moves WHERE op_code='OP-CR' AND direction='out'").get();
  ok(!!mv && Number(mv.amount) === 3000, '٣) حركة خروج ٣٠٠٠ مسجلة', JSON.stringify(mv && { id: mv.id, amount: mv.amount }));

  // إلغاء النقلة (مسار الإنتاج)
  const ck = H.sess(H.user('cr_admin', 'admin'));
  const r = await H.call('PUT', '/api/operations/OP-CR', { cookie: ck, body: { status: 'ملغاة', cancel_reason: 'إلغاء من العميل — فحص' } });
  ok(r.status === 200, '٤) إلغاء النقلة عدّى ٢٠٠', r.status + ' · ' + String(r.body).slice(0, 140));
  D.bump();

  // ---------- الرصيد رجع بالظبط ----------
  const afterCancel = W.balance('CR-CO').available;
  ok(Number(afterCancel) === 5000, '٥) بعد الإلغاء: الرصيد رجع ٥٠٠٠ بالظبط', afterCancel);
  const orig = D.db.prepare('SELECT * FROM wallet_moves WHERE id=?').get(mv.id);
  ok(Number(orig.reversed) === 1 && !!orig.reversed_by, '٦) الحركة الأصلية معلّمة reversed مع إشارة للحركة العكسية', JSON.stringify({ reversed: orig.reversed, by: orig.reversed_by }));
  const comp = D.db.prepare('SELECT * FROM wallet_moves WHERE id=?').get(Number(orig.reversed_by));
  ok(!!comp && comp.direction === 'in' && Number(comp.amount) === 3000, '٧) الحركة العكسية (in) بنفس المبلغ موجودة', JSON.stringify(comp && { id: comp.id, dir: comp.direction, amount: comp.amount }));
  const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='wallet_reverse'").get();
  ok(Number(aud.c) >= 1, '٨) العكس مسجّل في التدقيق', aud && aud.c);
} catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
H.done();
process.exit(fail ? 1 : 0);
})();
