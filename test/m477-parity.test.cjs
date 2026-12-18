'use strict';
// بند 477: تكافؤ الحارس الموحّد مع فحوصات مسار الباسورد القديمة — 10 حالات، نفس status ونفس الرسالة.
const path = require('node:path'), fs = require('node:fs'), assert = require('node:assert');
const DIR = path.join(__dirname, '..', '.testdata477');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let eg = null; try { eg = require.resolve('../envguard'); } catch (e) {}
if (eg) require.cache[eg] = { id: eg, filename: eg, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
const D = require('../db');
const G = require('../guards');
const DV = require('../devices');
const PG = require('../partnergrants');
const PT = require('../portal');
const OB = require('../onboard');

let lockdown = false;
const deps = { D, DV, PG, PT, OB, lockdownOn: () => lockdown, isLockOwner: (u) => String(u && u.username) === 'elhadidi' };

function mkUser(username, role, extra) {
  D.db.prepare('INSERT OR REPLACE INTO users(username,role,active,name,email) VALUES(?,?,1,?,?)').run(username, role, username, (extra && extra.email) || '');
  return D.db.prepare('SELECT * FROM users WHERE username=?').get(username);
}
const did = 'a'.repeat(32), did2 = 'b'.repeat(32);

// مسار الباسورد القديم في server.js (1526-1530) بنفس الترتيب والرسائل
function legacy(u, d) {
  if (lockdown && String(u.username) !== 'elhadidi') return { status: 503, msg: 'النظام في وضع الإغلاق الطارئ حالياً. الدخول متوقف مؤقتاً، تواصل مع الإدارة.' };
  if (DV.isBlocked(u.id, d)) return { status: 403, msg: 'الجهاز ده محظور من حسابك. تواصل مع الإدارة.' };
  const og = DV.ownerGate(u, d, 'Mozilla/5.0', '1.2.3.4');
  if (og && og.status) return { status: og.status, msg: og.msg };
  if (og && og.action && !og.ok && og.msg) return { status: 403, msg: og.msg };
  if (D.getSettings().device_single_account === true) { const oa = DV.otherAccount(u.id, d); if (oa) return { status: 403, msg: 'الجهاز ده مربوط بحساب تاني.' }; }
  const blk = PG.loginBlockReason(u) || PT.loginBlockReason(u) || (!u.active ? (OB.loginBlockReason(u) || 'الحساب معطّل. تواصل مع الشركة.') : null);
  if (blk) return { status: 403, msg: blk };
  return { status: 200, msg: 'ok' };
}

function guard(u, d) {
  const g = G.loginGuard(u, { did: d, ua: 'Mozilla/5.0', ip: '1.2.3.4', req: { headers: {} } }, deps);
  if (!g) return { status: 200, msg: 'ok' };
  return { status: g.status, msg: g.msg || (g.extra && g.extra.error) || 'ok' };
}

let pass = 0, fail = 0;
const t = (name, u, d) => {
  const a = legacy(u, d), b = guard(u, d);
  try { assert.equal(b.status, a.status, 'status: legacy=' + a.status + ' guard=' + b.status); assert.equal(String(b.msg || ''), String(a.msg || ''), 'msg: legacy=' + a.msg + ' | guard=' + b.msg); pass++; console.log('ok   ' + name + ' [' + a.status + ']'); }
  catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); }
};

const staff = mkUser('staff1', 'operations');
const owner = mkUser('elhadidi', 'admin');
const portalUser = mkUser('cd-001', 'client');
const applicant = mkUser('appl1', 'applicant');

t('1 باسورد صح (موظف، جهاز عادي)', staff, did2);
D.db.prepare("INSERT OR REPLACE INTO blocked_devices(user_id,did,label,blocked_at,blocked_by) VALUES(?,?,?,?,?)").run(staff.id, did, 'جهاز', Date.now(), 'admin');
t('2 جهاز محظور', staff, did);
t('3 جهاز جديد (موظف عادي — مفيش بوابة أجهزة للمالك)', staff, 'c'.repeat(32));
t('4 حساب مقفول (inactive)', Object.assign({}, staff, { active: 0 }), did2);
lockdown = true; t('5 إغلاق طارئ — موظف ممنوع', staff, did2); t('6 إغلاق طارئ — المالك بيدخل', owner, did2); lockdown = false;
t('7 حساب المالك — أول جهاز', owner, 'd'.repeat(32));
t('8 حساب بوابة (عميل) — جهاز جديد', portalUser, 'e'.repeat(32));
t('9 متقدم تسجيل', applicant, 'f'.repeat(32));
D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('device_single_account','true')").run();
t('10 حساب واحد على جهازين', staff, did2);
console.log(pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
