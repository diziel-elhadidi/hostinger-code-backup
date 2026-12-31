'use strict';
// ============================================================================
// test/uj-silent-catch-money-1231.test.js — UJ-SILENT-CATCH-MONEY (صف ٦٩٣ · ٣١ ديسمبر ٢٠٢٦)
//   العيب: invoices.js:626 كان `try { D.bump(); } catch (e) {}` بعد تحصيل شيك —
//   فشل الـbump بيتبلع في السكوت، الكاش بيفضل قديم، والمستحق اللي اتقفل مش بيبان لحد.
//   الإصلاح: التحصيل بيكمل (التحديث نجح)، بس الفشل بيتسجل (procsafe.note + console.error + تدقيق).
//   الفحص: بنخلّي D.bump يرمي فعلًا، وبنشوف: الدفعة اتحصّلت · الفشل اتسجل · مفيش رمي للمستخدم.
//   التشغيل: node test/uj-silent-catch-money-1231.test.js
// ============================================================================
const H = require('./_ujops');
const { D } = H.boot('silentbump');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };

// مِخلب على procsafe: بنسجّل أي note بدل ما نكتبه في مكان حقيقي
const notes = [];
try {
  const pp = require.resolve('../procsafe');
  const real = require('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: Object.assign({}, real, { note: (k, e, x) => { notes.push({ k, msg: String((e && e.message) || e), x }); } }) };
} catch (e) { console.log('setup procsafe: ' + e.message); }

const IV = require('../invoices');
const db = D.db;

// دفعة شيك مسجّلة ومش محصّلة
db.prepare("INSERT INTO invoice_payments(invoice_no, at, amount, method) VALUES(?,?,?,?)").run('INV-T1', '2026-12-20', 5000, 'شيك');
const payId = db.prepare("SELECT id FROM invoice_payments WHERE invoice_no='INV-T1'").get().id;

// مفيش تحصيل من غير bump فاشل: بنكسر bump
const realBump = D.bump;
let threw = null, out = null;
try {
  D.bump = () => { throw new Error('disk I/O error (اختبار)'); };
  out = IV.collectCheque(payId, '2026-12-31', 'tester');
} catch (e) { threw = e; } finally { D.bump = realBump; }

ok(threw === null, 'فشل الـbump مبيرميش خطأ على المستخدم', threw && threw.message);
ok(!!out && out.ok === true, 'التحصيل بيكمل ويرجّع ok', out && JSON.stringify(out).slice(0, 120));
ok(!!out && out.collected_at === '2026-12-31', 'تاريخ التحصيل اتسجل', out && out.collected_at);
const row = db.prepare('SELECT collected_at FROM invoice_payments WHERE id=?').get(payId);
ok(!!row && String(row.collected_at || '') === '2026-12-31', 'الدفعة اتقفلت في قاعدة البيانات فعلًا', row && row.collected_at);

// ٢) الفشل اتسجل — ده جوهر الإصلاح
ok(notes.some((n) => n.k === 'bump_failed' && /disk I\/O/.test(n.msg)), 'الفشل اتسجل في procsafe.note باسم bump_failed', JSON.stringify(notes).slice(0, 200));
ok(notes.some((n) => n.x && n.x.where === 'invoices.js:626'), 'الملاحظة بتقول مكانها (invoices.js:626)', JSON.stringify(notes.map((n) => n.x)).slice(0, 200));
const aud = (() => { try { return db.prepare("SELECT * FROM audit WHERE action='invoices_bump_failed'").all(); } catch (e) { return []; } })();
ok(aud.length >= 1, 'الفشل اتسجل في سجل التدقيق كمان', aud.length);

// ٣) والحالة الطبيعية (bump شغال) مابتسجلش أي فشل كاذب
notes.length = 0;
db.prepare("INSERT INTO invoice_payments(invoice_no, at, amount, method) VALUES(?,?,?,?)").run('INV-T2', '2026-12-21', 1000, 'شيك');
const payId2 = db.prepare("SELECT id FROM invoice_payments WHERE invoice_no='INV-T2'").get().id;
const out2 = IV.collectCheque(payId2, '2026-12-31', 'tester');
ok(!!out2 && out2.ok === true && notes.length === 0, 'bump سليم ⇒ مفيش أي تسجيل فشل كاذب', notes.length);

// ٤) إعادة التحصيل على نفس الشيك: مبتكسرش حاجة (نفس التاريخ، مفيش تسجيل فشل كاذب)
const out3 = IV.collectCheque(payId2, '2026-12-31', 'tester');
ok(!!out3 && out3.ok === true && String(out3.collected_at) === '2026-12-31' && notes.length === 0, 'إعادة التحصيل آمنة (نفس التاريخ، مفيش فشل كاذب)', out3 && JSON.stringify(out3).slice(0, 120));
// ٥) وسيلة مش شيك: مفيش تحصيل أصلًا
db.prepare("INSERT INTO invoice_payments(invoice_no, at, amount, method) VALUES(?,?,?,?)").run('INV-T3', '2026-12-22', 700, 'كاش');
const payId3 = db.prepare("SELECT id FROM invoice_payments WHERE invoice_no='INV-T3'").get().id;
const out4 = IV.collectCheque(payId3, '2026-12-31', 'tester');
ok(!!out4 && out4.ok === false && out4.code === 'NOT_CHEQUE', 'وسيلة مش شيك ⇒ مفيش تحصيل (NOT_CHEQUE)', out4 && JSON.stringify(out4).slice(0, 120));

console.log('\nUJ-SILENT-CATCH-MONEY: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
