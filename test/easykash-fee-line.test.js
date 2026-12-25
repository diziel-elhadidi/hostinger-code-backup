'use strict';
// EASYCASH-FEE-NOT-A-LINE — (مسار المحاسب والمراجع)
//   قرار محمد ٢٥ ديسمبر ٢٠٢٦: الرسم بيتحمّله العميل ويظهر **سطر باسمه** في كشفه بأثر صفر
//   (العميل دفعه أصلًا جوه التحصيل — مش دين جديد)، والإجمالي المعروض = المستحق + الرسم،
//   والرصيد المتبقي زي ما هو، وسطر بديل «تحويل بنكي — بدون رسوم»، والـshortfall يفضل مستحق.
//   node test/easykash-fee-line.test.js
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const F = require('../easykashfee');

// صف دفع حقيقي الشكل: ١٠٠٠ مستحق + ٢٠ رسم مدفوع للمزود
const pay = { bol_id: 7, amount: 1000, fee: 20, cur: 'EGP', paid_at: '2026-12-25T09:12:00.000Z', ref: 'EK-123', status: 'مدفوعة' };

const lines = F.feeLines([pay]);
ok(lines.length === 1, 'EASYCASH-FEE-NOT-A-LINE: الرسم طلع سطر واحد (مش مدسوس في الإجمالي)');
same(lines[0].label, 'رسم مزود EasyKash', 'EASYCASH-FEE-NOT-A-LINE: اسم السطر «رسم مزود EasyKash»');
eq(lines[0].amount, 20, 'EASYCASH-FEE-NOT-A-LINE: مبلغ السطر = عمود fee (٢٠)');
same(lines[0].source, 'bol_payments.fee', 'EASYCASH-FEE-NOT-A-LINE: مصدر المبلغ عمود fee على صف الدفع');
same(lines[0].ref, 'EK-123', 'EASYCASH-FEE-NOT-A-LINE: مرجع السطر = easykashRef');
same(lines[0].date, '2026-12-25', 'EASYCASH-FEE-NOT-A-LINE: تاريخ السطر = paid_at');
eq(lines[0].balance_effect, 0, 'EASYCASH-FEE-NOT-A-LINE: أثر السطر على الرصيد = صفر (العميل دفعه خلاص)');

const v = F.statementView({ due: 1000, paid: 1000, payments: [pay], lines: [{ kind: 'payment', label: 'تحصيل', amount: 1000 }] });
eq(v.fee_total, 20, 'EASYCASH-FEE-NOT-A-LINE: إجمالي الرسوم في الكشف = ٢٠');
eq(v.total_displayed, 1020, 'EASYCASH-FEE-NOT-A-LINE: الإجمالي المعروض = المستحق ١٠٠٠ + الرسم ٢٠ = ١٠٢٠');
eq(v.remaining, 0, 'EASYCASH-FEE-NOT-A-LINE: الرصيد المتبقي = صفر (الرسم مش دين جديد على العميل)');
ok(v.balanced === true, 'EASYCASH-FEE-NOT-A-LINE: الكشف متوازن (المدفوع + المتبقي = المستحق)');
ok(v.lines.some((l) => l.kind === 'provider_fee'), 'EASYCASH-FEE-NOT-A-LINE: سطر الرسم موجود في الكشف');
same(v.free_alternative, 'تحويل بنكي — بدون رسوم', 'EASYCASH-FEE-NOT-A-LINE: سطر البديل المجاني ظاهر');
ok(v.lines.some((l) => l.label === 'تحويل بنكي — بدون رسوم'), 'EASYCASH-FEE-NOT-A-LINE: سطر «تحويل بنكي — بدون رسوم» في الكشف نفسه');

// مفيش رسم = مفيش سطر وهمي
ok(F.feeLines([{ amount: 1000, fee: 0 }]).length === 0, 'EASYCASH-FEE-NOT-A-LINE: مفيش سطر رسم لما الرسم صفر');
ok(F.feeLines([{ amount: 1000, fee: null }]).length === 0, 'EASYCASH-FEE-NOT-A-LINE: مفيش سطر رسم لما العمود فاضي');

// shortfall: الفرق الصغير يفضل مستحق ظاهر
const s = F.shortfallOf({ amount: 995 }, 1000);
eq(s.shortfall, 5, 'EASYCASH-FEE-NOT-A-LINE: دفعة ٩٩٥ من ١٠٠٠ = فرق ٥');
eq(s.remains_due, 5, 'EASYCASH-FEE-NOT-A-LINE: الفرق ٥ لسه مستحق على العميل (مش بيتصفّر ولا بيتعفى)');
ok(/مستحق/.test(String(s.note || '')), 'EASYCASH-FEE-NOT-A-LINE: الفرق مكتوب عليه إنه مستحق');
const v2 = F.statementView({ due: 1000, paid: 995, payments: [] });
eq(v2.remaining, 5, 'EASYCASH-FEE-NOT-A-LINE: الكشف بيسيب ٥ مستحق بعد دفعة ٩٩٥');

