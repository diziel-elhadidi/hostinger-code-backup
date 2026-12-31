'use strict';
// ============================================================================
// UJ-ORG-3 — تسلسل الإبلاغ
//   node test/uj-org-3-escalation.test.js
//
// البند: القسم المتأخر بيتصعّد للإدارة العليا، والقرار بيتسجل لكل قسم/أسبوع
// (قرار واحد لكل قسم في الأسبوع)، والقرار لازم يكون من القايمة وسببه مكتوب.
// التيست بينادي escalation.js الحقيقي: DECISIONS · weekOf · decide · setPlan ·
// plans · route · route2 على قاعدة بيانات حقيقية.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { const r = fn(); if (r && typeof r.then === 'function') throw new Error('async'); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-org3');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const E = require('../escalation');

const tryErr = (fn) => { try { fn(); return null; } catch (e) { return e; } };

t('قايمة القرارات الأربعة', () => {
  ok(Array.isArray(E.DECISIONS) && E.DECISIONS.length === 4, 'عدد القرارات غلط: ' + E.DECISIONS.length);
  for (const d of ['خطة تعويض', 'تمديد بسبب', 'إعادة توزيع موارد', 'إغلاق الفرق']) ok(E.DECISIONS.includes(d), 'قرار ناقص: ' + d);
});

t('الأسبوع بيتحسب بالشكل YYYY-Www', () => {
  ok(/^\d{4}-W\d{2}$/.test(E.weekOf('2026-12-31')), 'شكل الأسبوع غلط: ' + E.weekOf('2026-12-31'));
  ok(E.weekOf('2026-12-31') === E.weekOf('2026-12-29'), 'نفس الأسبوع اتحسب مرتين مختلفين');
  ok(E.weekOf('2026-12-31') !== E.weekOf('2027-01-07'), 'أسبوعين متتاليين اتحسبوا واحد');
  ok(/^\d{4}-W\d{2}$/.test(E.currentPeriod()), 'الأسبوع الحالي غلط');
});

t('القرار بيرفض: قسم فاضي · قرار مش في القايمة · سبب قصير', () => {
  ok(tryErr(() => E.decide({ period: '2026-W01', decision: 'خطة تعويض', reason: 'سبب واضح جدا هنا' })) !== null, 'قسم فاضي اتقبل');
  ok(tryErr(() => E.decide({ dept: 'المبيعات', period: '2026-W01', decision: 'قرار من عندي', reason: 'سبب واضح جدا هنا' })) !== null, 'قرار بره القايمة اتقبل');
  ok(tryErr(() => E.decide({ dept: 'المبيعات', period: '2026-W01', decision: 'خطة تعويض', reason: 'قصير' })) !== null, 'سبب قصير اتقبل');
});

t('قرار صحيح بيتسجل ويتقرا من القاعدة', () => {
  const r = E.decide({ dept: 'المبيعات', period: '2026-W01', decision: 'خطة تعويض', reason: 'الفريق ناقص سواقين الشهر ده', user: { username: 'admin' } });
  ok(r.ok === true && r.period === '2026-W01', 'القرار ماتسجلش: ' + JSON.stringify(r));
  const row = D.db.prepare('SELECT * FROM dept_escalations WHERE dept=? AND period=?').get('المبيعات', '2026-W01');
  ok(row && row.decision === 'خطة تعويض', 'الصف مش في القاعدة');
  ok(row.by === 'admin', 'مين قرر مش متسجل: ' + row.by);
});

t('قرار واحد لكل قسم في الأسبوع — التعديل بيستبدل مش بيضيف', () => {
  E.decide({ dept: 'المبيعات', period: '2026-W01', decision: 'تمديد بسبب', reason: 'السبب اتغيّر بعد مراجعة الأرقام', user: { username: 'exec' } });
  const rows = D.db.prepare('SELECT * FROM dept_escalations WHERE dept=? AND period=?').all('المبيعات', '2026-W01');
  ok(rows.length === 1, 'بقى فيه ' + rows.length + ' قرار لنفس القسم/الأسبوع');
  ok(rows[0].decision === 'تمديد بسبب' && rows[0].by === 'exec', 'التعديل ماتسجلش');
});

