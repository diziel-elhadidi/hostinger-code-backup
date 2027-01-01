'use strict';
// ============================================================================
// CLIENT-WALLET-PAY-TRIP — دفع نقلة/فاتورة من رصيد المحفظة
//
//   - المبلغ بيتحسب على السيرفر: المتبقي على الفاتورة، مش رقم من العميل.
//   - ماينفعش يدفع أكتر من المتبقي ولا أكتر من المتاح في المحفظة.
//   - فاتورة عميل تاني ⇒ ٤٠٣ · فاتورة مش موجودة ⇒ ٤٠٤ · مسددة ⇒ ٤٠٠.
//   - مفتاح تكرار إجباري: نفس المفتاح تاني = نفس الدفعة (مش خصم تاني).
//   - رصيد صفر ⇒ مفيش دفع، ولو الحد الائتماني كبير (ديزل مش بتموّل).
//   - كل دفعة بتسجل حركة خروج مربوطة بالفاتورة + صف في invoice_payments.
//
// التشغيل: node test/client-wallet-pay-trip.test.js
// ============================================================================
const H = require('./_wallet');
H.setup('paytrip');
const D = require('../db');
const PO = require('../portal');
const INV = require('../invoices');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [
    ['a', 'PT-PAY-A', 'portal', 'pay-a'],
    ['b', 'PT-PAY-B', 'portal', 'pay-b'],
  ]);
  const call = caller(PO);
  const t = D.now();
  const inv = (no, party, op, total) => D.db.prepare('INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,currency,subtotal,vat_rate,vat_amount,total,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(no, op, party, 'طرف ' + party, t.slice(0, 10), 'جنيه', total, 0, 0, total, 'صادرة', t);
  const credit = (party, amount, state) => D.db.prepare('INSERT INTO client_credits(party_code,currency,amount,remaining,refund_state,source,at,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(party, 'جنيه', amount, state === 'رد مطلوب' ? 0 : amount, state || 'رصيد', 'شحن محفظة', t, t);

  inv('INV-PAY-1', 'PT-PAY-A', 'OP-PAY-1', 1000);
  inv('INV-PAY-2', 'PT-PAY-B', 'OP-PAY-2', 500);
  credit('PT-PAY-A', 600);
  credit('PT-PAY-B', 500);

  console.log('== ١) مدخلات ناقصة ==');
  ok('بلا مفتاح تكرار ⇒ ٤٠٠', (await call(['portal', 'wallet', 'pay-trip'], 'POST', U.a, { invoice_no: 'INV-PAY-1' })).status === 400);
  ok('بلا فاتورة ولا نقلة ⇒ ٤٠٠', (await call(['portal', 'wallet', 'pay-trip'], 'POST', U.a, { idem: 'x1' })).status === 400);
  ok('فاتورة مش موجودة ⇒ ٤٠٤', (await call(['portal', 'wallet', 'pay-trip'], 'POST', U.a, { idem: 'x2', invoice_no: 'INV-NOPE' })).status === 404);
  ok('فاتورة عميل تاني ⇒ ٤٠٣', (await call(['portal', 'wallet', 'pay-trip'], 'POST', U.a, { idem: 'x3', invoice_no: 'INV-PAY-2' })).status === 403);

  console.log('== ٢) حدود المبلغ ==');
  const over = await call(['portal', 'wallet', 'pay-trip'], 'POST', U.a, { idem: 'x4', invoice_no: 'INV-PAY-1', amount: 1200 });
  ok('أكتر من المتاح ⇒ ٤٠٠', over.status === 400, JSON.stringify(over.error));
  const big = await call(['portal', 'wallet', 'pay-trip'], 'POST', U.a, { idem: 'x5', invoice_no: 'INV-PAY-1', amount: 600 });
  ok('٦٠٠ مسموح (داخل المتاح والمتبقي)', big.status === 200 && big.payload.paid === 600, JSON.stringify(big.payload || big.error));

  console.log('== ٣) الخصم اتسجل في المكانين ==');
  ok('المتاح بقى صفر', (await call(['portal', 'wallet'], 'GET', U.a)).payload.available === 0);
  ok('المتبقي على الفاتورة ٤٠٠', INV.outstandingOf(D.db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get('INV-PAY-1')) === 400);
  const pays = D.db.prepare('SELECT amount,method FROM invoice_payments WHERE invoice_no=?').all('INV-PAY-1');
  ok('صف دفعة واحد بطريقة «رصيد دائن»', pays.length === 1 && pays[0].amount === 600 && pays[0].method === 'رصيد دائن', JSON.stringify(pays));
  const mv = D.db.prepare("SELECT amount,invoice_no,direction FROM wallet_moves WHERE party_code=? AND kind='دفع من المحفظة'").all('PT-PAY-A');
  ok('حركة خروج مربوطة بالفاتورة', mv.length === 1 && mv[0].amount === 600 && mv[0].invoice_no === 'INV-PAY-1' && mv[0].direction === 'out', JSON.stringify(mv));

  console.log('== ٤) مفتاح التكرار ==');
  const dup = await call(['portal', 'wallet', 'pay-trip'], 'POST', U.a, { idem: 'x5', invoice_no: 'INV-PAY-1', amount: 600 });
  ok('نفس المفتاح ⇒ duplicate مش خصم تاني', dup.status === 200 && dup.payload.duplicate === true, JSON.stringify(dup.payload || dup.error));
  ok('والدفعات لسه صف واحد', D.db.prepare('SELECT COUNT(*) c FROM invoice_payments WHERE invoice_no=?').get('INV-PAY-1').c === 1);

  console.log('== ٥) رصيد صفر: مفيش دفع حتى بحد ائتمان ==');
  D.db.prepare('UPDATE parties SET credit_limit=? WHERE code=?').run(100000, 'PT-PAY-A');
  const empty = await call(['portal', 'wallet', 'pay-trip'], 'POST', U.a, { idem: 'x6', invoice_no: 'INV-PAY-1' });
  ok('رصيد صفر ⇒ ٤٠٠ WALLET_EMPTY', empty.status === 400 && empty.code === 'WALLET_EMPTY', JSON.stringify({ s: empty.status, c: empty.code, e: empty.error }));

  console.log('== ٦) الدفع بالنقلة بدل رقم الفاتورة ==');
  credit('PT-PAY-A', 400);
  const byOp = await call(['portal', 'wallet', 'pay-trip'], 'POST', U.a, { idem: 'x7', op_code: 'OP-PAY-1' });
  ok('دفع بالمتبقي كامل ٤٠٠', byOp.status === 200 && byOp.payload.paid === 400, JSON.stringify(byOp.payload || byOp.error));
  const paid = await call(['portal', 'wallet', 'pay-trip'], 'POST', U.a, { idem: 'x8', invoice_no: 'INV-PAY-1' });
  ok('فاتورة مسددة ⇒ ٤٠٠', paid.status === 400, JSON.stringify(paid.error));
  ok('نقلة بلا فاتورة ⇒ ٤٠٤', (await call(['portal', 'wallet', 'pay-trip'], 'POST', U.a, { idem: 'x9', op_code: 'OP-NONE' })).status === 404);

  console.log('== ٧) التدقيق ==');
  const acts = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='wallet_pay_trip'").get().c;
  ok('تدقيق لكل دفعة (٢)', acts === 2, acts);

  done('CLIENT-WALLET-PAY-TRIP');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
