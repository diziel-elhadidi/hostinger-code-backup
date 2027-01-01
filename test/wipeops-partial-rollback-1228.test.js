'use strict';
// ============================================================================
// WIPEOPS-PARTIAL-ROLLBACK-1228 — تصفير التشغيلي كان بيكمّل حتى لو جدول فشل،
//   فبيسيب سطور دفتر بلا قيد (ده بالظبط gl_orphans=12 اللي health.js:310 بيعدّه على برود).
//   مصدر القرار: main ١٠:٤٩م ٢٨ ديسمبر ٢٠٢٦ («اتأكد إن المسح بيتمسح السطور الأول بعدين القيود،
//   أو إنه في معاملة واحدة. ده إصلاح صغير بيمنع تكرار الحكاية»).
//   العيب القديم: wipeops.js كان جوّه D.tx لكن كل جدول في try/catch بتبلع الخطأ وتكمّل،
//   والمعاملة بتعمل COMMIT بالحالة النص-ممسوحة. و gl_lines.entry_id مالوش FOREIGN KEY
//   (gl.js:75) فمفيش حاجة بتمنع السطر اليتيم.
//   الإصلاح: wipeOpsTx — نفس المعاملة، وأي جدول فشل ⇒ throw ⇒ ROLLBACK للتصفير كله.
//   الحساب باليد لحالة الاختبار: قيد واحد + سطرين (١٠٠ مدين / ١٠٠ دائن) ⇒ أيتام = ٠.
//     بالعيب القديم: القيد يتمسح، السطور تفضل ⇒ أيتام = ٢.
//     بالإصلاح: المعاملة ترجع ⇒ قيود = ١، سطور = ٢، أيتام = ٠.
//   node test/wipeops-partial-rollback-1228.test.js
// ============================================================================
const H = require('./_evharness').boot('wipeopsrb');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'WIPEOPS-PARTIAL-ROLLBACK: ' + l, x);
const D = H.D;
const WO = require('../wipeops');
require('../gl').ensure();

const cnt = (t) => D.db.prepare('SELECT COUNT(*) c FROM ' + t).get().c;
const orphans = () => D.db.prepare('SELECT COUNT(*) c FROM gl_lines l LEFT JOIN gl_entries e ON e.id=l.entry_id WHERE e.id IS NULL').get().c;

// ── ١) الترتيب: السطور قبل القيود في قائمة المسح (طلب main حرفيًا) ─────────────
const iL = WO.OPS.indexOf('gl_lines'), iE = WO.OPS.indexOf('gl_entries');
H.ok(iL >= 0 && iE >= 0 && iL < iE, 'OPS بتمسح gl_lines قبل gl_entries (الابن قبل الأب)', { iL, iE });

// ── ٢) داتا الحالة: قيد واحد متوازن + سطرين ───────────────────────────────────
D.db.prepare("INSERT INTO gl_entries (entry_date,memo,ref,source,status,period,currency,total,created_at,is_test) VALUES('2026-12-20','حالة اختبار','R-1','manual','posted','2026-12','جنيه',100,'2026-12-20T00:00:00',0)").run();
const eid = D.db.prepare('SELECT MAX(id) m FROM gl_entries').get().m;
const insL = D.db.prepare('INSERT INTO gl_lines (entry_id,seq,account_code,debit,credit) VALUES(?,?,?,?,?)');
insL.run(eid, 1, '1000', 100, 0);
insL.run(eid, 2, '2000', 0, 100);
H.ok(cnt('gl_entries') === 1 && cnt('gl_lines') === 2 && orphans() === 0, 'قبل أي مسح: ١ قيد · ٢ سطور · ٠ أيتام', { e: cnt('gl_entries'), l: cnt('gl_lines'), o: orphans() });

