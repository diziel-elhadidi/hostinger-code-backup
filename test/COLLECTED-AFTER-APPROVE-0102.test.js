'use strict';
// ============================================================================
// COLLECTED-AFTER-APPROVE-0102 — قرار محمد ٢١١ (٢ يناير ٢٠٢٧)
//
//   • التحصيل اليدوي بيتحسب في حد العميل **بعد الاعتماد بس**، مش من أول ما يتسجل.
//   • إشعار للمبيعات والحسابات والأدمن **أول ما التحصيل يتسجل**.
//   • والرصيد المقدم بيتخصم من الالتزام **كمان** لما يكون فيه حد ائتماني (credit-gate.js:234).
//
//   node test/COLLECTED-AFTER-APPROVE-0102.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('collected0102');
const D = H.D;
const CG = require(path.join(__dirname, '..', 'credit-gate'));
const PR = require(path.join(__dirname, '..', 'paymentreceipts'));

let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (v) => Math.round((+v + Number.EPSILON) * 100) / 100;

const now = D.now();
const U = (id, username, name, role) => ({ id, username, name, role });
H.ins('parties', { code: 'CL-Z', type: 'عميل مباشر', name: 'عميل بلا حد', status: 'نشط', approval: 'معتمد', credit_limit: 0, created_at: now });
H.ins('parties', { code: 'CL-H', type: 'عميل مباشر', name: 'عميل بحد ٥٠٠٠', status: 'نشط', approval: 'معتمد', credit_limit: 5000, created_at: now });
H.ins('users', { id: 701, username: 'qa.sales', name: 'مبيعات', role: 'sales', salt: 's', hash: 'h', active: 1, must_change: 0, email_verified: 1, phone_verified: 1 });
H.ins('users', { id: 702, username: 'qa.acc', name: 'حسابات', role: 'accountant', salt: 's', hash: 'h', active: 1, must_change: 0, email_verified: 1, phone_verified: 1 });
H.ins('users', { id: 703, username: 'qa.admin', name: 'أدمن', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0, email_verified: 1, phone_verified: 1 });
H.ins('users', { id: 704, username: 'qa.ops', name: 'تشغيل', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0, email_verified: 1, phone_verified: 1 });
try { D.bump(); } catch (e) { }

const SALES = U(701, 'qa.sales', 'مبيعات', 'sales');
const ACC = U(702, 'qa.acc', 'حسابات', 'accountant');
const ADMIN = U(703, 'qa.admin', 'أدمن', 'admin');
// بند الأجل مقفول افتراضيًا (قرار محمد ٢ يناير ٢٠٢٧) — الاختبار بيفتحه للأدمن عشان يقيس الحد نفسه
try { require(path.join(__dirname, '..', 'creditallowed')).set('CL-Z', true, ADMIN, 'اختبار الحد'); } catch (e) { }
try { require(path.join(__dirname, '..', 'creditallowed')).set('CL-H', true, ADMIN, 'اختبار الحد'); } catch (e) { }
try { D.bump(); } catch (e) { }
// D.withTest: صفوف التيست متعلمة is_test=1، وقراءة الدفتر بتفلترها من غير العلامة (نفس عُرف باقي التيستات)
const gate = (cl, amt) => { const f = () => CG.evaluate(cl, amt, { payTerms: 'آجل' }); return D.withTest ? D.withTest(f) : f(); };
const notifCount = (uid, tag) => { try { return D.withTest ? D.withTest(() => D.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND tag=?').get(uid, tag).c) : D.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND tag=?').get(uid, tag).c; } catch (e) { return -1; } };

// ---------- ١) عميل حده صفر، تحصيل يدوي ٥٬٠٠٠ غير معتمد ⇒ لسه مرفوض ----------
let g0 = gate('CL-Z', 5000);
ok('١) قبل التحصيل: حده صفر والآجل مرفوض (CREDIT_LIMIT_ZERO)', g0 && g0.ok === false && g0.code === 'CREDIT_LIMIT_ZERO', g0 && { ok: g0.ok, code: g0.code, credit: g0.credit });

const rc = PR.create({ client_id: 'CL-Z', amount: 5000, method: 'cash', received_at: String(now).slice(0, 10) }, ADMIN);
const no = rc && (rc.receipt_no || rc.no);
ok('١) التحصيل اليدوي اتسجل (pending)', !!no && String(rc.status) === 'pending', rc && { no, status: rc.status });

let g1 = gate('CL-Z', 5000);
ok('١) بعد التسجيل وقبل الاعتماد: الرصيد الدائن = ٠ والآجل لسه مرفوض', g1 && r2(g1.credit) === 0 && g1.ok === false && g1.code === 'CREDIT_LIMIT_ZERO', g1 && { credit: g1.credit, ok: g1.ok, code: g1.code });

