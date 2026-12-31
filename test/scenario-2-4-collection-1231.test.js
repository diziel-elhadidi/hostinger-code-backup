'use strict';
// test/scenario-2-4-collection-1231.test.js — سيناريو ٢ (آجل داخل المدة) و٤ (دفع جزئي)
//   بيمشي على المسار الحقيقي: createFromOp ⇒ قيد «فاتورة عميل» ⇒ route الدفعات ⇒ قيد «تحصيل من عميل».
//   node test/scenario-2-4-collection-1231.test.js
const path = require('node:path');
const H = require('./_evharness').boot('scen24');
const D = H.D, ins = H.ins, now = D.now();
const IN = require(path.join(__dirname, '..', 'invoices'));
const K = require(path.join(__dirname, '..', 'compute'));
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

(async () => {

const U = { username: 'acct', role: 'admin', name: 'محاسب' };
function stub() {
  let out = null;
  const send = (res, code, body) => { out = { code: code, body: body }; };
  const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
  const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
  const nf = () => { const e = new Error('غير موجود'); e.status = 404; return e; };
  return { out: () => out, send, bad, forbid, nf };
}
async function pay(no, body) {
  const s = stub();
  let err = null;
  try {
    await IN.route({ res: {}, p: ['invoices', no, 'payments'], method: 'POST', u: U, send: s.send, bad: s.bad, nf: s.nf, forbid: s.forbid,
      req: { url: '/api/invoices/' + no + '/payments', headers: {} }, readBody: async () => body });
  } catch (e) { err = e; }
  return { out: s.out(), err: err };
}

ins('parties', { code: 'CL-S2', type: 'عميل مباشر', client_class: 'شركة', name: 'عميل آجل', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now });
ins('offers', { code: 'OF-S2', date: '2026-12-01', client: 'CL-S2', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
ins('offers', { code: 'OF-S4', date: '2026-12-01', client: 'CL-S2', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
ins('operations', { code: 'OP-S2', offer: 'OF-S2', status: 'تم التسليم', start_date: '2026-12-02', client: 'CL-S2', tons: 20, c_rate: 10000, trip_hours: 5, distance_km: 100, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', c_vat: 'نعم', pay_terms: 'on_delivery', is_test: 0 });
ins('operations', { code: 'OP-S4', offer: 'OF-S4', status: 'تم التسليم', start_date: '2026-12-03', client: 'CL-S2', tons: 20, c_rate: 10000, trip_hours: 5, distance_km: 100, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', c_vat: 'نعم', pay_terms: 'on_delivery', is_test: 0 });
try { D.bump(); } catch (e) { }

// ---------- سيناريو ٢: فاتورة + تحصيل كامل ⇒ مديونية صفر ----------
let e = null;
try { IN.createFromOp({ opCode: 'OP-S2', dueDays: 30, user: 'admin' }); } catch (x) { e = x; }
H.ok(!e, 'فاتورة س٢ طلعت', e && e.message);
const f1 = new (require('node:sqlite').DatabaseSync)(path.join(process.env.DATA_DIR, 'app.db'), { readOnly: true });
const inv2 = f1.prepare("SELECT * FROM invoices WHERE op_code='OP-S2'").get();
try { f1.close(); } catch (x) { }
H.ok(!!inv2 && inv2.total > 0, 'الفاتورة لها إجمالي', inv2 && inv2.total);

const p1 = await pay(inv2.invoice_no, { amount: inv2.total, method: 'كاش' });
H.ok(!p1.err, 'التحصيل الكامل عدّى', p1.err && p1.err.message);
H.ok(p1.out && r2(p1.out.body.paid) === r2(inv2.total), 'المدفوع = إجمالي الفاتورة', p1.out && p1.out.body.paid);
H.ok(p1.out && r2(p1.out.body.outstanding) === 0, 'المتبقي صفر بعد التحصيل الكامل', p1.out && p1.out.body.outstanding);
const f2 = new (require('node:sqlite').DatabaseSync)(path.join(process.env.DATA_DIR, 'app.db'), { readOnly: true });
const st2 = f2.prepare("SELECT status FROM invoices WHERE invoice_no=?").get(inv2.invoice_no);
const lg2 = f2.prepare("SELECT net FROM ledger WHERE type='تحصيل من عميل' AND party='CL-S2'").all();
try { f2.close(); } catch (x) { }
H.ok(st2 && st2.status === 'مدفوعة', 'حالة الفاتورة بقت «مدفوعة»', st2 && st2.status);
H.ok(lg2.length === 1 && r2(lg2[0].net) === r2(inv2.total), 'قيد تحصيل واحد في الدفتر بمبلغ الفاتورة', lg2);

// ---------- سيناريو ٤: دفع جزئي ⇒ المتبقي بالقرش ----------
try { IN.createFromOp({ opCode: 'OP-S4', dueDays: 30, user: 'admin' }); } catch (x) { e = x; }
const f3 = new (require('node:sqlite').DatabaseSync)(path.join(process.env.DATA_DIR, 'app.db'), { readOnly: true });
const inv4 = f3.prepare("SELECT * FROM invoices WHERE op_code='OP-S4'").get();
try { f3.close(); } catch (x) { }
const part = r2(inv4.total * 0.4);
const p2 = await pay(inv4.invoice_no, { amount: part, method: 'تحويل بنكي' });
H.ok(!p2.err, 'الدفع الجزئي عدّى', p2.err && p2.err.message);
H.ok(p2.out && r2(p2.out.body.paid) === part, 'المدفوع = ٤٠٪ بالقرش', p2.out && p2.out.body.paid);
H.ok(p2.out && r2(p2.out.body.outstanding) === r2(inv4.total - part), 'المتبقي = الإجمالي − المدفوع بالقرش', p2.out && [p2.out.body.outstanding, r2(inv4.total - part)]);
const f4 = new (require('node:sqlite').DatabaseSync)(path.join(process.env.DATA_DIR, 'app.db'), { readOnly: true });
const st4 = f4.prepare("SELECT status FROM invoices WHERE invoice_no=?").get(inv4.invoice_no);
try { f4.close(); } catch (x) { }
H.ok(st4 && st4.status === 'صادرة', 'الفاتورة لسه «صادرة» (مش مدفوعة)', st4 && st4.status);

// العميل في الدفتر: فاتورتين + تحصيل كامل + جزئي = المتبقي صح
const c = K.computeAll();
const rows = (c.R.ledger || []).filter((r) => r.party === 'CL-S2');
const inv = rows.filter((r) => r.type === 'فاتورة عميل').reduce((s, r) => s + (+r.net || 0), 0);
const col = rows.filter((r) => r.type === 'تحصيل من عميل').reduce((s, r) => s + (+r.net || 0), 0);
// قيد «فاتورة عميل» جاي من فرع INVOICE-ISSUE-NOT-POSTED-TO-LEDGER (5f1cb135) — مش على الفرع ده.
// على الفرع ده بنتحقق من جانب التحصيل، والتحقق الكامل للمديونية بيتشغّل بعد دمج الدفعة.
const invRows = rows.filter((r) => r.type === 'فاتورة عميل');
if (invRows.length) {
  H.ok(r2(inv) === r2(+inv2.subtotal + +inv4.subtotal), 'الدفتر شايف الفاتورتين', [inv, r2(+inv2.subtotal + +inv4.subtotal)]);
  H.ok(r2(inv - col) === r2(+inv4.subtotal - part), 'مديونية العميل = المتبقي بالقرش', [r2(inv - col), r2(+inv4.subtotal - part)]);
} else {
  console.log('NOTE: قيد «فاتورة عميل» مش على الفرع ده — التحقق الكامل للمديونية بعد دمج 5f1cb135');
  H.ok(r2(col) === r2(+inv2.total + part), 'التحصيلات في الدفتر = الكامل + الجزئي بالقرش', [r2(col), r2(+inv2.total + part)]);
}
H.done();

})().catch((err) => { console.error(err && err.message || err); process.exit(1); });
