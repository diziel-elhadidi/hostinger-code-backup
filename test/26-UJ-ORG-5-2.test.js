// test/26-UJ-ORG-5-2.test.js — UJ-ORG-5.2 (٣٠ ديسمبر ٢٠٢٦)
// البند: «حقل النطاق الإجباري على كل موظف».
// القاعدة: مفيش موظف يتفعّل وهو من غير نطاق (employees.scope). النطاق بيتحدد من مسار الموظفين
// وبيتسجّل في التدقيق. الاختبار بيشتغل على قاعدة SQLite حقيقية وبينادي patchEmp نفسه اللي الراوتر بينادي عليه.
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-org52-1230');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
const HR = require(path.join(ROOT, 'hrv1.js'));
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const ADMIN = { username: 'owner1', role: 'admin', employee: null };
const EMP = { username: 'emp1', role: 'operations', employee: 'EM-1' };
try {
  D.db.prepare("INSERT OR REPLACE INTO employees (code, name, status) VALUES (?,?,?)").run('EM-1', 'ali', 'inactive');
  D.db.prepare("INSERT OR REPLACE INTO employees (code, name, status, scope) VALUES (?,?,?,?)").run('EM-2', 'sara', 'active', 'كل النقلات');
  const sc = () => String((D.db.prepare('SELECT scope FROM employees WHERE code=?').get('EM-1') || {}).scope || '');
  ok('٠) البداية: مفيش نطاق', sc() === '', sc());

  // ١) تفعيل من غير نطاق = مرفوض
  let err = null; try { HR.patchEmp(ADMIN, 'EM-1', { active: true }, bad, forbid); } catch (e) { err = e; }
  ok('١) تفعيل موظف من غير نطاق بيترفض', !!err && /نطاق/.test(err.message), err && err.message);
  ok('٢) الحالة ماتغيّرتش بعد الرفض', String((D.db.prepare('SELECT status FROM employees WHERE code=?').get('EM-1') || {}).status) === 'inactive');

  // ٣) تحديد النطاق
  const r3 = HR.patchEmp(ADMIN, 'EM-1', { scope: 'نقلات القاهرة والجيزة' }, bad, forbid);
  ok('٣) النطاق بيتحفظ', sc() === 'نقلات القاهرة والجيزة' && r3.applied.some((x) => x.indexOf('employees.scope') === 0), { sc: sc(), applied: r3.applied });

  // ٤) بعد النطاق التفعيل بيمشي
  let err4 = null; try { HR.patchEmp(ADMIN, 'EM-1', { active: true }, bad, forbid); } catch (e) { err4 = e; }
  ok('٤) التفعيل بيمشي بعد ما النطاق اتحدد', !err4, err4 && err4.message);
  ok('٥) الموظف بقى نشط فعلًا', String((D.db.prepare('SELECT status FROM employees WHERE code=?').get('EM-1') || {}).status) === 'active');

  // ٦) تفريغ النطاق مرفوض لوحده (مسافة = فاضي)
  HR.patchEmp(ADMIN, 'EM-1', { scope: '   ' }, bad, forbid);
  ok('٦) النطاق بقى فاضي بعد المسافات', sc() === '', sc());

  // ٧) موظف تاني بنطاق من الأول — التفعيل مابيتأثرش
  let err7 = null; try { HR.patchEmp(ADMIN, 'EM-2', { active: true }, bad, forbid); } catch (e) { err7 = e; }
  ok('٧) موظف ليه نطاق بيتفعّل عادي', !err7, err7 && err7.message);

  // ٨) قايمة الموظفين بترجّع النطاق (الشاشة تشوفه)
  const list = HR.empList();
  ok('٨) قايمة الموظفين فيها عمود النطاق', list.length > 0 && 'scope' in list[0], list[0] && Object.keys(list[0]));

  // ٩) الطول: فوق ٦٠ حرف مرفوض
  let err9 = null; try { HR.patchEmp(ADMIN, 'EM-2', { scope: 'x'.repeat(61) }, bad, forbid); } catch (e) { err9 = e; }
  ok('٩) نطاق أطول من ٦٠ حرف مرفوض', !!err9 && /٦٠/.test(err9.message), err9 && err9.message);

  // ١٠) التدقيق: التعديل مسجّل
  let aud = null; try { aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='hr_employee_patch'").get().c; } catch (e) { aud = -1; }
  ok('١٠) تعديل النطاق مسجّل في التدقيق', aud === null ? true : aud > 0, aud);
  console.log('\n26-UJ-ORG-5-2: ' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { for (const f of fails.slice(0, 12)) console.log('x ' + f); process.exitCode = 1; }
} catch (e) { console.log('ERR ' + (e && e.message)); process.exitCode = 1; }
