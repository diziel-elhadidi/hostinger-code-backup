// UJ-CINV-INVOICE-PARITY — المستحق على العميل = مجموع الفاتورة (شرط قبول الدمج · ٢٨ ديسمبر ٢٠٢٦)
// أي فرق ≠ ٠ يفشّل. ثلاث حالات: نقلة مرجعية · نقلة بإعفاء تأمين · نقلة إداري بس (بدون تأمين).
const H = require('./_evharness').boot('ujv-cinv-invoice-parity');
const D = H.D, K = require('../compute');
const assert = require('assert');
// عدّاد فحوص (أمر main): الحاجز بيرفض «صفر فحوص» كدليل غير صالح — كل نداء assert بيتحسب.
let _checks = 0;
{ const _se = assert.strictEqual.bind(assert); assert.strictEqual = function (a, b, m) { _checks++; return _se(a, b, m); }; }
{ const _ok = assert.ok.bind(assert); assert.ok = function (v, m) { _checks++; return _ok(v, m); }; }
// النقلة المرجعية فيها تأمين ١٥٠٠ ⇒ مفتاح القسط لازم يكون مفتوح (الافتراضي مقفول — قرار محمد ٢٨ ديسمبر)
H.D.setSetting('insurance_premium', 'on'); if (H.D.bump) H.D.bump();
function trip(sfx, op) {
  H.ins('parties', { code: 'CL-' + sfx, name: 'عميل ' + sfx, type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', phone: '+2010000' + sfx });
  H.ins('offers', { code: 'OF-' + sfx, client: 'CL-' + sfx, client_name: 'عميل ' + sfx, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 61500, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP' });
  H.ins('operations', Object.assign({ code: 'OP-' + sfx, offer: 'OF-' + sfx, client: 'CL-' + sfx, supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: 61500, qty: 1, s_rate: 49500, calc: 'مقطوع', c_vat: 'نعم' }, op));
  if (D.bump) D.bump();
  const c = require('../compute').computeAll();
  const row = (c.R.operations || []).find((x) => x.code === 'OP-' + sfx) || {};
  require('../invoices').createFromOp({ opCode: 'OP-' + sfx, user: 'tester' });
  const inv = D.db.prepare("SELECT subtotal, vat_amount, total FROM invoices WHERE op_code=?").get('OP-' + sfx);
  const lines = D.db.prepare('SELECT description, line_total FROM invoice_lines WHERE invoice_no=(SELECT invoice_no FROM invoices WHERE op_code=?) ORDER BY line_no').all('OP-' + sfx);
  const sumLines = Math.round(lines.reduce((s, l) => s + Number(l.line_total || 0), 0) * 100) / 100;
  return { cinv: Number(row.cinv), inv, lines, sumLines, admin: Number((K.computeAll().maps.ops.get('OP-' + sfx) || {}).cp_admin || 0), hasAdminLine: lines.some((l) => /رسوم إدارية/.test(l.description)) };
}
const out = {};
// ١) النقلة المرجعية: ريت ٦٠٣٨١ + تأمين ١٥٠٠ + إداري + ضريبة
let r = trip('01', { ins_price: 1500, ins_cost: 1200 });
assert.ok(r.admin > 0, 'الإداري في التقسيم > 0');
assert.strictEqual(r.hasAdminLine, false, 'مفيش سطر «رسوم إدارية» على المستند (٢٨٢٥٠٣٥٦٦)');
assert.strictEqual(r.sumLines, Number(r.inv.subtotal), 'مجموع السطور = قبل الضريبة بالقرش');
assert.strictEqual(Math.abs(r.cinv - Number(r.inv.total)) < 0.01, true, 'المرجعية: cinv ' + r.cinv + ' = الفاتورة ' + r.inv.total);
// ٣١ ديسمبر ٢٠٢٦ (موديل ١٠٣ · e4fc0ca4 · a711e2a4 · 98b5bb7b):
//   القديم: قبل الضريبة ٦٤٨٤٥ (سعر العميل + تأمين ١٥٠٠ + إداري ١٨٤٥) · ضريبة ٨٨٦٨٫٣٠ · إجمالي ٧٣٧١٣٫٣٠
//   الجديد: قبل الضريبة ٦١٥٠٠ (سعر العميل — التأمين والإداري جوّاه) · ضريبة ٨٦١٠ · إجمالي ٧٠١١٠
//   السبب: قرار محمد «عميل ١٠٣٬٠٠٠ فيهم التأمين جوّاه» + «الإداري جوّه الـ٨٠٠» — التأمين والإداري مش بنود على الفاتورة.
assert.strictEqual(Number(r.inv.total), 70110.00, 'الإجمالي المرجعي ٧٠١١٠ (٦١٥٠٠ + ضريبة ٨٦١٠) — الفعلي ' + r.inv.total);
assert.strictEqual(Number(r.inv.subtotal), 61500.00, 'قبل الضريبة = سعر العميل ٦١٥٠٠ (التأمين والإداري جوّاه) — الفعلي ' + r.inv.subtotal);
assert.strictEqual(Number(r.inv.vat_amount), 8610.00, 'الضريبة ٨٦١٠ (١٤٪ على سعر العميل الكامل ٦١٥٠٠) — الفعلي ' + r.inv.vat_amount);
assert.strictEqual(r.admin, 1856.25, 'الإداري ١٨٥٦٫٢٥ (٣٪ × الأساس ٦١٨٧٥) — جوّه نصيب ديزل — الفعلي ' + r.admin);
assert.strictEqual(Math.abs(r.sumLines - Number(r.inv.subtotal)) < 0.01, true, 'المرجعية: مجموع السطور = الإجمالي قبل الضريبة');
out.reference = { cinv: r.cinv, subtotal: Number(r.inv.subtotal), vat: Number(r.inv.vat_amount), total: Number(r.inv.total), admin: r.admin };
// ٢) إعفاء تأمين: من غير قسط
r = trip('02', {});
assert.strictEqual(Math.abs(r.cinv - Number(r.inv.total)) < 0.01, true, 'إعفاء تأمين: cinv ' + r.cinv + ' = الفاتورة ' + r.inv.total);
assert.strictEqual(Math.abs(r.sumLines - Number(r.inv.subtotal)) < 0.01, true, 'إعفاء تأمين: مجموع السطور = الإجمالي قبل الضريبة');
out.no_insurance = { cinv: r.cinv, subtotal: Number(r.inv.subtotal), vat: Number(r.inv.vat_amount), total: Number(r.inv.total), admin: r.admin };
// ٣) إداري بس: تأمين صفر وإداري موجود
r = trip('03', { ins_price: 0, c_vat: 'نعم' });
assert.ok(r.admin > 0, 'إداري بس: الإداري في التقسيم > 0');
assert.strictEqual(r.hasAdminLine, false, 'إداري بس: مفيش سطر «رسوم إدارية» على المستند');
assert.strictEqual(Math.abs(r.cinv - Number(r.inv.total)) < 0.01, true, 'إداري بس: cinv ' + r.cinv + ' = الفاتورة ' + r.inv.total);
assert.strictEqual(Math.abs(r.sumLines - Number(r.inv.subtotal)) < 0.01, true, 'إداري بس: مجموع السطور = الإجمالي قبل الضريبة');
out.admin_only = { cinv: r.cinv, subtotal: Number(r.inv.subtotal), vat: Number(r.inv.vat_amount), total: Number(r.inv.total), admin: r.admin };
console.log('UJ-CINV-INVOICE-PARITY PASS ' + JSON.stringify(out));
H.done(null, { pass: _checks });