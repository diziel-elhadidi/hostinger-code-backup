'use strict';
// ============================================================================
// test/easykash-fee-not-a-line.test.cjs — EASYCASH-FEE-NOT-A-LINE (مسار الفلوس)
//   القاعدة (قرار محمد ٢٥ ديسمبر ٢٠٢٦): رسم EasyKash بيظهر **سطر في كشف العميل بأثر صفر**
//   — مش دين جديد على العميل، ومش قيد في الدفتر (الرسم pass-through: المزود بيحوّل المستحق بس).
//   الإصلاح: af7c172 — easykashfee.statementLines + وصل compute.statement بالكشف الحقيقي.
//   الدليل: على 12b4a00 الاختبار بيفشل، وعلى af7c172 بيعدي.
//   node test/easykash-fee-not-a-line.test.cjs
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

const F = require('../easykashfee');
const PAY = [{ pid: 11, bol_id: 7, amount: 25500, fee: 20, cur: 'EGP', paid_at: '2026-12-25T09:12:00Z', ref: 'EK-123', op_code: 'OP-9', bol_no: 'B-9' }];

// ١) السطر موجود وبيوصف الرسم صح
ok(typeof F.statementLines === 'function', 'EASYCASH-FEE-NOT-A-LINE: فيه دالة statementLines للكشف', typeof F.statementLines);
let sl = [];
try { sl = F.statementLines(PAY, 'EGP') || []; } catch (e) { sl = []; }
ok(sl.length === 1, 'EASYCASH-FEE-NOT-A-LINE: صف دفع فيه رسم ⇒ سطر واحد في الكشف', sl.length);
const L = sl[0] || {};
ok(L.type === 'رسم مزود EasyKash', 'EASYCASH-FEE-NOT-A-LINE: نوع السطر «رسم مزود EasyKash»', L.type);
ok(L.total === 20, 'EASYCASH-FEE-NOT-A-LINE: مبلغ السطر = الرسم (٢٠)', L.total);
ok(L.invoice === null && L.payment === null, 'EASYCASH-FEE-NOT-A-LINE: السطر مش دين ومش تحصيل (invoice/payment = null)', { invoice: L.invoice, payment: L.payment });
ok(L.source === 'bol_payments.fee', 'EASYCASH-FEE-NOT-A-LINE: مصدر الرسم bol_payments.fee', L.source);

// ٢) أثر صفر على الرصيد — بنفس معادلة الكشف (invoice − payment)
let bal = 1000;
for (const r of [...sl, F.freeAltLine ? F.freeAltLine(bal) : { invoice: null, payment: null }]) bal = Math.round((bal + (+r.invoice || 0) - (+r.payment || 0)) * 100) / 100;
ok(bal === 1000, 'EASYCASH-FEE-NOT-A-LINE: الرصيد مااتغيّرش بعد سطر الرسم (أثر صفر)', bal);

// ٣) البديل المجاني ظاهر
let alt = null;
try { alt = F.freeAltLine ? F.freeAltLine(0) : null; } catch (e) { alt = null; }
ok(alt && /بدون رسوم/.test(String(alt.notes || '')), 'EASYCASH-FEE-NOT-A-LINE: سطر «تحويل بنكي — بدون رسوم» في الكشف', alt && alt.notes);
ok(alt && alt.balance_effect === 0, 'EASYCASH-FEE-NOT-A-LINE: سطر البديل بأثر صفر', alt && alt.balance_effect);

// ٤) صف من غير رسم مايعملش سطر (مفيش تضخيم)
let none = [];
try { none = F.statementLines([{ pid: 12, fee: 0, cur: 'EGP' }], 'EGP') || []; } catch (e) { none = []; }
ok(none.length === 0, 'EASYCASH-FEE-NOT-A-LINE: صف من غير رسم ⇒ مفيش سطر', none.length);

// ٥) الوصل الحقيقي: compute.statement بيقرا bol_payments.fee وبيستخدم نفس الدالة
const C = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
ok(/FROM bol_payments p JOIN bols b ON b\.id=p\.bol_id/.test(C) && /COALESCE\(p\.fee,0\) > 0/.test(C), 'EASYCASH-FEE-NOT-A-LINE: الكشف بيقرا الرسم من bol_payments.fee', false);
ok(/require\('\.\/easykashfee'\)\.statementLines\(feeRows, cur\)/.test(C), 'EASYCASH-FEE-NOT-A-LINE: compute.statement موصول بـstatementLines', false);
ok(/provider_fees:\s*isCl \? \{/.test(C) && /journal_entry:\s*false/.test(C), 'EASYCASH-FEE-NOT-A-LINE: الكشف بيعلن provider_fees وjournal_entry: false (مفيش قيد)', false);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
