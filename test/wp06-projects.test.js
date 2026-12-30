'use strict';
// ============================================================================
// WP-06 — مشاريع العميل: كيان وشاشة وعزل
//   DATA_DIR=/dev/shm/wp06-test node -r <preload> test/wp06-projects.test.js
// بيزرع عميلين + ٣ مشاريع + نقلات + دفتر حسابات، ويشغّل السيرفر نفسه، ويتأكد من:
//   ١) المشروع بقى ليه عميل ومكان وأدوار مطلوبة (meta + الأعمدة)
//   ٢) قايمة/تفاصيل/إضافة مشروع من البوابة عبر /api/portal/projects
//   ٣) العزل: عميل مايشوفش مشروع عميل تاني، والموظف المسند لمشروع مايشوفش غيره
//   ٤) ربط الموظف بصلاحية على مشروع (project_members) + نطاق الستاف في scope.js
//   ٥) تجميع النقلات والفلوس على المشروع (projagg) = مصدر واحد للبوابة والمكتب
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); } else console.log('✓ ' + label); };
const eq = (got, want, label) => ok(String(got) === String(want), label, { got, want });

// 2026-12-20: التيست بيجهّز مجلد بياناته بنفسه (زي test/portal-projects-212) — CI مابيمررش DATA_DIR
// على الـCI: مجلد بيانات دريل (اسمه dz-test- + ملف .drill) جوه RUNNER_TEMP، وتفعيل استثناء CI
// عشان السيرفر اللي التيست بيشغّله كعملية لوحده يعدي envguard. بره الـCI: مجلد في الهوم.
const _ciRoot = process.env.RUNNER_TEMP || process.env.GITHUB_WORKSPACE || '';
const DIR = process.env.WP06_DIR || path.join(_ciRoot || require('node:os').homedir(), 'dz-test-wp06');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
if (_ciRoot) process.env.DZ_ENVGUARD_CI = '1';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const PORT = 3199;
process.env.PORT = String(PORT);

const D = require('../db');
// 2026-12-20: كود الدخول بالبريد بيقفل مسار كلمة السر في التيست (زي s47-rulings) — السيرفر بيبعت كود ومابيديش جلسة.
D.setSetting('portal_login_otp', false); D.setSetting('staff_login_otp', false);
const M = require('../meta');
const now = D.now();
const h = D.hashPw('Test12345');

function party(code, name, type, phone) {
  const row = { code, name, type, phone, status: 'نشط', approval: 'معتمد', created_at: now };
  const keys = Object.keys(row);
  D.db.prepare('INSERT OR REPLACE INTO parties(' + keys.map(k => '"' + k + '"').join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map(k => row[k]));
}
function user(username, name, partyCode, perms) {
  // must_change=0 صريح: من غيره تسجيل الدخول بيرجع «لازم تغيّر كلمة المرور» من غير جلسة (زي portal-projects-212)
  D.db.prepare('INSERT INTO users(username,name,role,salt,hash,active,must_change,created_at,party,perms,email) VALUES(?,?,?,?,?,1,0,?,?,?,?)')
    .run(username, name, 'portal', h.salt, h.hash, now, partyCode, JSON.stringify(perms), username + '@example.com');
}
function row(table, code, data) {
  const full = Object.assign({ code, created_at: now }, data);
  const keys = Object.keys(full);
  D.db.prepare('INSERT INTO "' + table + '"(' + keys.map(k => '"' + k + '"').join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map(k => full[k]));
}

// ---- ١) الكيان: المشروع ليه عميل + مكان + أدوار مطلوبة ----
const pf = (M.entities.projects.fields || []).map(f => f.k);
ok(pf.includes('client'), 'المشروع ليه حقل العميل في meta.js', pf);
ok(pf.includes('place'), 'المشروع ليه حقل المكان', pf);
ok(pf.includes('roles_required'), 'المشروع ليه حقل الأدوار المطلوبة', pf);
ok(!!M.entities.project_members, 'كيان project_members موجود', Object.keys(M.entities).filter(k => k === 'project_members'));
const pcols = D.db.prepare('PRAGMA table_info(projects)').all().map(c => c.name);
ok(pcols.includes('client') && pcols.includes('place') && pcols.includes('roles_required'), 'الأعمدة اتعملت في القاعدة', pcols);

