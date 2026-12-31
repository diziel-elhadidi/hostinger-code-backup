// UJ-SPLIT-ORDER — الترتيب بعد موديل ١٠٣ (قرار محمد ٣١ ديسمبر · e4fc0ca4 · a711e2a4):
//   سعر العميل → الإداري ٣٪ × الأساس B (B = المالك ÷ ٠٫٨٠) **جوّه نصيب ديزل** → الضريبة ١٤٪ × سعر العميل
//   → الإجمالي. والتقسيم: المالك سعره بالظبط · التأمين ١٣٪ من B · الوكيل ٢٪ من B · الإداري ٣٪ من B · ديزل الباقي.
//
//   تغيير الأرقام في الملف ده:
//     القديم (٢٨ ديسمبر): الإداري ١٬٨٤٥ = ٣٪ × ٦١٥٠٠ · الوعاء الضريبي ٦٣٣٤٥ · الإجمالي ٧٢٢١٣٫٣٠ · والإداري سطر على الفاتورة.
//     الجديد (موديل ١٠٣): الإداري ١٬٨٥٦٫٢٥ = ٣٪ × (٤٩٥٠٠ ÷ ٠٫٨٠) · الوعاء ٦١٥٠٠ · الإجمالي ٧٠١١٠ · والإداري جوّه ديزل.
//     السبب: قرار محمد 322895746 «الإداري جوّه الـ٨٠٠» — الباتش a711e2a4 شال الإداري من الفاتورة والوعاء الضريبي.اللي العميل بيدفعه قبل الضريبة.
const H = require('./_evharness').boot('ujv-split-order');
const D = H.D, K = require('../compute'), IV = require('../invoices'), PL = require('../pricelayer');
const assert = require('assert');
// عدّاد فحوص (أمر main): الحاجز بيرفض «صفر فحوص» كدليل غير صالح — كل نداء assert بيتحسب.
let _checks = 0;
{ const _se = assert.strictEqual.bind(assert); assert.strictEqual = function (a, b, m) { _checks++; return _se(a, b, m); }; }
{ const _ok = assert.ok.bind(assert); assert.ok = function (v, m) { _checks++; return _ok(v, m); }; }
// سعر العميل ٦١٥٠٠ = قرار محمد ٢٨ ديسمبر (285187793) «احسب علي 61500».
// المورد ٤٩٥٠٠ = رقم محمد نفسه في النقلة المرجعية (رسالته 282143390: «المورد 49500») — مش fixture من عندي.
const PRICE = 61500, SUPPLIER = 49500, ADMIN_PCT = 0.03, VAT = 0.14;
function run(sfx, insOn) {
  D.setSetting('insurance_premium', insOn ? 'on' : 'off'); D.bump();
  H.ins('parties', { code: 'CL-' + sfx, name: 'عميل', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-' + sfx, client: 'CL-' + sfx, client_name: 'عميل', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: PRICE, trucks_needed: 1, pay_terms: 'كاش', currency: 'جنيه' });
  H.ins('operations', { code: 'OP-' + sfx, offer: 'OF-' + sfx, client: 'CL-' + sfx, supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: PRICE, qty: 1, s_rate: SUPPLIER, calc: 'مقطوع', c_vat: 'نعم', c_cur: 'جنيه', ins_price: 1500, ins_cost: 1200, start_date: '2026-12-20' });
  D.bump();
  const o = K.computeAll().maps.ops.get('OP-' + sfx) || {};
  IV.createFromOp({ opCode: 'OP-' + sfx, user: 'tester' });
  const inv = D.db.prepare('SELECT invoice_no, subtotal, vat_amount, total FROM invoices WHERE op_code=?').get('OP-' + sfx);
  const lines = D.db.prepare('SELECT description, line_total FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(inv.invoice_no);
  const sp = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, {});
  const sum4 = Math.round((Number(sp.cost_budget) + Number(sp.agent) + Number(sp.dizel_take) + Number(sp.admin)) * 100) / 100;
  return { o, inv, lines, sp, sum4, subtotal: Number(inv.subtotal), vat: Number(inv.vat_amount), total: Number(inv.total) };
}
for (const [label, on] of [['المفتاح مقفول', false], ['المفتاح مفتوح', true]]) {
  const r = run(on ? 'ON' : 'OFF', on);
  // ١) الإداري = ٣٪ × سعر العميل بالظبط (مش × (سعر + تأمين))
  // ٣١ ديسمبر ٢٠٢٦: الإداري ٣٪ × الأساس B = المالك ÷ نسبة المالك (مش ٣٪ × سعر العميل).
  const _tp = +require('../ratedefaults').DEFAULT_TRUCK_PCT;
  const wantAdmin = Math.round((SUPPLIER / _tp) * ADMIN_PCT * 100) / 100;
  assert.strictEqual(Number(r.sp.admin), wantAdmin, label + ': الإداري = ٣٪ × ' + PRICE + ' = ' + wantAdmin + ' — الفعلي ' + r.sp.admin);
  assert.strictEqual(Number(r.o.cp_admin), wantAdmin, label + ': الإداري في الحساب = ' + wantAdmin + ' — الفعلي ' + r.o.cp_admin);
  // ٢) الضريبة = ١٤٪ × (سعر العميل + الإداري) — بدون أي قسط تأمين
  // ٣١ ديسمبر ٢٠٢٦: الوعاء الضريبي = سعر العميل لوحده (الإداري جوّه السعر مش فوقه).
  const wantBase = Math.round(PRICE * 100) / 100;
  const wantVat = Math.round(wantBase * VAT * 100) / 100;
  assert.strictEqual(Number(r.inv.vat_amount), wantVat, label + ': الضريبة = ١٤٪ × ' + wantBase + ' = ' + wantVat + ' — الفعلي ' + r.inv.vat_amount);
  // ٣) التقسيم: المورد + الوكيل + ديزل + الإداري = اللي العميل بيدفعه قبل الضريبة (بالقرش)
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد النهائي): العربية بتاخد سعرها المتفق بالظبط — مش نسبة.
  assert.strictEqual(Number(r.sp.cost_budget), SUPPLIER, label + ': العربية بتاخد سعر المورد بالظبط ٤٩٥٠٠ — الفعلي ' + r.sp.cost_budget);
  // لو المفتاح مفتوح: القسط بند مارّ برّه التقسيم (قرار محمد ٢١ ديسمبر) — فالمجموع + القسط = قبل الضريبة
  // ٣١ ديسمبر ٢٠٢٦: القسط بقى **جوّه** سعر العميل (١٣٪ من الأساس)، مش بند مارّ — فناخده من التقسيم نفسه
  // بدل ما نفترض ١٥٠٠. الهوية: (مالك + وكيل + ديزل + إداري) + التأمين = سعر العميل.
  const prem = on ? Number(r.sp.insurance_reserved) : 0;
  assert.strictEqual(Math.round((r.sum4 + prem) * 100) / 100, r.subtotal, label + ': مجموع (مورد + وكيل + ديزل + إداري) + القسط المارّ = قبل الضريبة — المجموع ' + r.sum4 + ' + ' + prem + ' مقابل ' + r.subtotal);
  if (!on) assert.strictEqual(r.sum4, r.subtotal, label + ': التقسيم لوحده = قبل الضريبة بالقرش — ' + r.sum4 + ' مقابل ' + r.subtotal);
  // ٤) cinv = إجمالي الفاتورة
  assert.strictEqual(Math.abs(Number(r.o.cinv) - r.total) < 0.01, true, label + ': cinv ' + r.o.cinv + ' = الفاتورة ' + r.total);
  // ٥) مفيش سطر تأمين على الفاتورة
  assert.strictEqual(r.lines.some((l) => /تأمين/.test(String(l.description))), false, label + ': مفيش سطر تأمين على المستند');
}
// الأرقام المرجعية (المفتاح مقفول — الافتراضي)
const off = run('REF', false);
// القديم ٦٣٣٤٥ / ٨٨٦٨٫٣٠ / ٧٢٢١٣٫٣٠ — الجديد: قبل الضريبة = سعر العميل ٦١٥٠٠ · ضريبة ٨٦١٠ · إجمالي ٧٠١١٠
assert.strictEqual(off.subtotal, 61500.00, 'قبل الضريبة = سعر العميل ٦١٥٠٠ (الإداري جوّه ديزل) — الفعلي ' + off.subtotal);
assert.strictEqual(off.vat, 8610.00, 'الضريبة = ١٤٪ × ٦١٥٠٠ = ٨٦١٠ — الفعلي ' + off.vat);
assert.strictEqual(off.total, 70110.00, 'الإجمالي = ٦١٥٠٠ + ٨٦١٠ = ٧٠١١٠ — الفعلي ' + off.total);
// ٦) سطر الفاتورة قبل الضريبة = رقم تقسيم وكيل العمولة بالقرش — لو اختلفوا التست يفشل (طلب مين ٢٨ ديسمبر)
assert.strictEqual(off.subtotal, 61500.00, 'قبل الضريبة على المستند = ٦١٥٠٠ — الفعلي ' + off.subtotal);
assert.strictEqual(off.sum4, 61500.00, 'تقسيم الوكيل (مالك + وكيل + ديزل + إداري) = ٦١٥٠٠ — الفعلي ' + off.sum4);
assert.strictEqual(off.sum4, off.subtotal, 'تقسيم الوكيل (' + off.sum4 + ') = سطر الفاتورة قبل الضريبة (' + off.subtotal + ') — لازم صفر فرق');
assert.strictEqual(off.vat, Math.round((61500.00 * 0.14) * 100) / 100, 'الضريبة = ١٤٪ × ٦١٥٠٠ بالقرش');
// ٧) المستند: سطر نقل واحد ٦٣٣٤٥ من غير سطر إداري · ومجموع السطور = قبل الضريبة (أمر مين ١٢:٢٢)
assert.strictEqual(off.lines.some((l) => /رسوم إدارية/.test(String(l.description))), false, 'مفيش سطر «رسوم إدارية» على المستند');
assert.strictEqual(Math.round(off.lines.reduce((s2, l) => s2 + Number(l.line_total), 0) * 100) / 100, 61500.00, 'مجموع سطور المستند = ٦١٥٠٠');
assert.strictEqual(Number(off.sp.admin), 1856.25, 'وفي التقسيم الداخلي الإداري = ١٨٥٦٫٢٥ (٣٪ × الأساس، جوّه ديزل)');
console.log('UJ-SPLIT-ORDER PASS ' + JSON.stringify({ off: { subtotal: off.subtotal, vat: off.vat, total: off.total, supplier: Number(off.sp.cost_budget), agent: Number(off.sp.agent), diesel: Number(off.sp.dizel_take), admin: Number(off.sp.admin), sum4: off.sum4, lines: off.lines.map((l) => [l.description, Number(l.line_total)]) } }));
H.done(null, { pass: _checks });