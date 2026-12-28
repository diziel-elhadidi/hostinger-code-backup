// UJ-INV-ADMIN-INS — وعاء الإداري في الفاتورة = (الريت + قسط التأمين) زي pricelayer:488
// قرار محمد ٢٥ ديسمبر: «الإداري = ٣٪ × (السعر + التأمين)» · قرار ٢١ ديسمبر: القسط مدفون في إجمالي النقل (مفيش سطر منفصل)
const H = require('./_evharness').boot('ujv-inv-admin-ins');
const assert = require('assert');
function seed(sfx, ins) {
  H.ins('parties', { code: 'CL-' + sfx, name: 'عميل ' + sfx, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-' + sfx, client: 'CL-' + sfx, client_name: 'عميل ' + sfx, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 60381, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP' });
  const op = { code: 'OP-' + sfx, offer: 'OF-' + sfx, client: 'CL-' + sfx, status: 'تم التسليم', approval: 'معتمد', c_rate: 60381, qty: 1, calc: 'مقطوع', c_vat: 'نعم' };
  if (ins) { op.ins_price = 1500; op.ins_cost = 1200; }
  H.ins('operations', op);
  if (H.D.bump) H.D.bump();
}
function issue(sfx) {
  const IV = require('../invoices');
  IV.createFromOp({ opCode: 'OP-' + sfx, user: 'tester' });
  const inv = H.db.prepare("SELECT subtotal, vat_amount, total, invoice_no FROM invoices WHERE op_code=?").get('OP-' + sfx);
  const lines = H.db.prepare('SELECT description, line_total FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(inv.invoice_no);
  // نفس حساب بوابة الفاتورة (invoices.js:605-614): splitPrice(الريت + القسط, ...) مقابل الإجمالي قبل الضريبة
  const PL = require('../pricelayer');
  const opRow = H.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-' + sfx);
  const _price = Number(opRow.c_rate || 0) * (Number(opRow.qty) || 1) + PL.premiumOf(opRow);   // c_rate×qty = client_price في الحالة دي
  const sp = PL.splitPrice(_price, String(opRow.case_key || 'single'), Number(opRow.supplier_price) || 0, 0, null, { passThrough: 0 });
  const diff = Math.round((sp.invoice - Number(inv.subtotal)) * 100) / 100;
  const adminLine = lines.find((l) => /رسوم إدارية/.test(l.description));
  return { inv, lines, diff, admin: adminLine ? Number(adminLine.line_total) : 0 };
}
// ١) نقلة بتأمين: الوعاء = 60381 + 1500 = 61881 ⇒ إداري 3% = 1856.43 · إجمالي قبل الضريبة 63737.43 · ضريبة 8923.24 · إجمالي 72660.67
seed('INS', true);
const a = issue('INS');
assert.strictEqual(a.admin, 1856.43, 'admin على (ريت+تأمين) = 1856.43 — الفعلي ' + a.admin);
assert.strictEqual(Number(a.inv.subtotal), 63737.43, 'subtotal 63737.43 — الفعلي ' + a.inv.subtotal);
assert.strictEqual(Number(a.inv.vat_amount), 8923.24, 'vat 8923.24 — الفعلي ' + a.inv.vat_amount);
assert.strictEqual(Number(a.inv.total), 72660.67, 'total 72660.67 — الفعلي ' + a.inv.total);
assert.strictEqual(a.diff, 0, 'invoice_pricelayer_check diff = 0 — الفعلي ' + a.diff);
assert.strictEqual(a.lines.filter((l) => /تأمين/.test(l.description)).length, 0, 'مفيش سطر تأمين منفصل (قرار ٢١ ديسمبر)');
// ٢) نفس النقلة من غير تأمين: الأرقام زي ما هي بالحرف
seed('NOINS', false);
const b = issue('NOINS');
assert.strictEqual(b.admin, 1811.43, 'admin 1811.43 — الفعلي ' + b.admin);
assert.strictEqual(Number(b.inv.subtotal), 62192.43, 'subtotal 62192.43 — الفعلي ' + b.inv.subtotal);
assert.strictEqual(Number(b.inv.total), 70899.37, 'total 70899.37 — الفعلي ' + b.inv.total);
assert.strictEqual(b.diff, 0, 'check diff = 0 من غير تأمين — الفعلي ' + b.diff);
console.log('UJ-INV-ADMIN-INS PASS', JSON.stringify({ withIns: { admin: a.admin, subtotal: Number(a.inv.subtotal), total: Number(a.inv.total), diff: a.diff }, noIns: { admin: b.admin, subtotal: Number(b.inv.subtotal), total: Number(b.inv.total), diff: b.diff } }));
H.done();
