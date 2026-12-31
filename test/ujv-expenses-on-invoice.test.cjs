// ٣١ ديسمبر ٢٠٢٦ (موديل ١٠٣ · e4fc0ca4 · a711e2a4 · 98b5bb7b) — الأرقام اتغيّرت:
//   القديم: كنترول قبل الضريبة ٦٣٣٤٥ · الإجمالي ٧٢٢١٣٫٣٠ · الإداري ١٨٤٥ · مصروف ٢٠٠٠ ⇒ ٦٥٣٤٥ / ٩١٤٨٫٣٠ / ٧٤٤٩٣٫٣٠
//   الجديد: كنترول قبل الضريبة ٦١٥٠٠ · الإجمالي ٧٠١١٠ · الإداري ١٨٥٦٫٢٥ · مصروف ٢٠٠٠ ⇒ ٦٣٥٠٠ / ٨٨٩٠ / ٧٢٣٩٠
//   السبب: الإداري جوّه نصيب ديزل (مش سطر على الفاتورة) + الضريبة على سعر العميل الكامل.
// UJ-EXPENSES-ON-INVOICE — قرار محمد ٢٨ ديسمبر ٢٠٢٦ (285218500):
// «مصاريف على العميل» تدخل الفاتورة: سطر لكل نوع، جوّه الوعاء الضريبي، وعلامة «في انتظار تأكيد المبلغ»
// طول ما المبلغ مش متأكد. اللي «على الشركة» مايدخلش فاتورة العميل. الإداري والعمولة مايتحسبوش عليها.
const H = require('./_evharness').boot('ujv-expenses-on-invoice');
const D = H.D, K = require('../compute'), IV = require('../invoices');
const assert = require('assert');
// عدّاد فحوص (أمر main): الحاجز بيرفض «صفر فحوص» كدليل غير صالح — كل نداء assert بيتحسب.
let _checks = 0;
{ const _se = assert.strictEqual.bind(assert); assert.strictEqual = function (a, b, m) { _checks++; return _se(a, b, m); }; }
{ const _ok = assert.ok.bind(assert); assert.ok = function (v, m) { _checks++; return _ok(v, m); }; }
const PRICE = 61500, SUPPLIER = 49500;
function trip(sfx, exps) {
  D.setSetting('insurance_premium', 'off'); D.bump();
  H.ins('parties', { code: 'CL-' + sfx, name: 'عميل', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-' + sfx, client: 'CL-' + sfx, client_name: 'عميل', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: PRICE, trucks_needed: 1, pay_terms: 'كاش', currency: 'جنيه' });
  H.ins('operations', { code: 'OP-' + sfx, offer: 'OF-' + sfx, client: 'CL-' + sfx, supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: PRICE, qty: 1, s_rate: SUPPLIER, calc: 'مقطوع', c_vat: 'نعم', c_cur: 'جنيه', start_date: '2026-12-20' });
  for (const e of (exps || [])) H.ins('request_expenses', Object.assign({ offer_code: 'OF-' + sfx, created_at: '2026-12-20' }, e));
  D.bump();
  const o = K.computeAll().maps.ops.get('OP-' + sfx) || {};
  IV.createFromOp({ opCode: 'OP-' + sfx, user: 'tester' });
  const inv = D.db.prepare('SELECT invoice_no, subtotal, vat_amount, total, fingerprint FROM invoices WHERE op_code=?').get('OP-' + sfx);
  const lines = D.db.prepare('SELECT description, line_total FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(inv.invoice_no);
  return { o, inv, lines };
}
// ١) كنترول: من غير مصاريف
const c = trip('C0', []);
assert.strictEqual(Number(c.inv.subtotal), 61500.00, 'كنترول: قبل الضريبة ٦١٥٠٠ — الفعلي ' + c.inv.subtotal);
assert.strictEqual(Number(c.inv.total), 70110.00, 'كنترول: الإجمالي ٧٠١١٠ — الفعلي ' + c.inv.total);
// ٢) مصروف على العميل: سطر + علامة + الإجمالي زاد بمقداره + الإداري ماتغيّرش
const a = trip('C1', [{ kind: 'تفريغ', bearer: 'customer', amount: 2000 }]);
const expLine = a.lines.filter((l) => /تفريغ/.test(String(l.description)));
assert.strictEqual(expLine.length, 1, 'مصروف العميل: سطر واحد — الفعلي ' + expLine.length);
assert.strictEqual(Number(expLine[0].line_total), 2000, 'سطر المصروف = ٢٠٠٠ — الفعلي ' + expLine[0].line_total);
assert.strictEqual(String(expLine[0].description).indexOf('في انتظار تأكيد المبلغ') >= 0, true, 'العلامة موجودة على السطر: ' + expLine[0].description);
assert.strictEqual(Number(a.inv.subtotal), 63500.00, 'قبل الضريبة زاد ٢٠٠٠ = ٦٣٥٠٠ — الفعلي ' + a.inv.subtotal);
assert.strictEqual(Number(a.inv.vat_amount), 8890.00, 'الضريبة ١٤٪ على ٦٣٥٠٠ = ٨٨٩٠ (المصروف جوّه الوعاء) — الفعلي ' + a.inv.vat_amount);
assert.strictEqual(Number(a.inv.total), 72390.00, 'الإجمالي زاد بمقدار المصروف + ضريبته — الفعلي ' + a.inv.total);
assert.strictEqual(a.lines.some((l) => /رسوم إدارية/.test(String(l.description))), false, 'مفيش سطر «رسوم إدارية» على المستند (٢٨٢٥٠٣٥٦٦) — الإداري جوّه سطر النقل');
const _lsum = Math.round(a.lines.reduce((s2, l) => s2 + Number(l.line_total), 0) * 100) / 100;
assert.strictEqual(_lsum, Number(a.inv.subtotal), 'مجموع سطور المستند = قبل الضريبة بالقرش — ' + _lsum + ' مقابل ' + a.inv.subtotal);
assert.strictEqual(Number(a.o.cp_admin), 1856.25, 'الإداري في الحساب ماتغيّرش (٣٪ × الأساس) — الفعلي ' + a.o.cp_admin);
assert.strictEqual(Number(a.o.cinv), Number(a.inv.total), 'cinv = الفاتورة بعد المصروف — ' + a.o.cinv + ' / ' + a.inv.total);
// ٣) مصروف على الشركة: مفيش سطر ومفيش تغيير في الفاتورة
const b = trip('C2', [{ kind: 'تحميل', bearer: 'company', amount: 3000 }]);
assert.strictEqual(b.lines.some((l) => /تحميل/.test(String(l.description))), false, 'مصروف الشركة مش على فاتورة العميل');
assert.strictEqual(Number(b.inv.subtotal), 61500.00, 'مصروف الشركة ماتغيّرش قبل الضريبة — الفعلي ' + b.inv.subtotal);
assert.strictEqual(Number(b.inv.total), 70110.00, 'مصروف الشركة ماتغيّرش الإجمالي — الفعلي ' + b.inv.total);
// ٤) بعد تأكيد المبلغ: العلامة اتشالت + البصمة اتغيّرت
const fpBefore = String(a.inv.fingerprint || '');
assert.strictEqual(fpBefore.length > 0, true, 'الفاتورة ليها بصمة قبل التأكيد');
const row = D.db.prepare("SELECT id FROM request_expenses WHERE offer_code='OF-C1'").get();
const res = IV.confirmExpense(row.id, 'tester');
assert.strictEqual(res.ok, true, 'التأكيد نجح');
const after = D.db.prepare('SELECT fingerprint FROM invoices WHERE op_code=?').get('OP-C1');
const linesAfter = D.db.prepare('SELECT description FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(a.inv.invoice_no);
const expAfter = linesAfter.filter((l) => /تفريغ/.test(String(l.description)));
assert.strictEqual(String(expAfter[0].description).indexOf('في انتظار تأكيد المبلغ') < 0, true, 'العلامة اتشالت بعد التأكيد: ' + expAfter[0].description);
assert.notStrictEqual(String(after.fingerprint), fpBefore, 'البصمة اتغيّرت بعد التأكيد — قبل ' + fpBefore + ' بعد ' + after.fingerprint);
console.log('UJ-EXPENSES-ON-INVOICE PASS ' + JSON.stringify({ control: { subtotal: Number(c.inv.subtotal), total: Number(c.inv.total) }, customer_expense: { subtotal: Number(a.inv.subtotal), vat: Number(a.inv.vat_amount), total: Number(a.inv.total), admin: 1845, line: expLine[0].description }, company_expense: { total: Number(b.inv.total) }, fingerprint: { before: fpBefore, after: String(after.fingerprint) } }));
H.done(null, { pass: _checks });