t('القرارات بتتسجل في التدقيق', () => {
  const rows = D.db.prepare("SELECT * FROM audit WHERE action='dept_escalation'").all();
  ok(rows.length >= 2, 'التدقيق مفيهوش القرارات: ' + rows.length);
});

t('خطة القسم: بترفض شهر بشكل غلط وهدف سالب', () => {
  ok(tryErr(() => E.setPlan({ dept: 'المبيعات', period: '12-2026', target: 100 })) !== null, 'شهر بشكل غلط اتقبل');
  ok(tryErr(() => E.setPlan({ dept: 'المبيعات', period: '2026-12', target: -5 })) !== null, 'هدف سالب اتقبل');
  ok(tryErr(() => E.setPlan({ period: '2026-12', target: 100 })) !== null, 'قسم فاضي اتقبل');
});

t('خطة القسم بتتسجل وبتتحدّث (هدف واحد لكل قسم/شهر)', () => {
  ok(E.setPlan({ dept: 'المبيعات', period: '2026-12', target: 500000, user: { username: 'admin' } }).ok === true, 'الخطة ماتسجلتش');
  E.setPlan({ dept: 'المبيعات', period: '2026-12', target: 650000, user: { username: 'admin' } });
  const rows = E.plans('2026-12').filter((r) => r.dept === 'المبيعات');
  ok(rows.length === 1, 'بقى فيه ' + rows.length + ' خطة لنفس القسم/الشهر');
  ok(Number(rows[0].target) === 650000, 'الهدف ماتحدّثش: ' + rows[0].target);
});

const rejectOf = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };
const ctxOf = (role, p, method) => ({
  req: { url: '/api/' + p[0] + '?period=2026-W01', method, headers: {} }, res: {},
  p, method, u: { role }, send: () => { }, readBody: async () => ({ dept: 'المبيعات', period: '2026-12', target: 1 }),
  forbid: (m) => Object.assign(new Error(m), { status: 403 }),
  bad: (m) => Object.assign(new Error(m), { status: 400 }),
  nf: () => Object.assign(new Error('nf'), { status: 404 }),
});

(async () => {
  let e1 = null, e2 = null, okAdmin = false, okMgr = false;
  try { e1 = await rejectOf(() => E.route(ctxOf('sales', ['escalations'], 'GET'))); } catch (x) { }
  try { e2 = await rejectOf(() => E.route2(ctxOf('driver', ['dept-plan'], 'POST'))); } catch (x) { }
  try { okAdmin = (await E.route(ctxOf('admin', ['escalations'], 'GET'))) === true; } catch (x) { okAdmin = false; }
  try { okMgr = (await E.route2(ctxOf('sales_mgr', ['dept-plan'], 'GET'))) === true; } catch (x) { okMgr = false; }

  if (e1 && e1.status === 403) { console.log('✓ التصعيد للإدارة العليا بس (route)'); pass++; }
  else { console.log('✗ التصعيد للإدارة العليا بس (route) — دور المبيعات عدّى'); fail++; }
  if (okAdmin) { console.log('✓ الإدارة العليا بتقرا التصعيد'); pass++; }
  else { console.log('✗ الإدارة العليا بتقرا التصعيد — مارجعتش true'); fail++; }
  if (e2 && e2.status === 403) { console.log('✓ مسار خطة القسم بيرفض غير المديرين'); pass++; }
  else { console.log('✗ مسار خطة القسم بيرفض غير المديرين — السواق عدّى'); fail++; }
  if (okMgr) { console.log('✓ مدير المبيعات بيقرا خطة القسم'); pass++; }
  else { console.log('✗ مدير المبيعات بيقرا خطة القسم'); fail++; }

  console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
  process.exit(fail ? 1 : 0);
})();
