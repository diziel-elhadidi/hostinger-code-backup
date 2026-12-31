'use strict';
// ============================================================================
// DEPT-PLAN-ALERT — تنبيه خطط الأقسام مايشتغلش على عمود مش موجود
//   node test/dept-plan-alert.test.js
//
// البند: الكود بيقرا dept_plans.explained_at؛ لو العمود مش موجود على القاعدة كل
// صف بيتحسب «مش مفسّر» فتطلع تنبيهات كاذبة. التيست بيقيس الحالتين: من غير العمود
// مفيش تنبيهات، وبعد إضافته الصف المتأخر بيظهر ويختفي بعد التفسير.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-deptplan');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const DP = require('../deptplan');
const E = require('../escalation');

// خطة قسم متأخرة عن هدفها — بس من غير عمود explained_at
D.db.exec('DROP TABLE IF EXISTS dept_plans');
D.db.exec('CREATE TABLE dept_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, dept TEXT NOT NULL, period TEXT NOT NULL, target REAL, actual REAL)');
D.db.prepare('INSERT INTO dept_plans(dept,period,target,actual) VALUES(?,?,?,?)').run('المبيعات', E.currentPeriod(), 100000, 40000);

t('من غير عمود explained_at: التتبع مقفول', () => {
  ok(DP.trackingOn(D.db) === false, 'التتبع مفتوح والعمود مش موجود');
});

t('من غير العمود: مفيش تنبيهات كاذبة', () => {
  const rows = E.pending(E.currentPeriod());
  ok(Array.isArray(rows), 'pending مارجعتش مصفوفة');
  ok(rows.length === 0, 'طلعت ' + rows.length + ' تنبيه على عمود مش موجود');
});

t('بعد إضافة العمود: الصف المتأخر بيظهر', () => {
  D.db.exec('ALTER TABLE dept_plans ADD COLUMN explained_at TEXT');
  ok(DP.trackingOn(D.db) === true, 'التتبع لسه مقفول بعد إضافة العمود');
  const rows = E.pending(E.currentPeriod());
  ok(rows.length === 1, 'عدد التنبيهات ' + rows.length);
  ok(rows[0].dept === 'المبيعات', 'القسم غلط: ' + rows[0].dept);
  ok(rows[0].decided === false, 'اتحسب متقرر قبل ما يتقرر');
});

t('بعد التفسير: الصف مايتحسبش محتاج تفسير', () => {
  const row = D.db.prepare('SELECT * FROM dept_plans WHERE dept=?').get('المبيعات');
  ok(DP.needsExplanation(row) === true, 'قبل التفسير المفروض محتاج');
  D.db.prepare('UPDATE dept_plans SET explained_at=? WHERE id=?').run(new Date().toISOString(), row.id);
  const row2 = D.db.prepare('SELECT * FROM dept_plans WHERE id=?').get(row.id);
  ok(DP.needsExplanation(row2) === false, 'بعد التفسير لسه محتاج');
  ok(E.pending(E.currentPeriod()).length === 0, 'التنبيه لسه ظاهر بعد التفسير');
});

t('خطة على الهدف بالظبط مايطلعش عليها تنبيه', () => {
  D.db.prepare('INSERT INTO dept_plans(dept,period,target,actual,explained_at) VALUES(?,?,?,?,NULL)').run('التشغيل', E.currentPeriod(), 50000, 50000);
  const rows = E.pending(E.currentPeriod());
  ok(rows.length === 0, 'خطة مطابقة طلّعت تنبيه');
});

t('الفرق بيتحسب صح (variance)', () => {
  const v = DP.variance(100000, 40000);
  ok(v.diff === -60000, 'الفرق غلط: ' + v.diff);
  ok(v.pct === -60, 'النسبة غلط: ' + v.pct);
  ok(v.under === true && v.over === false, 'اتجاه الفرق غلط');
});

console.log('\nCOUNTER ok=' + pass + ' bad=' + fail);
console.log(fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح');
process.exit(fail ? 1 : 0);
