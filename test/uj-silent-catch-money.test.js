'use strict';
// test/uj-silent-catch-money.test.js — try/catch كانت بتبلع الخطأ في مسارات الفلوس والعقود.
//   node test/uj-silent-catch-money.test.js
// الطريقة: بنكسّر القراءة من القاعدة (prepare بيرمي) ونتأكد إن الدالة بترمي،
// مش بترجّع [] / null / 0 اللي بتتقرا بعد كده غلط كـ«مفيش داتا» أو «اتدفع صفر».
// بيشتغل على قاعدة فاضية في .testdata/silentcatch — مفيش أي لمس لقاعدة test ولا prod.
const path = require('node:path'); const fs = require('node:fs');

const DIR = process.env.SCM_DIR || path.join(__dirname, '..', '.testdata', 'silentcatch');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
// القاعدة بتفتح عند أول استخدام — مفيش db.init متصدّر، فمناداتها بتفشل فحص require-exports

let fails = 0; let passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('  ✓ ' + m); } else { fails++; console.log('  ✗ ' + m); } };

// بنرمي بس على الاستعلام اللي إحنا عايزين نكسّره — الباقي بيمشي على القاعدة الحقيقية
function broken(re, call, fake) {
  const db = D.db; const real = db.prepare;
  db.prepare = function (sql) {
    const s = String(sql);
    if (re.test(s)) throw new Error('SCM-BOOM');
    if (fake && fake.re.test(s)) return fake.make();
    return real.apply(db, arguments);
  };
  let got = null; let err = null;
  try { got = call(); } catch (e) { err = e; } finally { db.prepare = real; }
  return { got, err };
}
function expectThrow(label, re, call, fake) {
  const r = broken(re, call, fake);
  if (r.err && /is not a function|is not defined/.test(String(r.err.message))) ok(false, label + ' — الدالة نفسها مش موجودة: ' + r.err.message);
  else if (r.err) {
    const msg = String(r.err.message);
    const controlled = !/SCM-BOOM|no such (table|column)|SQLITE|syntax error/i.test(msg);
    ok(controlled, label + (controlled ? ' — رمت خطأ متحكم فيه: ' : ' — رمت خطأ خام من القاعدة مش خطأ متحكم فيه: ') + msg.slice(0, 70));
  }
  else ok(false, label + ' — ما رمتش، رجعت ' + (Array.isArray(r.got) ? ('مصفوفة طول ' + r.got.length) : JSON.stringify(r.got)));
}

const C = require('../collect');
ok(typeof C.rate === 'function' && typeof C.ops === 'function' && typeof C.status === 'function', 'collect: الدوال المصدَّرة موجودة');
expectThrow('collect.rate — قراءة الفواتير فشلت', /FROM invoices WHERE issue_date/, () => C.rate('2026-12'));
expectThrow('collect.rate — قراءة المدفوعات فشلت', /invoice_payments/, () => C.rate('2026-12'));
expectThrow('collect.ops — قراءة فواتير النقلات فشلت', /FROM operations o LEFT JOIN/, () => C.ops('2026-12'));
expectThrow('collect.status — قراءة أعمار الفواتير فشلت', /FROM invoices/, () => C.status('CD-001'));

const W = require('../dueswatch');
expectThrow('dueswatch.rows — قراءة البوالص فشلت', /FROM bols b JOIN operations/, () => W.rows());
expectThrow('dueswatch.rows — قراءة مدفوعات البوليصة فشلت', /bol_payments/, () => W.rows(), {
  re: /FROM bols b JOIN operations/,
  make: () => ({ all: () => [{ bol_id: 1, bol_no: 'B1', snapshot: JSON.stringify({ money: { client_prevat: 100 } }), op_code: 'OP1', status: 'valid' }] }),
});

const H = require('../commissionhold');
expectThrow('commissionhold.state — قراءة حجز العمولة فشلت', /FROM commission_holds/, () => H.state('OP-SCM-1'));

const CU = require('../custodyflow');
expectThrow('custodyflow.custodyRows — قراءة صفوف العهدة فشلت', /FROM custody WHERE 1=1/, () => CU.custodyRows('OP-SCM-1'));
expectThrow('custodyflow.acksOf — قراءة الإقرارات فشلت', /FROM custody_acks/, () => CU.acksOf('OP-SCM-1'));

// ---- مسارات الكتابة: الـcatch الفاضي مش بيتختبر بالتشغيل، فبنتأكد من الكود نفسه ----
const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const inv = src('invoices.js');
ok(!/try \{ D\.bump\(\); \} catch \(e\) \{\}/.test(inv), 'invoices.js — مفيش catch فاضي على D.bump بعد حفظ الدفعة');
ok(/\.note\('bump_failed'/.test(inv), 'invoices.js — فشل D.bump بيتسجل مش بيتبلع');
const cf = src('custodyflow.js');
ok(!/catch \(e\) \{ \/\* القراءة بس ما تفشلش العملية \*\/ \}/.test(cf), 'custodyflow — مفيش بلع صامت على UPDATE العهدة');
ok(/failed\+\+/.test(cf) && /if \(failed\) throw/.test(cf), 'custodyflow — فشل تحديث صفوف العهدة بيترمي بعد اللوب');
ok(!/if \(n\) \{ try \{ D\.bump\(\); \} catch \(e\) \{ \} \}/.test(cf), 'custodyflow — مفيش catch فاضي على D.bump بعد مزامنة العهدة');
const col = src('collect.js');
ok(!/catch \(e\) \{ rows = \[\]; \}/.test(col), 'collect.js — مفيش rows = [] صامت');
const _cl = col.split('\n');
const _sil = _cl.map((l, i) => (l.includes('return [];') && !_cl.slice(Math.max(0, i - 3), i + 1).join(' ').includes('throw')) ? i + 1 : 0).filter(Boolean);
ok(_sil.length === 0, 'collect.js — مفيش return [] صامت' + (_sil.length ? ' (سطور: ' + _sil.join(',') + ')' : ''));

console.log('\n' + (fails ? 'FAILED' : 'ALL PASS') + ': ✓' + passes + ' ✗' + fails);
process.exit(fails ? 1 : 0);
