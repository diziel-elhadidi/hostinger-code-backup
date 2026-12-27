'use strict';
// ============================================================================
// test/credit-notes-silent-skip.behavior.test.js — CREDIT-NOTES-SILENT-SKIP (بند ٧٣)
//   العيب: أي فشل في قراءة `credit_notes` كان بيترمي في `catch { return [] }`
//   ⇒ الإشعارات الدائنة بتختفي من رصيد العميل **بصمت** (الرصيد بيطلع أكبر من الحقيقة).
//   الإصلاح `7fc83f2e`: «الجدول مش موجود» بس هو اللي بيتتخطى، وأي فشل تاني بيطلع للمستدعي.
//   القياس: جدول موجود بأعمدة غلط (فشل حقيقي، مش جدول ناقص) ⇒ الأب بيرجّع صفر سطور، الإصلاح بيرمي.
// ============================================================================
const H = require('./_evharness').boot('cnskip');
const C = require('../compute');

const mk = () => {
  try { H.db.exec('DROP TABLE IF EXISTS credit_notes'); } catch (e) { }
  H.db.exec('CREATE TABLE credit_notes (code TEXT, party TEXT, currency TEXT, issue_date TEXT, subtotal REAL, vat_amount REAL, total REAL, status TEXT)');
  H.db.prepare("INSERT INTO credit_notes (code,party,currency,issue_date,subtotal,vat_amount,total,status) VALUES (?,?,?,?,?,?,?,?)").run('CN-1', 'C1', 'EGP', '2026-12-01', 500, 70, 570, '');
  H.db.prepare("INSERT INTO credit_notes (code,party,currency,issue_date,subtotal,vat_amount,total,status) VALUES (?,?,?,?,?,?,?,?)").run('CN-2', 'C1', 'EGP', '2026-12-02', 100, 14, 114, 'ملغاة');
};

// ١) الحالة السليمة: الإشعار بيدخل بالسالب (تخفيض رصيد العميل) والملغي مابيدخلش
mk();
const good = C.creditNoteLedgerRows();
H.ok(good.length === 1, 'CREDIT-NOTES: إشعار واحد ساري في السطور (الملغي مستبعد)', good.length);
H.ok(good[0] && good[0].total === -570, 'CREDIT-NOTES: الإشعار بيقلل رصيد العميل (‎-570‎)', good[0] && good[0].total);

// ٢) فشل قراءة حقيقي (الجدول موجود بأعمدة ناقصة ⇒ «no such column»، مش «no such table»)
H.db.exec('DROP TABLE credit_notes');
H.db.exec('CREATE TABLE credit_notes (id INTEGER PRIMARY KEY, dummy TEXT)');
let threw = null, silent = null;
try { silent = C.creditNoteLedgerRows(); } catch (e) { threw = e; }
H.ok(threw !== null, 'CREDIT-NOTES: فشل قراءة الإشعارات بيطلع للمستدعي (مش بيتاكل)', threw ? String(threw.message).slice(0, 80) : 'رجّع ' + JSON.stringify(silent).slice(0, 60) + ' بدل ما يرمي');

// ٣) الجدول مش موجود خالص = مفيش إشعارات (سلوك عادي، مش خطأ)
H.db.exec('DROP TABLE credit_notes');
let t2 = null, r2 = null;
try { r2 = C.creditNoteLedgerRows(); } catch (e) { t2 = e; }
H.ok(t2 === null && Array.isArray(r2) && r2.length === 0, 'CREDIT-NOTES: جدول مش موجود = صفر إشعارات من غير ما يقع', t2 ? String(t2.message).slice(0, 60) : JSON.stringify(r2));
H.ok(typeof C.creditNotesSkipped === 'function' && C.creditNotesSkipped() && C.creditNotesSkipped().where === 'credit_notes', 'CREDIT-NOTES: التخطي مسجّل وبيبان للمستدعي (شفافية)', typeof C.creditNotesSkipped === 'function' ? C.creditNotesSkipped() : 'الدالة مش موجودة');

H.done('CREDIT-NOTES-SILENT-SKIP');
