'use strict';
// ============================================================================
// UJ-MGR-1 — شاشة المدير: فريقه وتقريره لفترة (من/إلى) ومن غير بيانات قسم تاني
//   node test/uj-mgr-1.test.js
//
// العيب اللي بيتقفل: صفحة /private/manager/index.html كانت بتنادي manager/screen من غير from/to
// فمكانش فيه تقرير لفترة خالص، والصفحة نفسها مكانتش متربطة في قايمة الداشبورد.
// التيست بيشتغل على قاعدة حقيقية: قسمين، ومدير قسم التشغيل بيشوف فريقه هو بس، والفترة بتفلتر.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-mgr1');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
// 2026-12-22: closeguard بيمنع إقفال بند من غير دليل في task_proofs (قرار محمد ١٩ ديسمبر) — الفيكستشر بيسجّل الدليل، فالجدول لازم يكون موجود بعشرة أعمدة زي برود.
try { D.db.exec("CREATE TABLE IF NOT EXISTS task_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER, task_code TEXT, kind TEXT NOT NULL, ref TEXT, note TEXT, \"by\" TEXT, at TEXT, screen_no TEXT, button_no TEXT)"); } catch (e) { console.error('task_proofs: ' + e.message); }
const MD = require('../mgrdesk');
const { loadAllowed } = require('./_navgate');

const ROOT = path.join(__dirname, '..');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role, opts) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com' }, opts || {})); }
function emp(code, name, role) { return ins('employees', { code, name, role, status: 'نشط' }); }
const row = (id) => D.db.prepare('SELECT * FROM users WHERE id=?').get(id);

// ---- الفيكستشر: قسم التشغيل (مدير + ٢ موظفين) وقسم المبيعات (موظف واحد) ----
const opsMgr = user('m1-opsmgr', 'ops_mgr');
const e1 = emp('M1-E1', 'موظف تشغيل ١', 'أوبريشن'); const e2 = emp('M1-E2', 'موظف تشغيل ٢', 'أوبريشن'); const e3 = emp('M1-E3', 'موظف مبيعات', 'سيلز');
user('m1-op1', 'operations', { employee: 'M1-E1' });
user('m1-op2', 'operations', { employee: 'M1-E2' });
user('m1-sales', 'sales', { employee: 'M1-E3' });

const tcol = cols('tasks');
// 2026-12-22: closeguard (قرار محمد 2026-12-19) بوابة على مستوى القاعدة — مفيش إقفال بند من غير
// لقطة شاشة مربوطة بالبند (task_proofs kind=file وامتداد صورة). الفيكستشر كان بيحط «مكتملة» على
// طول فبقى محجوب بالـtrigger. الحل: دليل مصوّر أول، وبعده البند. مفيش try/catch بيخفي عيب:
// لو الدليل مااتسجلش، التيست يفشل بصوت عالي.
const _proof = (code) => D.db.prepare("INSERT INTO task_proofs(task_code,kind,ref,note,by,at,screen_no,button_no) VALUES(?,?,?,?,?,?,?,?)")
  .run(code, 'file', code + '.png', 'لقطة اختبار', 'test', new Date().toISOString(), '91', '1');
const _dept = (a) => { const r = D.db.prepare('SELECT role FROM users WHERE employee=?').get(a); return (r && r.role) || 'operations'; };
const task = (code, assignee, status, updated_at, due) => { if (String(status || '').indexOf('مكتملة') >= 0) _proof(code); return ins('tasks', { code, title: code, status, assignee, updated_at, due, created_at: updated_at , dept: _dept(assignee), verified_at: updated_at }); };

// موظف ١: مهمة خلصت جوه الفترة + مهمة خلصت برّاها + مهمة مفتوحة متأخرة
task('M1-T1', 'M1-E1', 'مكتملة', '2026-12-10 10:00', '2026-12-09');
task('M1-T2', 'M1-E1', 'مكتملة', '2026-10-01 10:00', '2026-09-30');
task('M1-T3', 'M1-E1', 'قيد التنفيذ', '2026-12-11 10:00', '2026-01-01');
// موظف ٢: مهمة مكتملة جوه الفترة
task('M1-T4', 'M1-E2', 'مكتملة', '2026-12-12 10:00', '2026-12-11');
// المبيعات: مهمة مكتملة جوه الفترة — مكانت تتعدّ في تقرير مدير التشغيل
task('M1-T5', 'M1-E3', 'مكتملة', '2026-12-12 10:00', '2026-12-11');

const mgr = row(opsMgr);

t('المدير بيشوف فريقه هو بس — مش قسم تاني', () => {
  const s = MD.screen(mgr, { from: '2026-12-01', to: '2026-12-31' });
  const names = s.team.map((m) => m.username).sort();
  ok(names.join(',') === 'm1-op1,m1-op2', 'الفريق: ' + names.join(','));
  ok(s.team.every((m) => m.username !== 'm1-sales'), 'موظف المبيعات دخل في فريق التشغيل');
  ok(s.manager.dept === 'operations', 'القسم: ' + s.manager.dept);
});

t('الفترة (من/إلى) بتفلتر «خلصت» — مش كل التاريخ', () => {
  const inside = MD.screen(mgr, { from: '2026-12-01', to: '2026-12-31' });
  ok(inside.totals.tasks_done === 2, 'المتوقع ٢ مكتملة جوه ديسمبر — طلع ' + inside.totals.tasks_done);
  const wide = MD.screen(mgr, { from: '2026-09-01', to: '2026-12-31' });
  ok(wide.totals.tasks_done === 3, 'المتوقع ٣ على المدى الواسع — طلع ' + wide.totals.tasks_done);
});

t('المهام المفتوحة والمتأخرة بتتحسب صح', () => {
  const s = MD.screen(mgr, { from: '2026-12-01', to: '2026-12-31' });
  ok(s.totals.tasks_open === 1, 'مفتوحة: ' + s.totals.tasks_open);
  ok(s.totals.tasks_overdue === 1, 'متأخرة: ' + s.totals.tasks_overdue);
});

t('الموظف العادي مش بيفتح شاشة المدير', () => {
  const plain = row(D.db.prepare("SELECT id FROM users WHERE username='m1-op1'").get().id);
  let threw = false; try { MD.screen(plain, {}); } catch (e) { threw = e.status === 403; }
  ok(threw, 'الموظف العادي قدر يفتح الشاشة');
});

t('الصفحة بتطلب manager/screen بالفترة', () => {
  const html = fs.readFileSync(path.join(ROOT, 'private', 'manager', 'index.html'), 'utf8');
  ok(/manager\/screen\?from=/.test(html), 'الصفحة مش بتبعت from/to');
});

t('شاشة المدير مربوطة في قايمة الداشبورد للمدير بس', () => {
  const g = loadAllowed(ROOT);
  ok(g.allowed({ role: 'operations', role_full: 'ops_mgr', manager: true })('mgrdesk'), 'المدير مش شايف اللينك');
  ok(!g.allowed({ role: 'operations' })('mgrdesk'), 'الموظف العادي شايف اللينك');
  ok(/['"]?mgrdesk['"]?\s*:\s*'\/private\/manager\/index\.html'/.test((g.src.match(/const EXT_SCREENS = \{([^}]*)\}/) || [])[1] || ''), 'لينك الشاشة مش متوصل بالصفحة (EXT_SCREENS)', (g.src.match(/const EXT_SCREENS = \{([^}]*)\}/) || [])[1] ? 'ok' : 'no map');
});

console.log('\nuj-mgr-1: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
