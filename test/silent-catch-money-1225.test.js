'use strict';
// ============================================================================
// SILENT-CATCH-MONEY-1225 — تاني وتالت catch صامت في مسار أرقام فلوس
//
//   ١) journal.js (JOURNAL-INVOICE-SILENT): فشل قراءة الفواتير الصادرة كان catch فاضي → _invOf فاضية
//      → الدفتر يحسب الإجمالي/الضريبة لوحده بدل الفاتورة = رقمين لنفس النقلة (عكس قرار محمد ١٩ ديسمبر).
//      بعد: noteMissingLedger — جدول غايب = معلَّم، أي خطأ تاني بيترمي.
//
//   ٢) paytransfer.js (PAYTRANSFER-EXPIRE-SILENT): فشل إنهاء التحويلات المنتهية كان return 0
//      = «صفر تحويلات منتهية» في السكوت → تحويلات معلّقة تفضل معلّقة بلا رفض.
//      بعد: audit + console.error + رمي.
//
//   بيفشل على الأب df144659 ويعدّي على instinct/journal-audit-1225.
//   node test/silent-catch-money-1225.test.js
// ============================================================================
const H = require('./_evharness').boot('silentcatch');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const origPrepare = D.db.prepare.bind(D.db);

// ---------- ١) journal: فشل قراءة الفواتير الصادرة ----------
{
  const J = require('../journal');
  D.db.prepare = function (sql) {
    const s = String(sql);
    if (/FROM invoices WHERE status IN \('صادرة','مدفوعة'\)/.test(s)) throw new Error('disk I/O error');
    return origPrepare(sql);
  };
  let err = null, out = null;
  try { out = J.build({}); } catch (e) { err = e; }
  ok(!!err, '١) فشل قراءة الفواتير الصادرة بيرمي — مش _invOf فاضية في السكوت', out ? ('returned ' + out.length + ' entries') : 'no throw');
  ok(err && /disk I\/O error/.test(String(err.message)), '١) نفس الخطأ بيطلع زي ما هو (مفيش بلع)', err && err.message);

  // الغياب المسموح: جدول مش موجود = مسجَّل ومعلَّم، مش رمي
  D.db.prepare = function (sql) {
    const s = String(sql);
    if (/FROM invoices WHERE status IN \('صادرة','مدفوعة'\)/.test(s)) throw new Error('no such table: invoices');
    return origPrepare(sql);
  };
  let err2 = null, out2 = null;
  try { out2 = J.build({}); } catch (e) { err2 = e; }
  ok(!err2 && Array.isArray(out2), '١) جدول مش موجود -> الدفتر بيبني عادي (غياب معلَّم)', err2 ? err2.message : (out2 && out2.length));
  ok(!err2 && J.missingLedger().includes('invoices'), '١) والغياب مسجَّل في missingLedger', JSON.stringify(J.missingLedger()));
  D.db.prepare = origPrepare;
}

// ---------- ٢) paytransfer: فشل إنهاء التحويلات المنتهية ----------
{
  const PT = require('../paytransfer');
  D.db.prepare = function (sql) {
    const s = String(sql);
    if (/FROM money_confirms/.test(s)) throw new Error('disk I/O error');
    return origPrepare(sql);
  };
  let err = null, out = null;
  try { out = PT.expireConfirms(); } catch (e) { err = e; }
  D.db.prepare = origPrepare;
  // ٢٦ ديسمبر ٢٠٢٦ (PAYTRANSFER-EXPIRE-ZERO): القرار بقى -1 بدل الرمي — الفشل لسه مش «٠ = مفيش حاجة انتهت».
  ok(!err && out === -1, '٢) فشل الإنهاء بيرجّع -1 — مش ٠ في السكوت', err ? ('threw: ' + err.message) : ('returned ' + out));
  let aud = 0;
  try { aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='client_transfer_expire_failed'").get().c; } catch (e) { aud = -1; }
  ok(aud >= 1, '٢) والفشل متسجل في audit (client_transfer_expire_failed)', aud);

  // الضابط الموجب: القراءة السليمة لسه بترجّع عدد صحيح
  let err3 = null, out3 = null;
  try { out3 = PT.expireConfirms(); } catch (e) { err3 = e; }
  ok(!err3 && typeof out3 === 'number', '٢) قراءة سليمة -> بيرجّع رقم', err3 ? err3.message : out3);
}

try { H.server.close(); } catch (e) { }
console.log(fails ? ('\nFAILED: ' + fails) : '\nOK SILENT-CATCH-MONEY-1225');
process.exit(fails ? 1 : 0);
