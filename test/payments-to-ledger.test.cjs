// PAYMENTS-TO-LEDGER (صف ٣١٤٩) — كل دفعة مؤكدة على نقلة لازم يكون لها **قيد واحد** في دفتر الأستاذ،
//   ومجموع الليدجر = مجموع الدفعات (مفيش دفعة من غير قيد، ومفيش قيد مكرر، والملغية مالهاش قيد).
//   التيست سلوكي: بينادي `payments().addPayment` الحقيقي على قاعدة حقيقية ويقيس الليدجر.
const H = require('./_evharness').boot('payments-to-ledger');
const D = H.D;
const pay = require('../payments')(D);
const ok = H.ok;
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

// فيكستشر: عميل + عرض + نقلة بسعر عميل ١٠٬٠٠٠
H.ins('parties', { code: 'CL-PL', name: 'عميل دفعات', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', phone: '+20100314' });
H.ins('offers', { code: 'OF-PL', client: 'CL-PL', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 10000, trucks_needed: 1, pay_terms: 'كاش', currency: 'جنيه' });
H.ins('operations', { code: 'OP-PL', offer: 'OF-PL', supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: 10000, qty: 1, s_rate: 8000, calc: 'بالنقلة (مبلغ مقطوع)', c_cur: 'جنيه', s_cur: 'جنيه', c_vat: 'لا' });
if (D.bump) D.bump();
const u = { username: 'fin_pl', name: 'مالية', role: 'accountant' };

const ledgerRows = () => D.db.prepare("SELECT * FROM ledger WHERE operation='OP-PL'").all();
const payRows = () => D.db.prepare("SELECT * FROM bol_payments WHERE operation='OP-PL' AND status='مدفوعة'").all();

// ١) دفعة أولى ٤٠٠٠ ⇒ قيد واحد في الليدجر بنفس المبلغ والعملة والطرف
pay.addPayment(u, { operation: 'OP-PL', amount: 4000, cur: 'جنيه', paid_at: '2026-12-28T10:00', ref: 'PL-1' });
const l1 = ledgerRows();
ok(l1.length === 1, 'دفعة واحدة ⇒ قيد ليدجر واحد — الفعلي ' + l1.length);
ok(l1[0] && r2(l1[0].net) === 4000, 'مبلغ القيد = مبلغ الدفعة (٤٠٠٠) — الفعلي ' + (l1[0] && l1[0].net));
ok(l1[0] && String(l1[0].party) === 'CL-PL', 'القيد على طرف العميل — الفعلي ' + (l1[0] && l1[0].party));
ok(l1[0] && String(l1[0].currency) === 'جنيه', 'القيد بنفس عملة الدفعة — الفعلي ' + (l1[0] && l1[0].currency));

// ٢) دفعة تانية ٣٥٠٠ ⇒ قيد تاني، والمجموع = ٧٥٠٠ = مجموع الدفعات
pay.addPayment(u, { operation: 'OP-PL', amount: 3500, cur: 'جنيه', paid_at: '2026-12-29T11:00', ref: 'PL-2' });
const l2 = ledgerRows();
ok(l2.length === 2, 'دفعتين ⇒ قيدين — الفعلي ' + l2.length);
const sumLedger = r2(l2.reduce((a, r) => a + (+r.net || 0), 0));
const sumPay = r2(payRows().reduce((a, r) => a + (+r.amount || 0), 0));
ok(sumLedger === sumPay, 'مجموع الليدجر = مجموع الدفعات (' + sumLedger + ' = ' + sumPay + ')');
ok(sumLedger === 7500, 'المجموع ٧٥٠٠ — الفعلي ' + sumLedger);

// ٣) الدفعة المكررة (نفس المرجع/المبلغ/التاريخ) مرفوضة ⇒ مفيش قيد زيادة
let dupErr = null;
try { pay.addPayment(u, { operation: 'OP-PL', amount: 3500, cur: 'جنيه', paid_at: '2026-12-29T11:00', ref: 'PL-2' }); } catch (e) { dupErr = e; }
ok(!!dupErr && /مسجلة بالفعل/.test(String(dupErr.message)), 'الدفعة المكررة مرفوضة — الفعلي ' + (dupErr && dupErr.message));
ok(ledgerRows().length === 2, 'ومفيش قيد زيادة بعد الرفض — الفعلي ' + ledgerRows().length);

// ٤) دفعة أكبر من المتبقي مرفوضة ⇒ مفيش قيد
let overErr = null;
try { pay.addPayment(u, { operation: 'OP-PL', amount: 99999, cur: 'جنيه', paid_at: '2026-12-30T09:00', ref: 'PL-3' }); } catch (e) { overErr = e; }
ok(!!overErr, 'دفعة أكبر من المتبقي مرفوضة — الفعلي ' + (overErr ? overErr.message : 'عدّت'));
ok(ledgerRows().length === 2, 'ومفيش قيد اتكتب للدفعة المرفوضة — الفعلي ' + ledgerRows().length);

// ٥) الملخص بيقرا من نفس المصدر: مدفوع ٧٥٠٠ ومتبقي ٢٥٠٠
const sm = pay.summary({ operation: 'OP-PL', cur: 'جنيه' });
ok(r2(sm.paid) === 7500, 'ملخص المدفوع ٧٥٠٠ — الفعلي ' + sm.paid);
ok(r2(sm.remaining) === 2800, 'المتبقي ٢٨٠٠ (المستحق ١٠٬٣٠٠ بالسعر + الإداري − ٧٬٥٠٠ مدفوع) — الفعلي ' + sm.remaining);

console.log('PAYMENTS-TO-LEDGER ' + JSON.stringify({ ledger_rows: l2.length, sum_ledger: sumLedger, sum_payments: sumPay, paid: r2(sm.paid), remaining: r2(sm.remaining), dup_blocked: !!dupErr, over_blocked: !!overErr }));
H.done();
