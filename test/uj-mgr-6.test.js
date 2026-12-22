'use strict';
// ============================================================================
// UJ-MGR-6 — متابعة فريقه من شاشة المدير
//   node test/uj-mgr-6.test.js
//
// العيب اللي بيتقفل: mgrdesk.followTeam + /api/manager/team موجودين، بس صفحة المدير مكانتش
// بتناديهم — قسم المتابعة مكانش موجود خالص (كانت بتعرض صفوف الفريق من screen بس).
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-mgr6');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
// 2026-12-22: closeguard بيمنع إقفال بند من غير دليل في task_proofs (قرار محمد ١٩ ديسمبر) — الفيكستشر بيسجّل الدليل، فالجدول لازم يكون موجود بعشرة أعمدة زي برود.
try { D.db.exec("CREATE TABLE IF NOT EXISTS task_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER, task_code TEXT, kind TEXT NOT NULL, ref TEXT, note TEXT, \"by\" TEXT, at TEXT, screen_no TEXT, button_no TEXT)"); } catch (e) { console.error('task_proofs: ' + e.message); }
const MD = require('../mgrdesk');
const ROOT = path.join(__dirname, '..');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com' }, opts || {})); }
// 2026-12-22: closeguard (قرار محمد 2026-12-19) بوابة على مستوى القاعدة — مفيش إقفال بند من غير
// لقطة شاشة مربوطة بالبند (task_proofs kind=file وامتداد صورة). الفيكستشر كان بيحط «مكتملة» على
// طول فبقى محجوب بالـtrigger. الحل: دليل مصوّر أول، وبعده البند. مفيش try/catch بيخفي عيب:
// لو الدليل مااتسجلش، التيست يفشل بصوت عالي.
const _proof = (code) => D.db.prepare("INSERT INTO task_proofs(task_code,kind,ref,note,by,at,screen_no,button_no) VALUES(?,?,?,?,?,?,?,?)")
  .run(code, 'file', code + '.png', 'لقطة اختبار', 'test', new Date().toISOString(), '91', '1');
const _dept = (a) => { const r = D.db.prepare('SELECT role FROM users WHERE employee=?').get(a); return (r && r.role) || 'operations'; };
const task = (code, assignee, status, updated_at, due) => { if (String(status || '').indexOf('مكتملة') >= 0) _proof(code); return ins('tasks', { code, title: code, status, assignee, updated_at, due, created_at: updated_at , dept: _dept(assignee), verified_at: updated_at }); };

const mgrId = user('m6-mgr', 'ops_mgr');
user('m6-late', 'operations', { employee: 'M6-L' });      // متأخر
user('m6-quiet', 'operations', { employee: 'M6-Q' });     // مفيش نشاط
user('m6-ok', 'operations', { employee: 'M6-O' });        // سليم
for (const [c, n] of [['M6-L', 'متأخر'], ['M6-Q', 'هادي'], ['M6-O', 'سليم']]) ins('employees', { code: c, name: n, role: 'أوبريشن', status: 'نشط' });
task('M6-1', 'M6-L', 'قيد التنفيذ', '2026-12-20 09:00', '2026-01-01');   // متأخرة
task('M6-2', 'M6-O', 'مكتملة', '2026-12-20 09:00', '2026-12-19');
ins('audit', { at: '2026-12-20 10:00', user: 'm6-ok', action: 'login', entity: 'users', code: 'm6-ok' });

const mgr = D.db.prepare('SELECT * FROM users WHERE id=?').get(mgrId);

t('قسم المتابعة بيرجّع الأعضاء اللي محتاجين وقفة بس', () => {
  const f = MD.followTeam(mgr);
  const names = f.attention.map((m) => m.username).sort();
  ok(names.includes('m6-late'), 'المتأخر مش في القائمة');
  ok(names.includes('m6-quiet'), 'الهادي (مفيش نشاط) مش في القائمة');
  ok(!names.includes('m6-ok'), 'السليم دخل القائمة غلط');
  ok(f.team.length === 3, 'الفريق كله: ' + f.team.length);
});
t('المتأخر متسجل بسبب مهام متأخرة', () => {
  const f = MD.followTeam(mgr);
  const late = f.attention.find((m) => m.username === 'm6-late');
  ok(late && late.tasks_overdue === 1, 'متأخرة: ' + (late && late.tasks_overdue));
});
t('الهادي متسجل إن مفيش نشاط', () => {
  const f = MD.followTeam(mgr);
  const q = f.attention.find((m) => m.username === 'm6-quiet');
  ok(q && !q.last_action, 'آخر حركة: ' + JSON.stringify(q && q.last_action));
});
t('الصفحة فيها قسم متابعة بينادي manager/team', () => {
  const html = fs.readFileSync(path.join(ROOT, 'private', 'manager', 'index.html'), 'utf8');
  ok(/id="attention"/.test(html), 'مفيش جدول متابعة في الصفحة');
  ok(/api\('manager\/team'\)/.test(html), 'الصفحة مش بتنادي manager/team');
});
t('الموظف العادي مش بياخد متابعة الفريق', () => {
  const plain = D.db.prepare("SELECT * FROM users WHERE username='m6-ok'").get();
  let threw = false; try { MD.followTeam(plain); } catch (e) { threw = e.status === 403; }
  ok(threw, 'الموظف العادي قدر ياخد متابعة الفريق');
});

console.log('\nuj-mgr-6: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
