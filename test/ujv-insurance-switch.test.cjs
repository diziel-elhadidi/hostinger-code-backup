// ٣١ ديسمبر ٢٠٢٦ (موديل ١٠٣ · e4fc0ca4 · a711e2a4 · 98b5bb7b):
//   القديم: إداري ١٬٨٤٥ · وعاء ٦٣٬٣٤٥ · إجمالي ٧٢٬٢١٣٫٣٠ (مقفول) و٧٣٬٧١٣٫٣٠ (مفتوح) · سطر نقل ٦٤٬٨٤٥
//   الجديد: إداري ١٬٨٥٦٫٢٥ · وعاء ٦١٬٥٠٠ · إجمالي ٧٠٬١١٠ في الحالتين · سطر نقل ٦١٬٥٠٠
//   السبب: الإداري جوّه نصيب ديزل، والتأمين جوّه سعر العميل — مش بنود على الفاتورة ولا في الوعاء الضريبي.
// UJ-INSURANCE-SWITCH — قرار محمد ٢٨ ديسمبر: قسط التأمين مقفول من الإعدادات افتراضيًا، ومقفول = صفر
// في سعر العميل · وعاء الإداري · وعاء الضريبة · نصيب ديزل. والمفتاح بيفضل موجود (on) ليوم ما يترجع.
// ومهما كانت حالته: التأمين **مش سطر مستقل** على فاتورة العميل (مدفون — قرار ٢١ ديسمبر).
const H = require('./_evharness').boot('insurance-switch');
const D = H.D, K = require('../compute'), IV = require('../invoices'), PL = require('../pricelayer');
const assert = require('assert');
// عدّاد فحوص (أمر main): الحاجز بيرفض «صفر فحوص» كدليل غير صالح — كل نداء assert بيتحسب.
let _checks = 0;
{ const _se = assert.strictEqual.bind(assert); assert.strictEqual = function (a, b, m) { _checks++; return _se(a, b, m); }; }
{ const _ok = assert.ok.bind(assert); assert.ok = function (v, m) { _checks++; return _ok(v, m); }; }
function run(sfx, on) {
  D.setSetting('insurance_premium', on ? 'on' : 'off'); D.bump();
  H.ins('parties', { code: 'CL-' + sfx, name: 'عميل', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-' + sfx, client: 'CL-' + sfx, client_name: 'عميل', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 61500, trucks_needed: 1, pay_terms: 'كاش', currency: 'جنيه' });
  H.ins('operations', { code: 'OP-' + sfx, offer: 'OF-' + sfx, client: 'CL-' + sfx, supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: 61500, qty: 1, s_rate: 49500, calc: 'مقطوع', c_vat: 'نعم', c_cur: 'جنيه', ins_price: 1500, ins_cost: 1200, start_date: '2026-12-20' });
  D.bump();
  const o = K.computeAll().maps.ops.get('OP-' + sfx) || {};
  IV.createFromOp({ opCode: 'OP-' + sfx, user: 'tester' });
  const inv = D.db.prepare('SELECT invoice_no, subtotal, vat_amount, total FROM invoices WHERE op_code=?').get('OP-' + sfx);
  const lines = D.db.prepare('SELECT description, line_total FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(inv.invoice_no);
  return { o, inv, lines, premium: PL.premiumOf(o) };
}
// ١) الافتراضي مقفول — قبل أي إعداد
D.db.prepare("DELETE FROM settings WHERE k='insurance_premium'").run(); D.bump();
assert.strictEqual(PL.insuranceOn(), false, 'المفتاح مقفول افتراضيًا');
// ٢) مقفول: صفر في كل حاجة
let r = run('OFF', false);
assert.strictEqual(r.premium, 0, 'مقفول: القسط صفر — الفعلي ' + r.premium);
assert.strictEqual(r.o.cp_admin, 1856.25, 'مقفول: الإداري ٣٪ × الأساس ٦١٨٧٥ = ١٨٥٦٫٢٥ — الفعلي ' + r.o.cp_admin);
assert.strictEqual(r.o.vat_base_amt, 61500.00, 'مقفول: الوعاء = سعر العميل ٦١٥٠٠ (الإداري جوّه ديزل) — الفعلي ' + r.o.vat_base_amt);
assert.strictEqual(Number(r.inv.total), 70110.00, 'مقفول: الإجمالي ٧٠١١٠ — الفعلي ' + r.inv.total);
assert.strictEqual(Math.abs(Number(r.o.cinv) - Number(r.inv.total)) < 0.01, true, 'مقفول: cinv = الفاتورة');
assert.strictEqual(r.lines.some((l) => /تأمين/.test(String(l.description))), false, 'مقفول: مفيش سطر تأمين');
// ٣) مفتوح: القسط بيرجع بالكامل (سعر + إداري + ضريبة) ومش سطر مستقل
r = run('ON', true);
assert.strictEqual(r.premium, 1500, 'مفتوح: القسط ١٥٠٠ — الفعلي ' + r.premium);
assert.strictEqual(r.o.cp_admin, 1856.25, 'مفتوح: الإداري ٣٪ × الأساس (جوّه ديزل) — الفعلي ' + r.o.cp_admin);
assert.strictEqual(r.o.vat_base_amt, 61500.00, 'مفتوح: الوعاء = سعر العميل (التأمين جوّه) — الفعلي ' + r.o.vat_base_amt);
assert.strictEqual(Number(r.inv.total), 70110.00, 'مفتوح: الإجمالي ٧٠١١٠ (٦١٥٠٠ + ٨٦١٠) — الفعلي ' + r.inv.total);
assert.strictEqual(Math.abs(Number(r.o.cinv) - Number(r.inv.total)) < 0.01, true, 'مفتوح: cinv = الفاتورة');
assert.strictEqual(r.lines.some((l) => /تأمين/.test(String(l.description))), false, 'مفتوح: التأمين مدفون مش سطر مستقل');
assert.strictEqual(r.lines[0].line_total, 61500, 'مفتوح: سطر النقل = سعر العميل ٦١٥٠٠ (التأمين والإداري جوّاه) — الفعلي ' + r.lines[0].line_total);
assert.strictEqual(r.lines.some((l) => /رسوم إدارية/.test(String(l.description))), false, 'مفيش سطر «رسوم إدارية» على المستند — الإداري متلمّ جوّه سطر النقل');
console.log('UJ-INSURANCE-SWITCH PASS ' + JSON.stringify({ off: { total: Number(run('OFF2', false).inv.total) }, on: { total: Number(run('ON2', true).inv.total) } }));
H.done(null, { pass: _checks });
