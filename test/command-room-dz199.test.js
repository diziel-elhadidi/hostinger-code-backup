'use strict';
/* ============================================================================
 * test/command-room-dz199.test.js — غرفة القيادة DZ-199 (T-0841..T-0844)
 * الاختبار بيمشي على الراوتر نفسه (زي ما الكلاينت بينادي)، مش على دوال داخلية،
 * عشان يثبت إن الحماية على الخادم مش على الواجهة.
 * تشغيل: node test/command-room-dz199.test.js
 * ========================================================================== */
const assert = require('node:assert');
const D = require('../db');
const CR = require('../commandroom');
const SC = require('../sheetconnector');

let pass = 0, fail = 0;
const results = [];
function t(name, fn) { try { fn(); pass++; results.push('PASS  ' + name); } catch (e) { fail++; results.push('FAIL  ' + name + '  → ' + (e && e.message)); } }
async function ta(name, fn) { try { await fn(); pass++; results.push('PASS  ' + name); } catch (e) { fail++; results.push('FAIL  ' + name + '  → ' + (e && e.message)); } }

function fakeRes() {
  const r = { status: 0, body: null, headers: {} };
  r.writeHead = (s, h) => { r.status = s; Object.assign(r.headers, h || {}); };
  r.end = (b) => { try { r.body = b ? JSON.parse(b) : null; } catch (e) { r.body = b; } };
  return r;
}
const send = (res, status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); return true; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m || 'not found'); e.status = 404; return e; };
async function call(mod, u, method, path, body) {
  const url = new URL('http://x/api/' + path);
  const req = { url: url.pathname + url.search, method, headers: {} };
  const res = fakeRes();
  const readBody = async () => body || {};
  try {
    const handled = await mod.route({ req, res, p: url.pathname.replace(/^\/api\//, '').split('/').filter(Boolean).map(decodeURIComponent), method, u, send, readBody, bad, forbid, nf, url });
    return { handled: !!handled, status: res.status, body: res.body };
  } catch (e) { return { handled: false, status: e.status || 500, error: e.message, code: e.code || null }; }
}

const COMPANY = String((D.getSettings() || {}).company_name || 'ديزل');
const DEPT_Q = 'الجودة والامتثال', DEPT_OPS = 'التشغيل';
const owner = { username: 'qa.owner', name: 'مالك', role: 'admin' };
const exec = { username: 'qa.exec', name: 'تنفيذي', role: 'executive' };
const qStaff = { username: 'qa.quality', name: 'موظف جودة', role: 'operations' };
const opsStaff = { username: 'qa.ops', name: 'موظف تشغيل', role: 'operations' };
const noDept = { username: 'qa.nodept', name: 'بلا قسم', role: 'operations' };
const client = { username: 'qa.client', name: 'عميل', role: 'client' };

function seed() {
  CR.ensure(); SC.ensure();
  for (const tb of ['cr_inspections', 'cr_findings', 'cr_tasks', 'cr_runs', 'cr_audit']) { try { D.db.prepare('DELETE FROM ' + tb).run(); } catch (e) {} }
  try { D.db.prepare('DELETE FROM sheet_sync_log').run(); } catch (e) {}
  try { D.db.prepare('DELETE FROM dept_staff WHERE username LIKE ?').run('qa.%'); } catch (e) {}
  D.db.exec('CREATE TABLE IF NOT EXISTS dept (key TEXT PRIMARY KEY, label TEXT NOT NULL, parent TEXT, active INTEGER DEFAULT 1, created_at TEXT, note TEXT)');
  D.db.prepare("INSERT INTO dept(key,label,parent,active) VALUES('quality',?,NULL,1) ON CONFLICT(key) DO UPDATE SET label=excluded.label").run(DEPT_Q);
  D.db.prepare("INSERT INTO dept(key,label,parent,active) VALUES('operations',?,NULL,1) ON CONFLICT(key) DO UPDATE SET label=excluded.label").run(DEPT_OPS);
  D.db.exec("CREATE TABLE IF NOT EXISTS dept_staff (dept TEXT NOT NULL, username TEXT NOT NULL, level TEXT NOT NULL, p_add INTEGER NOT NULL DEFAULT 0, p_edit INTEGER NOT NULL DEFAULT 0, p_del INTEGER NOT NULL DEFAULT 0, p_dec INTEGER NOT NULL DEFAULT 0, set_by TEXT, set_at TEXT, PRIMARY KEY(dept, username))");
  const addDept = (dept, username, level, flags) => D.db.prepare('INSERT OR REPLACE INTO dept_staff(dept,username,level,p_add,p_edit,p_del,p_dec,set_by,set_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(dept, username, level, flags[0] ? 1 : 0, flags[1] ? 1 : 0, flags[2] ? 1 : 0, flags[3] ? 1 : 0, 'test', new Date().toISOString());
  addDept('quality', qStaff.username, 'member', [true, true, false, false]);
  addDept('operations', opsStaff.username, 'member', [true, true, false, false]);
  SC.save({ name: 'command_room', provider: 'memory', key_column: 'code', direction: 'both', columns: { code: 'المعرّف', title: 'العنوان', severity: 'الخطورة', status: 'الحالة', dept: 'القسم', company: 'الشركة', created_at: 'الوقت' } }, 'test');
}

const CHECKS_OK = [{ kind: 'entity', target: 'tasks' }, { kind: 'label', target: 'title' }];
const CHECKS_MIXED = [{ kind: 'entity', target: 'tasks' }, { kind: 'label', target: 'title' }, { kind: 'label', target: 'مفتاح-مش-موجود', severity: 'عالي' }];

(async () => {
  seed();
  let insp = null;

  await ta('T-0841 · فحص ناجح: مدخلات ← اختبارات ← مكتمل، والقيم محفوظة', async () => {
    const r = await call(CR, qStaff, 'POST', 'commandroom/inspections', { title: 'فحص شاشة المهام', item_code: 'T-0841', package: 'DZ-199', dept: DEPT_Q, checks: CHECKS_OK, idem_key: 'it-1' });
    assert.strictEqual(r.status, 200, JSON.stringify(r));
    insp = r.body.inspection;
    assert.match(insp.code, /^CR-I-\d{4}-\d{4}$/);
    assert.strictEqual(insp.status, 'مكتمل');
    assert.strictEqual(insp.checks_total, 2);
    assert.strictEqual(insp.checks_failed, 0);
    assert.strictEqual(r.body.summary.findings, 0);
    const dbRow = D.db.prepare('SELECT * FROM cr_inspections WHERE code=?').get(insp.code);
    assert.strictEqual(dbRow.status, 'مكتمل');
    assert.strictEqual(JSON.parse(dbRow.input_json).checks.length, 2);
    assert.ok(dbRow.finished_at);
  });

  await ta('T-0841 · فحص فيه فشل: بينتج مخالفة عالية + مهمة إصلاح', async () => {
    const r = await call(CR, qStaff, 'POST', 'commandroom/inspections', { title: 'فحص نصوص الواجهة', item_code: 'T-0844', package: 'DZ-199', dept: DEPT_Q, checks: CHECKS_MIXED, idem_key: 'it-2', owner_agent: 'AG-22' });
    assert.strictEqual(r.status, 200, JSON.stringify(r));
    assert.strictEqual(r.body.inspection.status, 'فاشل');
    assert.strictEqual(r.body.summary.failed, 1);
    assert.strictEqual(r.body.findings.length, 1);
    assert.strictEqual(r.body.findings[0].severity, 'عالي');
    assert.strictEqual(r.body.findings[0].status, 'مفتوح');
    assert.strictEqual(r.body.findings[0].owner_agent, 'AG-22');
    assert.strictEqual(r.body.tasks.length, 1);
    assert.strictEqual(r.body.tasks[0].status, 'جديدة');
    const back = await call(CR, qStaff, 'GET', 'commandroom/inspections/' + r.body.inspection.code);
    assert.strictEqual(back.body.findings.length, 1);
    assert.strictEqual(back.body.tasks.length, 1);
  });

  await ta('T-0841 · مدخلات ناقصة = رفض صريح', async () => {
    assert.strictEqual((await call(CR, qStaff, 'POST', 'commandroom/inspections', { title: '', dept: DEPT_Q, checks: CHECKS_OK })).status, 400);
    assert.strictEqual((await call(CR, qStaff, 'POST', 'commandroom/inspections', { title: 'بلا اختبارات', dept: DEPT_Q, checks: [] })).status, 400);
    assert.strictEqual((await call(CR, qStaff, 'POST', 'commandroom/inspections', { title: 'قسم غلط', dept: 'قسم-مش-موجود', checks: CHECKS_OK })).status, 400);
  });

  await ta('T-0842 · بلا تسجيل دخول = ممنوع', async () => { assert.strictEqual((await call(CR, null, 'GET', 'commandroom/overview')).status, 403); });
  await ta('T-0842 · دور خارجي (عميل) = ممنوع', async () => { assert.strictEqual((await call(CR, client, 'GET', 'commandroom/overview')).status, 403); });
  await ta('T-0842 · موظف بلا قسم مسجّل = منع افتراضي', async () => { assert.strictEqual((await call(CR, noDept, 'GET', 'commandroom/overview')).status, 403); });

  await ta('T-0842 · موظف قسم التشغيل مايشوفش فحص قسم الجودة', async () => {
    const mine = await call(CR, opsStaff, 'GET', 'commandroom/inspections');
    assert.strictEqual(mine.status, 200);
    assert.strictEqual(mine.body.rows.length, 0);
    const direct = await call(CR, opsStaff, 'GET', 'commandroom/inspections/' + insp.code);
    assert.strictEqual(direct.status, 403);
  });
  await ta('T-0842 · موظف قسم الجودة يشوف فحص قسمه', async () => {
    const mine = await call(CR, qStaff, 'GET', 'commandroom/inspections');
    assert.strictEqual(mine.status, 200);
    assert.ok(mine.body.rows.length >= 2);
    assert.ok(mine.body.rows.every((r) => r.dept === DEPT_Q));
  });
  await ta('T-0842 · تعديل مخالفة قسم تاني = ممنوع', async () => {
    const f = (await call(CR, qStaff, 'GET', 'commandroom/findings')).body.rows[0];
    assert.strictEqual((await call(CR, opsStaff, 'POST', 'commandroom/findings/' + f.code + '/state', { status: 'مصلح' })).status, 403);
  });
  await ta('T-0842 · الاعتماد للمراجعة المستقلة بس', async () => {
    const f = (await call(CR, qStaff, 'GET', 'commandroom/findings')).body.rows[0];
    assert.strictEqual((await call(CR, qStaff, 'POST', 'commandroom/findings/' + f.code + '/state', { status: 'معتمد' })).status, 403);
    const ok = await call(CR, exec, 'POST', 'commandroom/findings/' + f.code + '/state', { status: 'مصلح', note: 'اتصلحت' });
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.body.finding.status, 'مصلح');
    assert.strictEqual((await call(CR, exec, 'POST', 'commandroom/findings/' + f.code + '/state', { status: 'معتمد' })).status, 200);
  });
  await ta('T-0842 · إعداد الموصّل للمالك بس', async () => {
    assert.strictEqual((await call(SC, qStaff, 'POST', 'sheetsync/connectors', { name: 'x_conn', provider: 'memory', key_column: 'code', columns: { code: 'c' } })).status, 403);
  });
  await ta('T-0842 · عزل الشركات: صف شركة تانية مايظهرش', async () => {
    const other = { username: 'qa.otherco', name: 'شركة تانية', role: 'admin' };
    const r = await call(CR, other, 'POST', 'commandroom/inspections', { title: 'فحص شركة تانية', item_code: 'T-0841', package: 'DZ-199', dept: DEPT_Q, company: 'شركة تانية للنقل', checks: CHECKS_OK, idem_key: 'it-other' });
    assert.strictEqual(r.status, 200);
    const mine = await call(CR, qStaff, 'GET', 'commandroom/inspections');
    assert.ok(mine.body.rows.every((x) => x.company === COMPANY));
    assert.strictEqual((await call(CR, qStaff, 'GET', 'commandroom/inspections/' + r.body.inspection.code)).status, 403);
  });
  await ta('T-0842 · موظف قسم مايبدأش فحص لقسم تاني', async () => {
    assert.strictEqual((await call(CR, qStaff, 'POST', 'commandroom/inspections', { title: 'بره نطاقي', dept: DEPT_OPS, checks: CHECKS_OK })).status, 403);
  });

  await ta('T-0843 · تحويل الناتج لحزمة P01 مرة واحدة', async () => {
    const r = await call(CR, qStaff, 'POST', 'commandroom/handoff', { package: 'P01' });
    assert.strictEqual(r.status, 200, JSON.stringify(r));
    assert.ok(r.body.count >= 1);
    assert.strictEqual(r.body.package, 'P01');
    const again = await call(CR, qStaff, 'POST', 'commandroom/handoff', { package: 'P01' });
    assert.strictEqual(again.body.count, 0);
    assert.strictEqual(again.body.duplicate, true);
  });
  await ta('T-0843 · حزمة غير مسموحة = 400', async () => {
    assert.strictEqual((await call(CR, qStaff, 'POST', 'commandroom/handoff', { package: 'P99' })).status, 400);
  });
  await ta('T-0843 · التكرار في الفحص: نفس المفتاح مايعملش صف تاني', async () => {
    const a = await call(CR, qStaff, 'POST', 'commandroom/inspections', { title: 'فحص مكرر', item_code: 'T-0841', package: 'DZ-199', dept: DEPT_Q, checks: CHECKS_OK, idem_key: 'it-dup' });
    const b = await call(CR, qStaff, 'POST', 'commandroom/inspections', { title: 'فحص مكرر', item_code: 'T-0841', package: 'DZ-199', dept: DEPT_Q, checks: CHECKS_OK, idem_key: 'it-dup' });
    assert.ok(a.body && a.body.inspection, 'الإنشاء الأول: ' + JSON.stringify(a));
    assert.strictEqual(b.body.duplicate, true);
    assert.strictEqual(a.body.inspection.code, b.body.inspection.code);
    assert.strictEqual(D.db.prepare('SELECT COUNT(*) c FROM cr_inspections WHERE idem_key=?').get('it-dup').c, 1);
  });
  await ta('T-0843 · موصّل الشيت: دفع ناجح + تكرار محسوب + سجل', async () => {
    const rows = (await call(CR, qStaff, 'GET', 'commandroom/findings')).body.rows;
    const r = await call(CR, exec, 'POST', 'commandroom/sync', { connector: 'command_room', kind: 'findings' });
    assert.strictEqual(r.status, 200, JSON.stringify(r));
    assert.strictEqual(r.body.ok, true);
    assert.strictEqual(r.body.duplicates, 0);
    const r2 = await SC.push('command_room', rows.concat([rows[0]]), { by: 'test' });
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(r2.duplicates, 1);
    const lg = SC.recentLog(10);
    assert.ok(lg.length >= 2);
    assert.ok(lg.every((x) => x.connector === 'command_room'));
  });
  await ta('T-0843 · موصّل مش موجود = فشل صريح + صف في السجل', async () => {
    const r = await call(CR, exec, 'POST', 'commandroom/sync', { connector: 'nope', kind: 'findings' });
    assert.strictEqual(r.status, 502);
    assert.strictEqual(r.body.code, 'NO_CONNECTOR');
    assert.ok(SC.recentLog(5).some((x) => x.ok === 0 && x.code === 'NO_CONNECTOR'));
  });
  await ta('T-0843 · سجل التدقيق فيه كل الأفعال', async () => {
    const rows = (await call(CR, exec, 'GET', 'commandroom/audit?limit=200')).body.rows;
    const acts = rows.map((r) => r.action);
    for (const a of ['inspection_create', 'inspection_run', 'finding_state', 'handoff', 'sheet_push']) assert.ok(acts.includes(a), 'ناقص: ' + a);
    assert.ok(rows.every((r) => r.at && r.by_user));
  });

  // ================= توزيع الأقسام + مسار التصدير (قرارات main ٢ يناير) =================
  await ta('T-0842 · المالك/الأدمن بيدخلوا من غير صف قسم', async () => {
    assert.strictEqual((await call(CR, owner, 'GET', 'commandroom/overview')).status, 200);
    assert.strictEqual((await call(CR, owner, 'GET', 'commandroom/dept-gaps')).status, 200);
  });
  await ta('T-0842 · موظف عادي مايشوفش شاشة توزيع الأقسام', async () => {
    assert.strictEqual((await call(CR, qStaff, 'GET', 'commandroom/dept-gaps')).status, 403);
    assert.strictEqual((await call(CR, qStaff, 'POST', 'commandroom/dept-assign', { username: 'qa.nodept', dept: 'التشغيل' })).status, 403);
  });
  await ta('T-0842 · الشاشة بتعرض مين من غير قسم، والتعيين بيفتح له الوصول', async () => {
    const now = new Date().toISOString();
    for (const [un, nm, rl] of [['qa.nodept', 'بلا قسم', 'operations'], ['qa.quality', 'موظف جودة', 'operations']]) {
      try { D.db.prepare('INSERT INTO users(username,name,role,active,created_at) VALUES(?,?,?,1,?) ON CONFLICT(username) DO UPDATE SET active=1, role=excluded.role').run(un, nm, rl, now); } catch (e) {}
    }
    const g = await call(CR, owner, 'GET', 'commandroom/dept-gaps');
    assert.strictEqual(g.status, 200);
    assert.ok(g.body.unassigned.some((u) => u.username === 'qa.nodept'), 'لازم يظهر في قايمة من غير قسم');
    assert.ok(!g.body.unassigned.some((u) => u.username === 'qa.quality'), 'اللي له قسم مايظهرش');
    assert.strictEqual((await call(CR, noDept, 'GET', 'commandroom/overview')).status, 403, 'قبل التعيين: ممنوع');
    const a = await call(CR, owner, 'POST', 'commandroom/dept-assign', { username: 'qa.nodept', dept: 'التشغيل' });
    assert.strictEqual(a.status, 200, JSON.stringify(a));
    assert.strictEqual((await call(CR, noDept, 'GET', 'commandroom/overview')).status, 200, 'بعد التعيين: مسموح');
    assert.strictEqual(D.db.prepare("SELECT COUNT(*) c FROM dept_staff WHERE username='qa.nodept' AND dept='operations'").get().c, 1);
  });
  await ta('T-0843 · حالة المزامنة بتيجي من مسار التصدير مش من السيرفر', async () => {
    const before = await call(CR, exec, 'GET', 'commandroom/sync-status');
    assert.strictEqual(before.status, 200);
    assert.strictEqual(before.body.export, null);
    const m = await call(SC, exec, 'POST', 'sheetsync/exported', { connector: 'command_room', rows: 12, ok: true });
    assert.strictEqual(m.status, 200);
    const after = await call(CR, exec, 'GET', 'commandroom/sync-status');
    assert.ok(after.body.export && after.body.export.ok === true && after.body.export.rows === 12);
    assert.ok(/مسار التصدير/.test(after.body.note_ar));
  });

  t('T-0844 · كل نص في الواجهة له عربي وإنجليزي', () => {
    const missing = Object.entries(CR.LABELS).filter(([, v]) => !v || !String(v.ar || '').trim() || !String(v.en || '').trim()).map(([k]) => k);
    assert.deepStrictEqual(missing, []);
  });
  t('T-0844 · كل حالة وكل خطورة لها ترجمة', () => {
    for (const s of [].concat(CR.INSPECTION_STATES, CR.FINDING_STATES, CR.TASK_STATES, CR.SEVERITIES)) assert.ok(CR.LABELS['state_' + s] && CR.LABELS['state_' + s].en, 'حالة بلا ترجمة: ' + s);
  });
  t('T-0844 · كتالوج الواجهة والصفحة متطابقين (مفيش نص في الصفحة بلا ترجمة)', () => {
    const fs = require('node:fs'), path = require('node:path');
    const f = path.join(__dirname, '..', 'public', 'command-room', 'index.html');
    assert.ok(fs.existsSync(f), 'ملف الصفحة مش موجود');
    const html = fs.readFileSync(f, 'utf8');
    const keys = Object.keys(CR.LABELS).filter((k) => k.indexOf('state_') !== 0);   // الحالات بتترسم ديناميكيًا
    const missing = keys.filter((k) => html.indexOf(k) < 0);
    assert.deepStrictEqual(missing, [], 'مفاتيح في الكتالوج ومش مستخدمة/معرّفة في الصفحة: ' + missing.join(', '));
  });
  await ta('T-0844 · /labels بيرجّع الكتالوج كامل', async () => {
    const r = await call(CR, qStaff, 'GET', 'commandroom/labels');
    assert.strictEqual(r.status, 200);
    assert.ok(Object.keys(r.body.labels).length > 40);
    assert.deepStrictEqual(r.body.packages, ['P01', 'P08', 'P11', 'P14', 'P17']);
  });

  console.log(results.join('\n'));
  console.log('\n' + (fail ? 'FAILED' : 'ALL PASS') + ' — ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