// ---- بيانات ----
party('C-001', 'شركة النيل', 'عميل مباشر', '01000000001');
party('C-002', 'مصنع الدلتا', 'عميل مباشر', '01000000004');
party('S-001', 'أسطول الشرق', 'مورد', '01000000002');
user('t-ownerA', 'مسؤول النيل', 'C-001', { accounts: true, owner: true, request: true });
user('t-memberA', 'موظف النيل', 'C-001', { member: true, accounts: true });
user('t-ownerB', 'مسؤول الدلتا', 'C-002', { accounts: true, owner: true });

row('projects', 'PJ-T1', { name: 'مشروع النيل ١', client: 'C-001', status: 'نشط', place: 'العاشر من رمضان', roles_required: 'مدير مشروع,مشتريات', created_by: 'test' });
row('projects', 'PJ-T2', { name: 'مشروع النيل ٢', client: 'C-001', status: 'نشط', place: 'الإسكندرية', roles_required: 'تشغيل', created_by: 'test' });
row('projects', 'PJ-T3', { name: 'مشروع الدلتا', client: 'C-002', status: 'نشط', place: 'طنطا', created_by: 'test' });
row('trucks', 'T-T1', { head_plate: 'س ط ص 1234', supplier: 'S-001', type: 'تريلا ستارة', tons: 40, status: 'متاحة', approval: 'معتمد' });
row('offers', 'OF-T1', { date: '2026-12-01', client: 'C-001', project: 'PJ-T1', from_place: 'القاهرة', to_place: 'العاشر', cargo: 'أسمنت', tons: 20, status: 'تم الاتفاق', approval: 'معتمد' });
row('offers', 'OF-T2', { date: '2026-12-02', client: 'C-001', project: 'PJ-T2', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حاويات', tons: 25, status: 'تم الاتفاق', approval: 'معتمد' });
row('offers', 'OF-T3', { date: '2026-12-03', client: 'C-002', project: 'PJ-T3', from_place: 'طنطا', to_place: 'القاهرة', cargo: 'أغذية', tons: 15, status: 'تم الاتفاق', approval: 'معتمد' });
row('operations', 'OP-T1', { offer: 'OF-T1', truck: 'T-T1', status: 'تم التسليم', start_date: '2026-12-05', tons: 20, c_rate: 100, s_rate: 80, approval: 'معتمد' });
row('operations', 'OP-T2', { offer: 'OF-T2', truck: 'T-T1', status: 'في الطريق', start_date: '2026-12-08', tons: 25, c_rate: 120, s_rate: 90, approval: 'معتمد' });
row('operations', 'OP-T3', { offer: 'OF-T3', truck: 'T-T1', status: 'تم التسليم', start_date: '2026-12-09', tons: 15, c_rate: 110, s_rate: 85, approval: 'معتمد' });
row('ledger', 'LG-T1', { date: '2026-12-06', type: 'فاتورة عميل', party: 'C-001', operation: 'OP-T1', net: 100 });
row('ledger', 'LG-T2', { date: '2026-12-12', type: 'تحصيل من عميل', party: 'C-001', operation: 'OP-T1', net: 40 });
D.db.prepare("INSERT INTO project_members(project,username,member_name,role,perms,active,created_at) VALUES(?,?,?,?,?,?,?)").run('PJ-T1', 't-memberA', 'موظف النيل', 'مشرف موقع', 'trips,money', 'نعم', now);
D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,created_at,email) VALUES(?,?,?,?,?,1,?,?)").run('t-staff', 'موظف تشغيل', 'operations', h.salt, h.hash, now, 't-staff@gmail.com');
D.db.prepare("INSERT INTO project_members(project,username,member_name,role,perms,active,created_at) VALUES(?,?,?,?,?,?,?)").run('PJ-T1', 't-staff', 'موظف تشغيل', 'تشغيل', 'trips', 'نعم', now);

// ---- ٢) تجميع المشروع (projagg) ----
const PA = require('../projagg');
const K = require('../compute');
const c = K.computeAll();
const s1 = PA.summary(c, c.maps.prj ? c.maps.prj.get('PJ-T1') : c.R.projects.find(p => p.code === 'PJ-T1'));
eq(s1.trips.total, 1, 'تجميع: PJ-T1 فيه نقلة واحدة');
eq(s1.trips.delivered, 1, 'تجميع: PJ-T1 النقلة اتسلمت');
eq(s1.money.paid, 40, 'تجميع: المتحصّل على PJ-T1 = 40');
ok(s1.money.invoiced > 0, 'تجميع: المحسوب على PJ-T1 أكبر من صفر', s1.money);
eq(s1.roles_required.join('|'), 'مدير مشروع|مشتريات', 'تجميع: الأدوار المطلوبة راجعة قايمة');

// ---- ٣) نطاق الستاف في scope.js ----
const SC = require('../scope');
const staffU = { id: 9001, username: 't-staff', role: 'operations' };
const otherU = { id: 9002, username: 't-other', role: 'operations' };
ok(SC.see('operations', c.maps.ops.get('OP-T1'), staffU, c) === true, 'نطاق الستاف: الموظف شايف نقلة مشروعه');
ok(SC.see('operations', c.maps.ops.get('OP-T2'), staffU, c) === false, 'نطاق الستاف: مش شايف نقلة مشروع تاني');
ok(SC.see('operations', c.maps.ops.get('OP-T2'), otherU, c) === true, 'نطاق الستاف: الموظف غير المسند زي الأول (مفيش تقييد)');

// ---- ٤) البوابة: قايمة/تفاصيل/عزل/إسناد ----
// السيرفر بيسمع جوه if (require.main === module) — فلازم يتشغّل كعملية لوحده
const { spawn } = require('node:child_process');
const srvArgs = []; if (process.env.WP06_PRELOAD) srvArgs.push('-r', process.env.WP06_PRELOAD);
srvArgs.push(path.join(__dirname, '..', 'server.js'));
const srv = spawn(process.execPath, srvArgs, { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { PORT: String(PORT) }), stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const stop = () => { try { srv.kill(); } catch (e) {} };
process.on('exit', stop);
(async () => {
  // 2026-12-21: البيئة دي بتمنع اللوكال — منسجّل SKIP بدل فشل كاذب
  if (!(await require('./_loopback').available())) { console.log(require('./_loopback').skipMsg('بوابة المشاريع')); process.exit(2); }   // ENV-BLOCKS-LOCALHOST: ٢ = SKIP عند run-all (كان ٠ = «نجاح بصفر فحص»)
  let up = false;
  for (let i = 0; i < 120; i++) { try { const r = await fetch('http://127.0.0.1:' + PORT + '/api/health'); if (r.ok) { up = true; break; } } catch (e) {} await sleep(250); }
  if (!up) { console.log('✗ السيرفر ماشتغلش على ' + PORT); stop(); process.exit(1); }
  const J = { 'content-type': 'application/json', 'x-requested-with': 'app' };
  const login = async (un) => {
    const r = await fetch('http://127.0.0.1:' + PORT + '/api/login', { method: 'POST', headers: J, body: JSON.stringify({ username: un, password: 'Test12345' }) });
    const ck = (r.headers.getSetCookie() || []).map(x => x.split(';')[0]).join('; ');
    if (!ck) { let t = ''; try { t = await r.text(); } catch (e) {} console.log('LOGIN FAIL ' + un + ' status=' + r.status + ' body=' + String(t).slice(0, 200)); }
    return ck;
  };
  const req = async (method, p, ck, body) => { const r = await fetch('http://127.0.0.1:' + PORT + p, { method, headers: Object.assign({ cookie: ck }, J), body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { status: r.status, j, t }; };

  const ckA = await login('t-ownerA'), ckM = await login('t-memberA'), ckB = await login('t-ownerB');
  ok(!!ckA && !!ckM && !!ckB, 'دخول حسابات البوابة', [ckA.length, ckM.length, ckB.length]);

  const listA = await req('GET', '/api/portal/projects', ckA);
  ok(Array.isArray(listA.j && listA.j.projects) && listA.j.projects.length === 2, 'المفوَّض بيشوف مشاريع عميله بس (٢)', { status: listA.status, body: String(listA.t || '').slice(0, 300) });
  ok(listA.j.projects.every(p => p.place && 'roles_required' in p && 'trips' in p), 'القايمة فيها المكان والأدوار والتجميع', listA.j.projects[0]);

  const detA = await req('GET', '/api/portal/projects/PJ-T1', ckA);
  eq(detA.status, 200, 'تفاصيل مشروعه: 200');
  eq(detA.j.trips.total, 1, 'التفاصيل فيها نقلات المشروع');
  ok(Array.isArray(detA.j.trips_list) && detA.j.trips_list.length === 1, 'قايمة النقلات في التفاصيل');

  const foreign = await req('GET', '/api/portal/projects/PJ-T3', ckA);
  eq(foreign.status, 404, 'مشروع عميل تاني = 404 (عزل)');

  const listM = await req('GET', '/api/portal/projects', ckM);
  eq(listM.j.projects.length, 1, 'الموظف المسند لمشروع واحد بيشوف مشروع واحد');
  eq(listM.j.projects[0].code, 'PJ-T1', 'الموظف شايف مشروعه الصح');
  eq((await req('GET', '/api/portal/projects/PJ-T2', ckM)).status, 403, 'الموظف مش بيقرا مشروع تاني = 403');

  const homeM = await req('GET', '/api/portal/home', ckM);
  eq((homeM.j.shipments || []).length, 1, 'نقلات الموظف في الرئيسية = نقلات مشروعه بس');

  const created = await req('POST', '/api/portal/projects', ckA, { name: 'مشروع اختبار', place: 'طنطا', roles_required: ['مدير مشروع', 'حسابات'] });
  eq(created.status, 200, 'إنشاء مشروع من البوابة');
  const newP = await req('GET', '/api/portal/projects/' + created.j.code, ckA);
  eq(newP.j.place, 'طنطا', 'المكان اتحفظ');
  eq(newP.j.roles_required.join('|'), 'مدير مشروع|حسابات', 'الأدوار المطلوبة اتحفظت');

  const team = await req('GET', '/api/portal/projects/PJ-T2/team', ckA);
  ok(team.status === 200 && Array.isArray(team.j.members), 'شاشة فريق المشروع للمفوَّض', team.status);
  const addM = await req('POST', '/api/portal/projects/PJ-T2/team', ckA, { username: 't-memberA', role: 'حسابات', perms: ['trips'] });
  ok(addM.status === 200 && addM.j.team.some(t => t.username === 't-memberA'), 'إسناد موظف على مشروع', addM.j && addM.j.team);
  eq((await req('GET', '/api/portal/projects', ckM)).j.projects.length, 2, 'الموظف بقى شايف مشروعين بعد الإسناد');
  eq((await req('GET', '/api/portal/projects/PJ-T2/team', ckM)).status, 403, 'الموظف مش بيدير فريق المشروع = 403');

  console.log(fails ? '\nFAILED ' + fails : '\nكل الاختبارات نجحت');
  stop();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('خطأ في الاختبار:', e && e.stack || e); stop(); process.exit(1); });
