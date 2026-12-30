// test/27-UJ-ORG-3.test.js — UJ-ORG-3 (٣٠ ديسمبر ٢٠٢٦)
// البند: «تسلسل الإبلاغ». employees.manager_code موجود في السكيما من الأول — اللي كان ناقص التحقق:
// المدير موجود · مفيش موظف مدير نفسه · مفيش دايرة مقفولة (A يتبع B وB يتبع A).
// الاختبار على SQLite حقيقي وبينادي patchEmp نفسه اللي الراوتر بينادي عليه.
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-org3-1230');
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
const tryPatch = (code, body) => { try { HR.patchEmp(ADMIN, code, body, bad, forbid); return null; } catch (e) { return e; } };
const mgr = (c) => String((D.db.prepare('SELECT manager_code FROM employees WHERE code=?').get(c) || {}).manager_code || '');
try {
  for (const c of ['EM-A', 'EM-B', 'EM-C']) D.db.prepare("INSERT OR REPLACE INTO employees (code, name, status, scope) VALUES (?,?,?,?)").run(c, c, 'active', 'كل النقلات');

  // ١) تعيين مدير موجود — لو الراوت بيرفض الحقل من الأصل، بنسجّلها فشل مش انهيار
  const e1 = tryPatch('EM-A', { manager: 'EM-B' });
  ok('٠) المسار بيقبل حقل المدير', !e1, e1 && e1.message);
  ok('١) المدير بيتحفظ', mgr('EM-A') === 'EM-B', mgr('EM-A'));

  // ٢) مدير مش موجود
  const e2 = tryPatch('EM-C', { manager: 'EM-ZZZ' });
  ok('٢) مدير مش موجود بيترفض', !!e2 && /مش موجود/.test(e2.message), e2 && e2.message);
  ok('٣) مفيش كتابة بعد الرفض', mgr('EM-C') === '', mgr('EM-C'));

  // ٤) موظف مدير نفسه
  const e4 = tryPatch('EM-C', { manager: 'EM-C' });
  ok('٤) موظف مدير نفسه بيترفض', !!e4 && /مدير نفسه/.test(e4.message), e4 && e4.message);

  // ٥) دايرة مقفولة: EM-B يتبع EM-A وEM-A بيتبع EM-B
  const e5 = tryPatch('EM-B', { manager: 'EM-A' });
  ok('٥) الدايرة المقفولة بتترفض', !!e5 && /مقفول/.test(e5.message), e5 && e5.message);
  ok('٦) EM-B مازال من غير مدير', mgr('EM-B') === '', mgr('EM-B'));

  // ٧) سلسلة أطول: C→A و A→B مسموحة (مفيش دايرة)
  const e7 = tryPatch('EM-C', { manager: 'EM-A' });
  ok('٦.١) سلسلة سليمة مرفوضة؟ لأ', !e7, e7 && e7.message);
  ok('٧) سلسلة من ٣ مستويات مسموحة', mgr('EM-C') === 'EM-A' && mgr('EM-A') === 'EM-B', { c: mgr('EM-C'), a: mgr('EM-A') });

  // ٨) تفريغ المدير
  const e8 = tryPatch('EM-A', { manager: '' });
  ok('٧.١) تفريغ المدير مرفوض؟ لأ', !e8, e8 && e8.message);
  ok('٨) تفريغ المدير بيمشي', mgr('EM-A') === '', mgr('EM-A'));

  // ٩) القايمة بتعرض المدير
  const l = HR.empList();
  ok('٩) قايمة الموظفين فيها المدير', l.length > 0 && 'manager' in l[0], l[0] && Object.keys(l[0]));

  // ١٠) التدقيق مسجّل
  const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='hr_employee_patch'").get().c;
  ok('١٠) التعديل مسجّل في التدقيق', aud > 0, aud);
  console.log('\n27-UJ-ORG-3: ' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { for (const f of fails.slice(0, 12)) console.log('x ' + f); process.exitCode = 1; }
} catch (e) { console.log('ERR ' + (e && e.message)); process.exitCode = 1; }
