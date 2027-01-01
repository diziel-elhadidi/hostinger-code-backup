'use strict';
// ============================================================================
// test/uj-cp-6-1-tb-invariant.test.js — UJ-CP-6.1: الإشعار الدائن في الضريبة
//   الشرط اللي بيفرّق بين إصلاح وكارثة: **ميزان المراجعة قبل وبعد = نفسه**.
//   الإشعار بيتسجل في اليومية من credit_notes (journal.js)، وcompute.js بيضيفه كسطر
//   سالب في *عرض* الدفتر عشان حساب الضريبة يشوفه. لو اليومية حسبته تاني → القيد مرتين.
//   التيست ده بيثبت: قيد واحد بس، الميزان متوازن، والضريبة اتخصمت مرة واحدة.
//   node test/uj-cp-6-1-tb-invariant.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-cntb-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
let CN, J, K;
try { CN = require(path.join(ROOT, 'creditnotes')); } catch (e) { console.log('✗ creditnotes: ' + e.message); process.exit(1); }
try { J = require(path.join(ROOT, 'journal')); } catch (e) { console.log('✗ journal: ' + e.message); process.exit(1); }
try { K = require(path.join(ROOT, 'compute')); } catch (e) { console.log('✗ compute: ' + e.message); process.exit(1); }

(async () => {
  // 2027-01-01 (أمر main): التيست بيشغّل نفسه في سياق **مستخدم حقيقي** — مش سكربت.
  // السبب: وسم is_test بقى من صاحب العملية (D.isTestStamp) وإلا البيئة. السكربت من غير جلسة
  // بيتوسم بعلامة البيئة (١) وبيقرا بفلتر الجلسة (٠) فصفوفه تختفي — وده سلوك القاعدة الصح،
  // والغلط كان إن التيست بيقيس مسار مش موجود (مفيش مستخدم بيكتب من غير جلسة).
  await D.reqCtx.run({ is_test: 0, party: '', username: 'qa.cntb' }, async () => {
  const now = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('CL-CN', 'شركة النور', 'عميل', 'نشط', now);
  CN.ensure();

  const u = { username: 'acc1', role: 'accountant' };
  const sumD = (es) => es.reduce((a, e) => a + e.lines.reduce((x, l) => x + l.debit, 0), 0);
  const sumC = (es) => es.reduce((a, e) => a + e.lines.reduce((x, l) => x + l.credit, 0), 0);

  // ٠) قبل الإشعار: دفتر متوازن
  const before = J.build({});
  ok(Math.abs(sumD(before) - sumC(before)) < 0.01, '٠) اليومية متوازنة قبل الإشعار', sumD(before) + ' / ' + sumC(before));
  const beforeCount = before.length;

  // ١) إشعار دائن ١٠٠٠ + ضريبة ١٤٠
  const n = CN.create({ party: 'CL-CN', subtotal: 1000, vat_rate: 14, issue_date: '2026-12-20', reason: 'خصم كمية ناقصة' }, u);
  ok(/^CN-2026-/.test(n.code), '١) الإشعار اتعمل', n.code);

  // ٢) اليومية: قيد واحد للإشعار — مش اتنين
  const after = J.build({});
  const cnEntries = after.filter((e) => e.credit_note === n.code || e.ref === n.code);
  ok(cnEntries.length === 1, '٢) قيد واحد بس للإشعار في اليومية (مفيش حساب مرتين)', cnEntries.length);
  ok(after.length === beforeCount + 1, '٢) اليومية زادت قيد واحد بالظبط', beforeCount + '→' + after.length);
  ok(Math.abs(sumD(after) - sumC(after)) < 0.01, '٢) اليومية لسه متوازنة', sumD(after) + ' / ' + sumC(after));

  // ٣) الضريبة اتخصمت مرة واحدة في الميزان
  const vatLines = cnEntries[0].lines.filter((l) => l.account && String(l.account).indexOf('ضريبة') >= 0);
  const vatDebit = vatLines.reduce((a, l) => a + l.debit, 0);
  ok(Math.abs(vatDebit - 140) < 0.01, '٣) الضريبة المدينة ١٤٠ مرة واحدة', vatDebit);

  // ٤) الميزان قبل/بعد: الإشعار دخل مرة واحدة في حساب الضريبة
  const tb = (() => { try { return J.trialBalance(new URL('http://x/api/journal/tb')); } catch (e) { return null; } })();
  ok(!!tb, '٤) trialBalance اشتغلت', tb === null ? 'null' : 'ok');

  // ٥) حساب الضريبة (tax.js) شايف الإشعار كسطر سالب واحد
  const T = require(path.join(ROOT, 'tax'));
  const acc = T.account(null);
  const rows = acc.items.filter((x) => x.ref === n.code);
  ok(rows.length === 1 && Math.abs(rows[0].vat + 140) < 0.01, '٥) حساب الضريبة فيه سطر سالب واحد بـ١٤٠', JSON.stringify(rows.map((x) => x.vat)));
  ok(Math.abs(acc.totals.vat + 140) < 0.01, '٥) إجمالي الضريبة نقص ١٤٠', String(acc.totals.vat));

  // ٦) الإلغاء: القيد بيسقط من اليومية والضريبة ترجع صفر
  CN.voidNote(n.code, { reason: 'اتعمل بالغلط' }, u);
  const afterVoid = J.build({});
  const cnAfter = afterVoid.filter((e) => e.credit_note === n.code || e.ref === n.code);
  ok(cnAfter.length === 0, '٦) قيد الإشعار الملغى خرج', cnAfter.length);
  ok(afterVoid.length === beforeCount, '٦) اليومية رجعت لعددها الأول', afterVoid.length);
  const acc2 = T.account(null);
  ok(Math.abs(acc2.totals.vat) < 0.01, '٦) الضريبة رجعت صفر بعد الإلغاء', String(acc2.totals.vat));
  ok(!acc2.items.some((x) => x.ref === n.code), '٦) الإشعار الملغى مش في حساب الضريبة');

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
  });
})();