// AMOUNT_MISMATCH زي ما هو (فحص على المصدر: التوقيع بيمنع النداء المباشر من غير HMAC صحيح)
const EKSRC = fs.readFileSync(path.join(__dirname, '..', 'easykash.js'), 'utf8');
ok(/throw fail\('AMOUNT_MISMATCH'/.test(EKSRC), 'EASYCASH-FEE-NOT-A-LINE: AMOUNT_MISMATCH لسه مرفوض زي ما هو (مفيش تساهل جديد)');
ok(/else if \(diff > 0 && diff <= tol\) \{ base = exp; fee = diff; \}/.test(EKSRC), 'EASYCASH-FEE-NOT-A-LINE: الرسم في حدود السماحية بيتحفظ في عمود fee والأساس = المستحق');
ok(/else if \(diff < 0 && -diff <= tol\) \{ base = amount; shortfall/.test(EKSRC), 'EASYCASH-FEE-NOT-A-LINE: الدفعة الأقل بتسجل بالأساس المدفوع والباقي shortfall (مش بيتصفّر)');
ok(!/fee\s*\*\s*2|fee\s*\+\s*fee/.test(EKSRC), 'EASYCASH-FEE-NOT-A-LINE: مفيش أي مضاعفة للرسم في محول الدفع');

// ---- التسلسل الكامل: صف دفع فيه رسم → سطور الكشف → الرصيد ما بيتحركش ----
const sl = F.statementLines([{ pid: 11, bol_id: 7, fee: 20, cur: 'EGP', paid_at: '2026-12-25T09:12:00Z', ref: 'EK-123', op_code: 'OP-9', bol_no: 'B-9' }], 'EGP');
ok(sl.length === 1, 'EASYCASH-FEE-NOT-A-LINE: statementLines بيرجّع سطر الرسم للكشف');
ok(sl[0].invoice === null && sl[0].payment === null, 'EASYCASH-FEE-NOT-A-LINE: السطر invoice/payment = null (مش بيحرّك الرصيد)');
eq(sl[0].total, 20, 'EASYCASH-FEE-NOT-A-LINE: مبلغ السطر ٢٠');
same(sl[0].type, 'رسم مزود EasyKash', 'EASYCASH-FEE-NOT-A-LINE: نوع السطر في الكشف');
same(sl[0].source, 'bol_payments.fee', 'EASYCASH-FEE-NOT-A-LINE: مصدر السطر');
// حساب الرصيد بنفس معادلة الكشف (invoice − payment): السطر مش بيغيّر الرصيد
let bal = 0; for (const r of [...sl, F.freeAltLine(0)]) bal = Math.round((bal + (+r.invoice || 0) - (+r.payment || 0)) * 100) / 100;
eq(bal, 0, 'EASYCASH-FEE-NOT-A-LINE: الرصيد بعد السطرين = صفر (أثر صفر مؤكد بالحساب)');
const alt = F.freeAltLine(0);
same(alt.notes, 'تحويل بنكي — بدون رسوم', 'EASYCASH-FEE-NOT-A-LINE: سطر البديل المجاني');

// ---- الوصل الحقيقي: compute.statement بيستخدم نفس الدالة ----
const COMPUTE = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
ok(/FROM bol_payments p JOIN bols b ON b\.id=p\.bol_id/.test(COMPUTE) && /COALESCE\(p\.fee,0\) > 0/.test(COMPUTE), 'EASYCASH-FEE-NOT-A-LINE: الكشف بيقرا الرسم من bol_payments.fee (مش من حساب تاني)');
ok(/require\('\.\/easykashfee'\)\.statementLines\(feeRows, cur\)/.test(COMPUTE), 'EASYCASH-FEE-NOT-A-LINE: compute.statement موصول بـstatementLines');
ok(/lines\.push\(require\('\.\/easykashfee'\)\.freeAltLine\(bal\)\)/.test(COMPUTE), 'EASYCASH-FEE-NOT-A-LINE: سطر البديل المجاني بيتضاف للكشف الفعلي');
ok(/provider_fees: isCl \? \{ total:/.test(COMPUTE), 'EASYCASH-FEE-NOT-A-LINE: الكشف بيرجّع إجمالي الرسوم في provider_fees');
ok(/journal_entry: false/.test(COMPUTE), 'EASYCASH-FEE-NOT-A-LINE: الكشف بيعلن إن مفيش قيد دفتر (pass-through — قرار (د))');
const JRN = fs.readFileSync(path.join(__dirname, '..', 'journal.js'), 'utf8');
ok(!/bol_payments[\s\S]{0,200}fee/.test(JRN), 'EASYCASH-FEE-NOT-A-LINE: journal.js مابيلمسش الرسم (مفيش إيراد ولا مصروف مضخم)');

console.log(fails ? `\n${fails} فشل` : '\nEASYCASH-FEE-NOT-A-LINE: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