// ---------- ٢) الإشعار بيطلع أول ما يتسجل — للمبيعات والحسابات والأدمن ----------
const tag = 'receipt-pending-' + String(no);
ok('٢) إشعار المبيعات اتطلع عند التسجيل (قبل الاعتماد)', notifCount(701, tag) === 1, notifCount(701, tag));
ok('٢) إشعار الحسابات اتطلع عند التسجيل', notifCount(702, tag) === 1, notifCount(702, tag));
ok('٢) المسجّل نفسه (الأدمن) ماجاش له إشعار — زي باقي إشعارات النظام', notifCount(703, tag) === 0, notifCount(703, tag));
ok('٢) ضابط سالب: موظف التشغيل ماجاش له إشعار', notifCount(704, tag) === 0, notifCount(704, tag));

// ---------- ٣) بعد الاعتماد ⇒ الرصيد الدائن بيتحسب والآجل بيعدّي ----------
PR.approve(no, {}, ACC);
let g2 = gate('CL-Z', 5000);
ok('٣) بعد الاعتماد: الرصيد الدائن ٥٬٠٠٠ والآجل عدّى', g2 && r2(g2.credit) === 5000 && g2.ok === true, g2 && { credit: g2.credit, ok: g2.ok, code: g2.code, over: g2.over });

// ---------- ٤) الرصيد المقدم بيتخصم كمان مع وجود حد ائتماني ----------
let h0 = gate('CL-H', 7000);
ok('٤) عميل بحد ٥٬٠٠٠ وطلب ٧٬٠٠٠ قبل التحصيل: فوق الحد (الالتزام ٧٬٠٠٠)', h0 && h0.over === true && r2(h0.after) === 7000, h0 && { over: h0.over, limit: h0.limit, after: h0.after });
const rc2 = PR.create({ client_id: 'CL-H', amount: 5000, method: 'cash', received_at: String(now).slice(0, 10) }, ADMIN);
PR.approve(rc2.receipt_no || rc2.no, {}, ACC);
let h1 = gate('CL-H', 7000);
ok('٤) بعد الاعتماد: الرصيد المقدم ٥٬٠٠٠ بيتخصم ⇒ الالتزام ٢٬٠٠٠ ومش فوق الحد', h1 && h1.over === false && r2(h1.after) === 2000, h1 && { over: h1.over, limit: h1.limit, after: h1.after });

// ---------- ٥) ضوابط سالبة: المربوط بنقلة · المرفوض ----------
const rc3 = PR.create({ client_id: 'CL-Z', amount: 3000, method: 'cash', received_at: String(now).slice(0, 10), operation: 'OP-LINKED-1' }, ADMIN);
PR.approve(rc3.receipt_no || rc3.no, {}, ACC);
let g3 = gate('CL-Z', 1);
ok('٥) تحصيل مربوط بنقلة مش رصيد دائن', g3 && r2(g3.credit) === 5000, g3 && { credit: g3.credit });

const rc4 = PR.create({ client_id: 'CL-Z', amount: 4000, method: 'cash', received_at: String(now).slice(0, 10) }, ADMIN);
PR.reject(rc4.receipt_no || rc4.no, { reason: 'إيصال مكرر — تجربة' }, ACC);
let g4 = gate('CL-Z', 1);
ok('٥) تحصيل مرفوض مش رصيد دائن', g4 && r2(g4.credit) === 5000, g4 && { credit: g4.credit });

// ---------- ٦) المصدر واحد: paygate وcredit-gate بيقروا نفس الرقم ----------
let same = null;
try {
  const PG = require(path.join(__dirname, '..', 'paygate'));
  const paidLedger = (D.withTest ? D.withTest : (f) => f())(() => D.db.prepare("SELECT COALESCE(SUM(net),0) s FROM ledger WHERE party='CL-Z' AND type='تحصيل من عميل' AND COALESCE(void,'')<>'نعم' AND review='معتمد' AND COALESCE(operation,'')=''").get().s);
  same = { ledger: r2(paidLedger), gate: r2(g4.credit) };
  ok('٦) رقم البوابة = مجموع الدفتر (مصدر واحد)', r2(paidLedger) === r2(g4.credit), same);
} catch (e) { ok('٦) رقم البوابة = مجموع الدفتر (مصدر واحد)', false, String(e && e.message)); }

console.log('\nCOLLECTED-AFTER-APPROVE-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
try { H.done && H.done(); } catch (e) { }
process.exit(fail ? 1 : 0);
