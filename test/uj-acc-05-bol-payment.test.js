'use strict';
// ============================================================================
// test/uj-acc-05-bol-payment.test.js — UJ-ACC-05 (الجزء بتاع السيرفر)
//   البوليصة كانت بتعرض المدفوع/المتبقي بس مفيش مسار لتسجيل دفعة من سياقها
//   (التسجيل من #/ledger بس). المطلوب: POST /api/bols/<id|bol_no>/payments
//   بيربط الدفعة بالنقلة والبوليصة ويمرّرها لنفس موتور الدفعات، والحسابات/الإدارة بس.
//   الواجهة (زرار في شاشة البوليصة) عند وكيل اللوحة — هنا السيرفر والتيست بس.
//   node test/uj-acc-05-bol-payment.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE bols(id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT, op_code TEXT, snapshot TEXT, status TEXT)");
const D = { db, now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getSettings: () => ({}), noTest: () => '', getRow: () => null };
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', D);

let BOL;
try { BOL = require(process.env.BOL_JS || '../bol'); } catch (e) { console.log('✗ تحميل bol فشل: ' + e.message); process.exit(1); }

ok(typeof BOL.paymentBody === 'function', '١) paymentBody متصدّرة من bol.js');

// ١) جسم الدفعة من سياق البوليصة
{ const bol = { id: 7, bol_no: 'BOL-7', op_code: 'OP-9', snapshot: '{}' };
  const b = BOL.paymentBody(bol, 'client', { amount: 1500, cur: 'جنيه', paid_at: '2026-12-22T10:00:00Z', ref: 'TRX-1' });
  ok(b.bol_id === 7 && b.operation === 'OP-9', '١) الدفعة مربوطة بالبوليصة والنقلة', JSON.stringify({ bol: b.bol_id, op: b.operation }));
  ok(b.amount === 1500 && b.cur === 'جنيه' && b.paid_at === '2026-12-22T10:00:00Z', '١) المبلغ والعملة والتاريخ');
  ok(b.status === 'مدفوعة' && /تحصيل من عميل/.test(String(b.note)), '١) الحالة والملاحظة الافتراضية', String(b.note));
  const s = BOL.paymentBody(bol, 'supplier', { amount: 200 });
  ok(/سداد لمورد/.test(String(s.note)), '١) جهة المورد مكتوبة في الملاحظة', String(s.note)); }

// ٢) مدخلات ناقصة
{ let e = null; try { BOL.paymentBody({ id: 1, op_code: 'OP-1' }, 'client', {}); } catch (x) { e = x; }
  ok(e && e.status === 400 && /مبلغ/.test(e.message), '٢) من غير مبلغ → 400', e ? e.message : 'عدّى!');
  let e2 = null; try { BOL.paymentBody({ id: 1, op_code: '' }, 'client', { amount: 10 }); } catch (x) { e2 = x; }
  ok(e2 && e2.status === 400 && /نقلة/.test(e2.message), '٢) من غير نقلة → 400', e2 ? e2.message : 'عدّى!'); }

// ٣) الراوت موجود وبيحرس وبيستخدم نفس موتور الدفعات
{ const src = fs.readFileSync(process.env.BOL_JS || path.join(__dirname, '..', 'bol.js'), 'utf8');
  ok(/if \(method === 'POST' && p\[1\] && p\[2\] === 'payments'\)/.test(src), '٣) راوت POST /api/bols/<id>/payments موجود');
  ok(/PAY_WRITE\.includes\(u\.role\)/.test(src), '٣) الراوت محروس بالأدوار');
  ok(/require\('\.\/payments'\)\.addPayment\(u, body\)/.test(src), '٣) بيمرّر لنفس موتور الدفعات (payments.addPayment)');
  ok(/const PAY_WRITE = \['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr'\]/.test(src), '٣) قايمة الأدوار المسموحة للحسابات والإدارة');
  ok(/liveExtras\(row\.op_code, row\.snapshot, row\.id, null\)/.test(src), '٣) بيرجّع المدفوع/المتبقي المحدّث بعد التسجيل'); }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
