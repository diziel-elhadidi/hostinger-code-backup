'use strict';
// test/driver487.test.cjs — بند ٤٨٧: تفعيل حساب سائق مش اعتماد. السجل يفضل «بانتظار الموافقة».
const path = require('node:path'); const fs = require('node:fs');
// قاعدة الاختبار: لو DATA_DIR متحدد من البيئة نستخدمه زي ما هو (وما نمسحوش)، وإلا نعمل مجلد جوّه الشجرة.
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.DR487_DIR || path.join(__dirname, '..', '.testdata-dr487');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const OB = require('../onboard'); const AP = require('../approve');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;

function mkUser(username, role) {
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  const vals = { username: username, name: username, role: role, active: 1, salt: 'x', hash: 'x', created_at: '2026-12-18T00:00:00Z' };
  const use = Object.keys(vals).filter((k) => cols.includes(k));
  const id = Number(db.prepare('INSERT INTO users(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => vals[k])).lastInsertRowid);
  return { id: id, username: username, role: role, name: username };
}
const admin = mkUser('admin1', 'admin');
const u = mkUser('01000000001', 'driver');

// طلب انضمام سائق
const scols = db.prepare('PRAGMA table_info(signups)').all().map((c) => c.name);
const srow = { user_id: u.id, kind: 'driver', name: 'سائق اختبار', phone: '01000000001', status: 'قيد المراجعة', no_account: 0 };
const suse = Object.keys(srow).filter((k) => scols.includes(k));
const sid = Number(db.prepare('INSERT INTO signups(' + suse.join(',') + ') VALUES(' + suse.map(() => '?').join(',') + ')').run(...suse.map((k) => srow[k])).lastInsertRowid);
const s = db.prepare('SELECT * FROM signups WHERE id=?').get(sid);

const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
let ref = null, err = null;
try { ref = OB.convert(s, {}, admin, bad); } catch (e) { err = e; }
ok(!err, 'تفعيل طلب سائق ما بيرميش خطأ', err && err.message);
const drv = ref ? db.prepare('SELECT * FROM drivers WHERE code=?').get(ref) : null;
ok(drv && drv.approval === 'بانتظار الموافقة', 'سجل السائق «بانتظار الموافقة» مش «معتمد»', drv && drv.approval);
ok(drv && !drv.approval_by, 'مفيش approval_by مزيّف على السجل', drv && drv.approval_by);
ok(drv && !AP.isApproved(drv), 'بوابة الاعتماد بتشوفه غير معتمد (isApproved=false)');
const act = db.prepare("SELECT * FROM action_log WHERE entity_id=?").all(ref || '');
ok(act.length >= 1, 'سجل التدقيق فيه سطر للسائق', String(act.length));
console.log('\n' + pass + ' pass · ' + fail + ' fail');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
