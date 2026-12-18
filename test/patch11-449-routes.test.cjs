'use strict';
// اختبار مسار حقيقي على قاعدة فاضية: بوابة المرتبات (بند 11) + حد العارضة (بند 449).
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert');

const DIR = path.join(__dirname, '..', '.testdata11449');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) },
};

const D = require('../db');
const HR = require('../hr');

const mkUser = (username, role, employee) => {
  D.db.prepare("INSERT INTO users(username,role,active,employee,name) VALUES(?,?,1,?,?)").run(username, role, employee || null, username);
  return D.db.prepare('SELECT * FROM users WHERE username=?').get(username);
};
const mkEmp = (name) => { D.insert('employees', { name, role: 'operations', status: 'نشط' }, 'test'); return D.db.prepare('SELECT * FROM employees ORDER BY rowid DESC LIMIT 1').get(); };

let captured = null;
const ctx = (p, method, u, body, query) => ({
  req: {}, res: {},
  url: new URL('http://x/api/hr/' + p.join('/') + (query ? '?' + query : '')),
  p: ['hr', ...p], method, u,
  send: (res, status, payload) => { captured = { status, payload }; return true; },
  readBody: async () => body || {},
  bad: (m) => Object.assign(new Error(m), { http: 400 }),
  forbid: (m) => Object.assign(new Error(m || 'ممنوع'), { http: 403 }),
  nf: (m) => Object.assign(new Error(m || 'مش موجود'), { http: 404 }),
});

(async () => {
  let pass = 0, fail = 0;
  const t = async (name, fn) => { try { await fn(); pass++; console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); } };

  const emp = mkEmp('موظف اختبار');
  const admin = mkUser('admin1', 'admin');
  const acc = mkUser('acc1', 'accountant');
  D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('leave_casual_max_days','6')").run();

  await t('بند 11: GET /api/hr/payroll بيرجع الشهر وصفوف الموظفين (200)', async () => {
    captured = null;
    await HR.route(ctx(['payroll'], 'GET', acc, null, 'month=2026-11'));
    assert.ok(captured, 'مفيش رد');
    assert.equal(captured.status, 200);
    assert.equal(captured.payload.month, '2026-11');
    assert.ok(Array.isArray(captured.payload.rows));
    assert.ok(captured.payload.rows.some((r) => r.emp === emp.code), 'الموظف مش في الصفوف');
  });

  await t('بند 11: موظف مش مالية على المرتبات → 403', async () => {
    const ops = mkUser('ops1', 'operations');
    await assert.rejects(() => HR.route(ctx(['payroll'], 'GET', ops, null)), /مالية/);
  });

  await t('بند 11: ترحيل مرتب بالاعتماد بيرجع id وصافي ومصروف', async () => {
    D.db.prepare('INSERT OR REPLACE INTO hr_pay(emp,salary,comm_basis,comm_pct,comm_fixed) VALUES(?,?,?,?,?)').run(emp.code, 2600, 'بدون', 0, 0);
    captured = null;
    await HR.route(ctx(['payroll'], 'POST', admin, { emp: emp.code, month: '2026-11' }));
    assert.equal(captured.status, 200);
    assert.ok(captured.payload.id > 0);
    assert.ok('net' in captured.payload);
  });

  await t('بند 449: عارضة 7 أيام بترفض والرسالة فيها الحد', async () => {
    await assert.rejects(
      () => HR.route(ctx(['leaves'], 'POST', admin, { emp: emp.code, kind: 'عارضة', from_date: '2026-12-01', to_date: '2026-12-07' })),
      /أقصاها 6/,
    );
  });

  await t('بند 449: عارضة 6 أيام بتعدي', async () => {
    captured = null;
    await HR.route(ctx(['leaves'], 'POST', admin, { emp: emp.code, kind: 'عارضة', from_date: '2026-12-10', to_date: '2026-12-15' }));
    assert.equal(captured.status, 200);
    assert.equal(captured.payload.days, 6);
  });

  await t('بند 449: تغيير الإعداد لـ3 بيرفض 4 أيام', async () => {
    D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('leave_casual_max_days','3')").run();
    await assert.rejects(
      () => HR.route(ctx(['leaves'], 'POST', admin, { emp: emp.code, kind: 'عارضة', from_date: '2027-01-05', to_date: '2027-01-08' })),
      /أقصاها 3/,
    );
  });

  await t('بند 449: من غير إعداد، العارضة بتعدي (مفيش رقم في الكود)', async () => {
    D.db.prepare("DELETE FROM settings WHERE k='leave_casual_max_days'").run();
    captured = null;
    await HR.route(ctx(['leaves'], 'POST', admin, { emp: emp.code, kind: 'عارضة', from_date: '2027-02-01', to_date: '2027-02-07' }));
    assert.equal(captured.status, 200);
  });

  console.log(`\n${pass} pass · ${fail} fail`);
  process.exit(fail ? 1 : 0);
})();
