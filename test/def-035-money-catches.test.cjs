'use strict';
// ============================================================================
// DEF-035 · MONEY-CATCH-COUNTERS — فشل التسجيل في مسار الفلوس مايتبلعش
//
// العيب (تاب «ملاحظات» — DEF-035): تلات catch فاضية اتضافوا بعد تثبيت السقف ٢٣ ديسمبر
//   في collect.js · journal.js · invoices.js — يعني فشل تدقيق/تليمتري في مسار الفلوس
//   بيتبلع في صمت. عدّاد test/money-catches-1223.test.js كان 11/10 · 6/5 · 11/10.
//
// الإصلاح: كل catch من التلاتة بقى بينادي procsafe.note (تسجيل دائم في api-errors.log، مابيرميش).
// التيست ده **سلوكي**: بيفجّر الفشل الحقيقي في كل مسار ويتأكد إنه وصل للمسجّل بكوده —
// مش بيعدّ نص في الملف. (عدّاد السقف في money-catches-1223 لسه شغال كحزام تاني.)
//
// التشغيل: node test/def-035-money-catches.test.cjs
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('def035');
const D = H.D;
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };

// سباي على المسجّل: بنشوف إن مسار الفلوس بينادي procsafe.note بالكود الصح
const calls = [];
{
  const pp = require.resolve(path.join(__dirname, '..', 'procsafe'));
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: {
    alert: () => {}, warn: () => {},
    note: (kind, err, extra) => { calls.push({ kind: String(kind), err: String((err && err.message) || err), extra: extra || {} }); },
  } };
}
const kinds = () => calls.map((c) => c.kind);

(async () => {
// ---------- ١) journal.js: فشل فحص عمود is_test ==========
{
  const J = require('../journal');
  const orig = D.hasTestCol;
  D.hasTestCol = () => { throw new Error('forced-hasTestCol'); };
  let threw = null;
  try { J.build({}); } catch (e) { threw = e; }
  D.hasTestCol = orig;
  ok('journal.build مابيكسرش لما فحص عمود التيست يفشل', threw === null, threw && threw.message);
  ok('فشل فحص عمود التيست اتسجل في المسجّل (notest_filter_check_failed)', kinds().includes('notest_filter_check_failed'), kinds());
}

// ---------- ٢) invoices.js: فشل تدقيق تحذير تصنيف الطرف ----------
{
  const INV = require('../invoices');
  D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run('PT-DEF035', 'طرف بلا تصنيف', 'عميل مباشر', 'نشط', '', D.now());
  D.bump();
  // التحذير المنهجي (٣١ ديسمبر): الزرع لازم يبان في الجدول فعلًا — مفيش اختبار على أرض فاضية
  const _seeded = D.db.prepare('SELECT code FROM parties WHERE code=?').get('PT-DEF035');
  ok('الزرع نزل الجدول فعلًا (SELECT مباشر)', !!_seeded && _seeded.code === 'PT-DEF035', _seeded);
  const origAudit = D.audit;
  D.audit = () => { throw new Error('forced-audit-down'); };
  let threw = null, b = null;
  try { b = INV.assertMoneyAllowed('PT-DEF035'); } catch (e) { threw = e; }
  D.audit = origAudit;
  ok('assertMoneyAllowed مابيرميش لما التدقيق يقع (تحذير مش منع)', threw === null, threw && threw.message);
  const bb = INV.partyMoneyBlock('PT-DEF035');
  ok('والتحذير نفسه اتقرر (الطرف ممنوع فلوس لتصنيفه)', !!(bb && (bb.code === 'PARTY_CLASS_UNKNOWN' || bb.reason === 'PARTY_CLASS_UNKNOWN')), bb);
  ok('فشل تدقيق تحذير التصنيف اتسجل (party_class_warn_audit_failed)', kinds().includes('party_class_warn_audit_failed'), kinds());
}

// ---------- ٣) collect.js: فشل تدقيق محاولة تغيير وضع بوابة الدفع ----------
{
  const C = require('../collect');
  const pa = require('../paygateauth');
  const origCan = pa.canChange;
  pa.canChange = () => false;
  const origAudit = D.audit;
  D.audit = () => { throw new Error('forced-audit-down'); };
  const mkE = (code, msg) => { const e = new Error(msg); e.status = code; return e; };
  let threw = null, sent = null;
  const ctx = {
    req: { method: 'POST', headers: {}, socket: {} }, res: {},
    url: new URL('http://x/api/collect/settings'), p: ['collect', 'settings'], method: 'POST',
    u: { username: 'def035_admin', role: 'admin' },
    send: (res, code, body) => { sent = { code, body }; return true; },
    readBody: async () => ({ service_stop_mode: 'warn' }),
    forbid: (m) => mkE(403, m), bad: (m) => mkE(400, m),
  };
  try { await C.route(ctx); } catch (e) { threw = e; }
  pa.canChange = origCan;
  D.audit = origAudit;
  ok('تغيير وضع بوابة الدفع من غير تصريح = مرفوض (٤٠٣)', !!(threw && threw.status === 403), threw && threw.message);
  ok('وفشل تدقيق المحاولة اتسجل (pay_gate_mode_denied_audit_failed)', kinds().includes('pay_gate_mode_denied_audit_failed'), kinds());
  ok('المسجّل اتنادى ٣ مرات بكود مختلف (مفيش catch بلع)', new Set(kinds()).size === 3, kinds());
}

console.log('\n' + (fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كله نجح (' + pass + ')')));
H.done(null, { pass });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
