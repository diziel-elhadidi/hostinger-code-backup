'use strict';
// ============================================================================
// UJ-HR-9 — قرارات قسم الموظفين وسجلها: القرار بيتسجل على الموظف نفسه،
// سجل توثيقي (مين سجّله وامتى)، مفيش حذف، والصلاحية لمسؤول قسم الـHR والإدارة.
//   node test/uj-hr-decisions.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujhrdec');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.BOOTFP_DB = path.join(DIR, 'app.db');

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
      drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
      envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const DC = require('../decisions');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const throws = (fn, frag, m) => { let e = null; try { fn(); } catch (x) { e = x; } ok(e && String(e.message).includes(frag), m || ('ما رفضش / رسالة غير متوقعة: ' + (e && e.message))); };

D.db.prepare("INSERT INTO employees(code,name,role,status,created_at) VALUES(?,?,?,?,?)").run('EM-1', 'منى سعيد', 'موظف', 'نشط', D.now());
D.db.prepare("INSERT INTO employees(code,name,role,status,created_at) VALUES(?,?,?,?,?)").run('EM-2', 'حسن فتحي', 'موظف', 'نشط', D.now());

(async () => {
  let decId = null;

  await t('UJ-HR-9 قرار قسم الموظفين بيتسجل على الموظف نفسه وباسم اللي سجّله', () => {
    const r = DC.save({ dept: 'hr', subject: 'EM-1', kind: 'ترقية', title: 'ترقية منى لمسؤول تعيينات', status: 'معتمد', owner: 'مدير الـHR', due_on: '2027-01-15' }, 'hr-qa', bad);
    ok(r && r.id > 0 && r.dept === 'hr', 'القرار ماتحفظش: ' + JSON.stringify(r));
    decId = r.id;
    const row = D.db.prepare('SELECT * FROM dept_decisions WHERE id=?').get(decId);
    ok(row.subject === 'EM-1', 'القرار مش على الموظف: ' + row.subject);
    ok(row.by === 'hr-qa' && !!row.created_at, 'السجل ناقص مين سجّل وامتى: ' + JSON.stringify({ by: row.by, at: row.created_at }));
  });

  await t('UJ-HR-9 السجل بيرجّع القرار مع اسم الموظف ونوعه وحالته', () => {
    const rows = DC.list('hr');
    const row = rows.find((x) => x.id === decId);
    ok(row, 'القرار مش في سجل القسم');
    ok(row.subject_name === 'منى سعيد', 'اسم الموظف مش راجع: ' + row.subject_name);
    ok(row.kind === 'ترقية' && row.status === 'معتمد', 'النوع/الحالة: ' + row.kind + ' · ' + row.status);
    ok(row.overdue === false, 'قرار مستحق في المستقبل اتحسب متأخر');
  });

  await t('UJ-HR-9 قرار HR على غير موظف بيترفض', () => {
    throws(() => DC.save({ dept: 'hr', subject: 'مش-موظف', kind: 'ترقية', title: 'x', status: 'معتمد', owner: 'م', due_on: '2027-01-15' }, 'hr-qa', bad), 'اختار موظف صحيح');
    throws(() => DC.save({ dept: 'hr', subject: '', kind: 'ترقية', title: 'x', status: 'معتمد', owner: 'م', due_on: '2027-01-15' }, 'hr-qa', bad), 'اختار الموظف');
  });

  await t('UJ-HR-9 أنواع قرارات الـHR معروفة (تعيين · ترقية · إنهاء خدمة · راتب · جزاء)', () => {
    const K = DC.KINDS.hr || [];
    for (const k of ['تعيين', 'ترقية', 'إنهاء خدمة', 'تعديل راتب', 'إنذار', 'جزاء']) ok(K.includes(k), 'نوع ناقص: ' + k);
  });

  await t('UJ-HR-9 تعديل القرار بيسجل الحالة القديمة والجديدة ومين عدّل', () => {
    const r = DC.save({ id: decId, dept: 'hr', subject: 'EM-1', kind: 'ترقية', title: 'ترقية منى لمسؤول تعيينات', status: 'منفذ', owner: 'مدير الـHR', due_on: '2027-01-15' }, 'hr-mgr', bad);
    ok(r && r.from === 'معتمد', 'الحالة القديمة مش مسجلة: ' + JSON.stringify(r));
    const row = D.db.prepare('SELECT * FROM dept_decisions WHERE id=?').get(decId);
    ok(row.status === 'منفذ' && row.by === 'hr-mgr' && !!row.updated_at, 'التعديل مش مسجل: ' + JSON.stringify({ st: row.status, by: row.by, at: row.updated_at }));
    const rows = DC.list('hr');
    ok(rows.filter((x) => x.id === decId).length === 1, 'التعديل عمل صف مكرر في السجل');
  });

  await t('UJ-HR-9 السجل توثيقي: مفيش حذف للقرارات', () => {
    ok(typeof DC.del === 'undefined' && typeof DC.remove === 'undefined', 'فيه دالة حذف متصدّرة من decisions.js');
    const src = fs.readFileSync(path.join(__dirname, '..', 'decisions.js'), 'utf8');
    ok(!/DELETE\s+FROM\s+dept_decisions/i.test(src), 'فيه DELETE على سجل القرارات في decisions.js');
  });

  await t('UJ-HR-9 صلاحية الكتابة: الإدارة ومسؤول قسم الـHR بس', () => {
    ok(DC.canWrite({ role: 'admin', username: 'a' }, 'hr') === true, 'الأدمن مش قادر يكتب');
    ok(DC.canWrite({ role: 'executive', username: 'e' }, 'hr') === true, 'التنفيذي مش قادر يكتب');
    ok(DC.canWrite({ role: 'sales', username: 's' }, 'hr') === false, 'السيلز بيقدر يكتب قرارات HR');
    ok(DC.canWrite({ role: 'portal', username: 'h1' }, 'hr') === false, 'دور HR لوحده (من غير تعيين) بيقدر يكتب');
    D.db.prepare("INSERT INTO dept_staff(dept,username,level,p_add,p_edit,p_del,p_dec,set_by,set_at) VALUES('hr','h1','sub',0,0,0,1,'admin',?)").run(D.now());
    ok(DC.canWrite({ role: 'portal', username: 'h1' }, 'hr') === true, 'مسؤول القرارات المعيّن مش قادر يسجل قرار');
  });

  await t('UJ-HR-9 الراوت بيسجل القرار في سجل التدقيق وبيبعته لشاشة القسم', () => {
    const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    ok(/D\.audit\(u\.username, 'dept_decision'/.test(srv), 'الراوت مش بيسجل قرار القسم في التدقيق');
    ok(/emps: dept === 'hr' \? D\.db\.prepare\('SELECT code,name FROM employees/.test(srv), 'شاشة HR مش بترجع قايمة الموظفين للاختيار');
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
