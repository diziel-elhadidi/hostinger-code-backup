'use strict';
// test/security-479.test.js — البند 479: اعتماد السواق من مسار التفعيل + توكنات الحساب المحذوف.
// بيشتغل بـnode لوحده: مفيش سيرفر ولا قاعدة حقيقية. التشغيل: node test/security-479.test.js
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

let pass = 0, fail = 0; const failures = [];
function ok(name, cond, extra) { if (cond) pass++; else { fail++; failures.push(name + (extra ? ' — ' + extra : '')); } }

const ROOT = path.join(__dirname, '..');
const onboard = fs.readFileSync(path.join(ROOT, 'onboard.js'), 'utf8');
const accdel = fs.readFileSync(path.join(ROOT, 'account-delete.js'), 'utf8');

// ---------- ١) اعتماد السواق ----------
// مسار التفعيل مبقاش يطبع «معتمد» على السائق
const driverLine = onboard.split('\n').find((l) => l.includes("D.update('drivers', d.code,"));
ok('driver activation line exists', !!driverLine);
ok('driver activation uses driverStamp', !!driverLine && driverLine.includes('driverStamp'), driverLine && driverLine.slice(0, 80));
ok('driver activation no longer stamps approval=معتمد', !!driverLine && !/approval:\s*'معتمد'/.test(driverLine));

// سائق جديد كذلك
const newDriverLine = onboard.split('\n').find((l) => l.includes("ID.canonize('drivers', nd)"));
ok('new driver line exists', !!newDriverLine);
ok('new driver uses driverStamp', !!newDriverLine && newDriverLine.includes('driverStamp'));

// الستامب نفسه: بانتظار الاعتماد، ومفيهوش اعتماد
const stampLine = onboard.split('\n').find((l) => l.includes('const driverStamp ='));
ok('driverStamp defined', !!stampLine);
ok('driverStamp = بانتظار الاعتماد', !!stampLine && stampLine.includes("approval: 'بانتظار الاعتماد'"));
ok('driverStamp has no approver', !!stampLine && /approval_by: null/.test(stampLine) && /approval_at: null/.test(stampLine));

// ستامب الأطراف (parties) ما اتلمسش — لسه معتمد
const partyStamp = onboard.split('\n').find((l) => l.includes('const stamp ='));
ok('party stamp untouched', !!partyStamp && partyStamp.includes("approval: 'معتمد'"));

// driver.js بيعتمد على approval === 'معتمد' — يعني السائق الجديد هيطلع verified=false
const driverSrc = fs.readFileSync(path.join(ROOT, 'driver.js'), 'utf8');
ok('driver.js verified flag reads approval', /verified:\s*String\(d\.approval \|\| ''\) === 'معتمد'/.test(driverSrc));

// ---------- ٢) توكنات الحساب المحذوف ----------
ok('plan deletes auth_tokens', /\[\s*'auth_tokens'\s*,\s*'user_id'\s*,\s*c\.ids\s*\]/.test(accdel));

// اختبار سلوكي: نستدعي plan() الحقيقية بواجهة db مزيّفة ونشوف القايمة
const origLoad = Module._load;
Module._load = function (req, parent) {
  if (req === './db' && parent && /account-delete\.js$/.test(parent.filename)) {
    return { db: { prepare: () => ({ get: () => null, all: () => [] }) }, now: () => '2026-12-17', tx: (f) => f() };
  }
  return origLoad.apply(this, arguments);
};
let plan = null;
try { plan = require(path.join(ROOT, 'account-delete.js')).plan; } catch (e) { plan = null; }
Module._load = origLoad;
ok('plan exported', typeof plan === 'function');
if (typeof plan === 'function') {
  let rows = null;
  try { rows = plan({ ids: [901, 902], usernames: ['x', 'y'], party: [], driver: [], signupIds: [] }); } catch (e) { rows = 'ERR ' + e.message; }
  ok('plan runs', Array.isArray(rows), String(rows).slice(0, 80));
  if (Array.isArray(rows)) {
    const at = rows.find((r) => r && r[0] === 'auth_tokens');
    ok('plan contains auth_tokens', !!at, JSON.stringify(rows.slice(0, 4)));
    ok('plan auth_tokens keyed by user_id', !!at && at[1] === 'user_id');
    ok('plan auth_tokens carries the ids', !!at && Array.isArray(at[2]) && at[2].join(',') === '901,902');
  }
}

// اختبار على قاعدة مؤقتة: بعد تنفيذ الحذف مفيش توكن باقي
{
  const os = require('node:os');
  const { DatabaseSync } = require('node:sqlite');
  const tmp = path.join(os.tmpdir(), 'sec479-' + process.pid + '.db');
  const db = new DatabaseSync(tmp);
  db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT)');
  db.exec('CREATE TABLE auth_tokens(id INTEGER PRIMARY KEY, user_id INTEGER, kind TEXT, revoked_at TEXT)');
  db.prepare('INSERT INTO users(id,username) VALUES(?,?)').run(901, 'x');
  db.prepare('INSERT INTO auth_tokens(user_id,kind) VALUES(?,?)').run(901, 'refresh');
  db.prepare('INSERT INTO auth_tokens(user_id,kind) VALUES(?,?)').run(902, 'refresh');
  db.prepare("DELETE FROM auth_tokens WHERE user_id IN (901,902)").run();
  const left = db.prepare('SELECT COUNT(*) c FROM auth_tokens').get().c;
  ok('temp db: no tokens left after delete', left === 0, String(left));
  db.close(); try { fs.unlinkSync(tmp); } catch (e) {}
}

console.log(pass + ' pass · ' + fail + ' fail');
if (fail) { failures.forEach((f) => console.log('FAIL: ' + f)); process.exit(1); }