// ── ٣) الضابط: شكل الحلقة القديمة (catch بتبلع جوّه المعاملة) ⇒ المعاملة بتعمل COMMIT
//        والنتيجة أيتام — ده العيب اللي على برود، مش تخمين.
const realWipe = D.wipeTable;
const failLines = function (t, o) {
  if (t === 'gl_lines') throw new Error('مُحقَن: فشل حذف السطور');
  return realWipe.call(D, t, o);
};
D.wipeTable = failLines;
D.tx(() => {
  for (const r of [{ t: 'gl_entries', n: 1 }, { t: 'gl_lines', n: 2 }]) {
    try { D.wipeTable(r.t, { reason: 'ضابط' }); } catch (e) { /* القديم: بيبلع ويكمّل */ }
  }
});
H.ok(cnt('gl_entries') === 0 && cnt('gl_lines') === 2 && orphans() === 2,
  'الضابط (شكل الحلقة القديم): القيد ممسوح · السطرين باقيين · ٢ أيتام — ده gl_orphans على برود',
  { e: cnt('gl_entries'), l: cnt('gl_lines'), o: orphans() });

// إعادة الزرع لحالة نظيفة قبل فحص الحاجز (حذف كامل للجدول لازم يعدي من wipeTable)
D.wipeTable = realWipe;
D.wipeTable('gl_lines', { reason: 'إعادة زرع' });
D.wipeTable('gl_entries', { reason: 'إعادة زرع' });
D.db.prepare("INSERT INTO gl_entries (entry_date,memo,ref,source,status,period,currency,total,created_at,is_test) VALUES('2026-12-20','حالة اختبار','R-1','manual','posted','2026-12','جنيه',100,'2026-12-20T00:00:00',0)").run();
const eid2 = D.db.prepare('SELECT MAX(id) m FROM gl_entries').get().m;
insL.run(eid2, 1, '1000', 100, 0);
insL.run(eid2, 2, '2000', 0, 100);
H.ok(cnt('gl_entries') === 1 && cnt('gl_lines') === 2 && orphans() === 0, 'إعادة الزرع: ١ قيد · ٢ سطور · ٠ أيتام', { e: cnt('gl_entries'), l: cnt('gl_lines'), o: orphans() });

// ── ٤) فشل مُحقَن على جدول واحد ⇒ التصفير كله يرجع (مفيش يتيم) ────────────────
D.wipeTable = failLines;
let threw = null;
try { WO.wipeOpsTx([{ t: 'gl_entries', n: 1 }, { t: 'gl_lines', n: 2 }]); } catch (e) { threw = e; }
D.wipeTable = realWipe;
H.ok(!!threw && /فشل جزئيًا/.test(threw.message), 'جدول فشل ⇒ wipeOpsTx بيرمي «فشل جزئيًا» ومش بيكمّل', threw && threw.message);
H.ok(!!threw && /gl_lines/.test(threw.message), 'رسالة الفشل بتسمّي الجدول اللي وقع (gl_lines)', threw && threw.message);
H.ok(cnt('gl_entries') === 1, 'بعد الفشل: القيد رجع مكانه (ROLLBACK) — مش ممسوح', cnt('gl_entries'));
H.ok(cnt('gl_lines') === 2, 'بعد الفشل: السطور لسه موجودة', cnt('gl_lines'));
H.ok(orphans() === 0, 'بعد الفشل: صفر سطور يتيمة (ده اللي كان بيبقى ٢ بالعيب القديم)', orphans());

// ── ٥) المسار السليم: نفس المعاملة بتخلص وبتفضّي الاتنين ─────────────────────
const res = WO.wipeOpsTx([{ t: 'gl_lines', n: 2 }, { t: 'gl_entries', n: 1 }]);
H.ok(cnt('gl_lines') === 0 && cnt('gl_entries') === 0, 'المسح السليم: ٠ سطور · ٠ قيود', { l: cnt('gl_lines'), e: cnt('gl_entries') });
H.ok(orphans() === 0, 'المسح السليم: صفر أيتام', orphans());
H.ok(res.wiped.length === 2 && res.wiped[0].deleted === 2 && res.wiped[1].deleted === 1, 'التقرير بيقول المحذوف لكل جدول: سطور=٢ · قيود=١', res.wiped);

// ── ٦) run() بيستخدم الحاجز نفسه (مش بيكرر الحلقة القديمة) ──────────────────
const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'wipeops.js'), 'utf8');
H.ok(/wipeOpsTx\(p\.ops/.test(src), 'run() بينادي wipeOpsTx — الحاجز واحد مش نسختين', null);

H.done();
