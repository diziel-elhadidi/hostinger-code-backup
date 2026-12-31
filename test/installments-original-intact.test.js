'use strict';
// ============================================================================
// test/installments-original-intact.test.js — حماية موديول «تقسيط العملاء» الأصلي
//   الملف installments.js هو موديول التقسيط الأصلي (العروض · الجدول · التأخير · التفعيل/الإلغاء/السداد)
//   والملف الجديد لخطط التزام الأقساط اسمه debtplans.js بجداوله ومساره.
//   التيست ده بيثبت إن الأصلي رجع سليم وشغال بعد الحادثة، وإن الملفين مش متلاخبطين.
//   node test/installments-original-intact.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
const D = {
  db, DATA_DIR: '/tmp/dz-test-data', dir: '/tmp/dz-test-data',
  now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getSettings: () => ({}), getRow: () => null,
  noTest: () => '', tx: (f) => f(),
};
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: D };

let ORIG;
try { ORIG = require(process.env.ORIG_INSTALLMENTS_JS || '../installments'); } catch (e) { console.log('✗ تحميل installments فشل: ' + e.message); process.exit(1); }

// ١) الموديول الأصلي بمخرجاته القديمة — ومش موديول خطط الالتزام
ok(typeof ORIG.quote === 'function' && typeof ORIG.buildSchedule === 'function' && typeof ORIG.lateFee === 'function', '١) الموديول الأصلي رجع بواجهته: quote · buildSchedule · lateFee');
ok(typeof ORIG.route === 'function' && typeof ORIG.ensure === 'function', '١) راوت و ensure موجودين');
ok(typeof ORIG.createPlan !== 'function' && typeof ORIG.exposureOf !== 'function', '١) موديول خطط الالتزام مش متلخبط جوه الأصلي');

// ٢) جداول الموديول الأصلي بتتعمل
ORIG.ensure();
const tbls = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
ok(tbls.has('installment_plans') && tbls.has('installment_schedule'), '٢) جداول الموديول الأصلي اتعملت', [...tbls].join(','));

// ٣) الحساب: الإجمالي = النقدي × (1 + النسبة الشهرية × الشهور)
{ const g = ORIG.quote({ cash: 10000, feePct: 2.5, months: 12 });   // الافتراضي gross_up: النقدي ÷ (1 − النسبة×الشهور)
  ok(Math.abs(Number(g.total) - 14285.71) < 0.02, '٣) gross_up: ١٠٠٠٠ ÷ (1 − 0.3) = ١٤٢٨٥.٧١', String(g.total));
  ok(Math.abs(Number(g.monthly) - 1190.48) < 0.02, '٣) القسط الشهري = الإجمالي ÷ ١٢', String(g.monthly));
  const m = ORIG.quote({ cash: 10000, feePct: 2.5, months: 12, method: 'markup' });
  ok(Math.abs(Number(m.total) - 13000) < 0.01, '٣) markup: ١٠٠٠٠ × (1 + 0.3) = ١٣٠٠٠', String(m.total));
  let threw = false; try { ORIG.quote({ cash: 0, feePct: 2, months: 12 }); } catch (e) { threw = true; }
  ok(threw, '٣) السعر النقدي صفر بيترفض'); }

// ٤) الجدول: ١٢ قسط مجموعهم = الإجمالي
{ const rows = ORIG.buildSchedule({ total: 14285.71, months: 12, activatedOn: '2026-12-01', dueDay: 1, firstDue: '2027-01-01' });
  ok(Array.isArray(rows) && rows.length === 12, '٤) ١٢ قسط', Array.isArray(rows) ? String(rows.length) : typeof rows);
  const sum = rows.reduce((a, r) => a + Number(r.amount || 0), 0);
  ok(Math.abs(sum - 14285.71) < 0.02, '٤) مجموع الأقساط = الإجمالي', String(Math.round(sum * 100) / 100));
  ok(rows[0].due_date === '2027-01-01' && rows[11].due_date === '2027-12-01', '٤) أول وآخر استحقاق صح', rows[0].due_date + ' → ' + rows[11].due_date); }

// ٥) يوم الاستحقاق ثابت ولو الشهر أقصر
ok(ORIG.addMonthsSameDay('2027-01-31', 31, 1) === '2027-02-28' || ORIG.addMonthsSameDay('2027-01-31', 31, 1) === '2027-02-29', '٥) ٣١ يناير + شهر = آخر يوم في فبراير', ORIG.addMonthsSameDay('2027-01-31', 31, 1));

// ٦) تعويض التأخير: بيتحسب بعد المهلة وبس
{ const f0 = ORIG.lateFee({ amount: 1000, dueDate: '2026-12-01', paidDate: '2026-12-04', pctMonthly: 2, graceDays: 5 });
  ok(Number(f0) === 0, '٦) قبل المهلة مفيش تعويض', String(f0));
  const f1 = ORIG.lateFee({ amount: 1000, dueDate: '2026-12-01', paidDate: '2026-12-16', pctMonthly: 2, graceDays: 5 });
  ok(Math.abs(Number(f1) - 6.67) < 0.02, '٦) ١٠٠٠ متأخر ١٠ يوم بعد المهلة × ٢٪ شهري = ٦.٦٧', String(f1));
  const f2 = ORIG.lateFee({ amount: 1000, dueDate: '2026-12-01', paidDate: '2026-12-06', pctMonthly: 2, graceDays: 5 });
  ok(Number(f2) === 0, '٦) يوم المهلة نفسه مفيش تعويض', String(f2)); }

// ٧) الملفين منفصلين: الملفات والمسارات
{ const dir = path.join(__dirname, '..');
  const origSrc = fs.readFileSync(path.join(dir, 'installments.js'), 'utf8');
  const newSrc = fs.readFileSync(path.join(dir, 'debtplans.js'), 'utf8');
  ok(/installment_schedule/.test(origSrc) && /installment_plans/.test(origSrc), '٧) installments.js لسه فيه جداوله الأصلية');
  ok(/debt_plans/.test(newSrc) && /debt_installments/.test(newSrc) && /debt-plans/.test(newSrc), '٧) debtplans.js بجداوله ومساره الجديد');
  ok(!/debt_plans/.test(origSrc) && !/installment_schedule/.test(newSrc), '٧) مفيش تلوث بين الملفين'); }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
