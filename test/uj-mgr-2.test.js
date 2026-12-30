'use strict';
// ============================================================================
// UJ-MGR-2 — تقارير المدير من نفس شاشة المدير
//   node test/uj-mgr-2.test.js
//
// العيب اللي بيتقفل: manager/reports (mgrdesk.js) كان موجود ومتوصّل على السيرفر، بس
// صفحة /private/manager/index.html مكانتش بتناديه خالص — التقرير مكانش ظاهر للمدير.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-mgr2');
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
const task = (code, assignee, status, updated_at) => { if (String(status || '').indexOf('مكتملة') >= 0) _proof(code); return ins('tasks', { code, title: code, status, assignee, updated_at, due: updated_at, created_at: updated_at , dept: _dept(assignee), verified_at: updated_at }); };

const mgrId = user('m2-mgr', 'ops_mgr');
user('m2-a', 'operations', { employee: 'M2-A' });
user('m2-b', 'operations', { employee: 'M2-B' });
ins('employees', { code: 'M2-A', name: 'أ', role: 'أوبريشن', status: 'نشط' });
ins('employees', { code: 'M2-B', name: 'ب', role: 'أوبريشن', status: 'نشط' });
// أ: ٣ مكتملة جوه الفترة + ١ مفتوحة  |  ب: ١ مكتملة + ٣ مفتوحة
task('M2-A1', 'M2-A', 'مكتملة', '2026-12-05 09:00');
task('M2-A2', 'M2-A', 'مكتملة', '2026-12-06 09:00');
task('M2-A3', 'M2-A', 'مكتملة', '2026-12-07 09:00');
task('M2-A4', 'M2-A', 'قيد التنفيذ', '2026-12-08 09:00');
task('M2-B1', 'M2-B', 'مكتملة', '2026-12-09 09:00');
task('M2-B2', 'M2-B', 'جديدة', '2026-12-09 09:00');
task('M2-B3', 'M2-B', 'جديدة', '2026-12-09 09:00');
task('M2-B4', 'M2-B', 'جديدة', '2026-12-09 09:00');

const mgr = D.db.prepare('SELECT * FROM users WHERE id=?').get(mgrId);

t('التقرير بيرجع صف لكل عضو في قسمه', () => {
  const r = MD.reports(mgr, { from: '2026-12-01', to: '2026-12-31' });
  ok(r.rows.length === 2, 'عدد الصفوف: ' + r.rows.length);
  ok(r.from === '2026-12-01' && r.to === '2026-12-31', 'الفترة: ' + r.from + ' → ' + r.to);
});
t('الإنتاجية محسوبة من المهام (خلصت ÷ الإجمالي)', () => {
  const r = MD.reports(mgr, { from: '2026-12-01', to: '2026-12-31' });
  const a = r.rows.find((x) => x.username === 'm2-a'); const b = r.rows.find((x) => x.username === 'm2-b');
  ok(a && a.productivity === 75, 'إنتاجية أ: ' + (a && a.productivity));
  ok(b && b.productivity === 25, 'إنتاجية ب: ' + (b && b.productivity));
});
t('الترتيب بالأداء — الأنشط الأول', () => {
  const r = MD.reports(mgr, { from: '2026-12-01', to: '2026-12-31' });
  ok(r.rows[0].username === 'm2-a', 'الأول: ' + r.rows[0].username);
});
t('من غير فترة: آخر ٣٠ يوم افتراضيًا', () => {
  const r = MD.reports(mgr, {});
  const days = Math.round((new Date(r.to) - new Date(r.from)) / 86400000);
  ok(days === 29, 'المدى: ' + days + ' يوم');
});
t('الصفحة بتنادي manager/reports بالفترة', () => {
  const html = fs.readFileSync(path.join(ROOT, 'private', 'manager', 'index.html'), 'utf8');
  ok(/manager\/reports\?from=/.test(html), 'الصفحة مش بتنادي التقرير');
  ok(/id="reports"/.test(html), 'مفيش جدول تقرير في الصفحة');
});
t('الموظف العادي مش بيشوف تقارير المدير', () => {
  const plain = D.db.prepare("SELECT * FROM users WHERE username='m2-a'").get();
  let threw = false; try { MD.reports(plain, {}); } catch (e) { threw = e.status === 403; }
  ok(threw, 'الموظف العادي قدر ياخد تقرير المدير');
});

console.log('\nuj-mgr-2: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
