'use strict';
// test/uj-mkt-7-sharp.test.js — UJ-MKT-7: الإحالة كقناة
// الحساب اللي جه بكود إحالة بيتصنّف قناة «إحالة»، والقناة بتتجمع في تقرير واحد
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-mkt7-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const R = require(path.join(ROOT, 'referral'));
ok('موديول الإحالة بيصنّف القناة', typeof R.channelOf === 'function');
ok('فيه تجميع بالقناة', typeof R.byChannel === 'function');

try {
  D.db.prepare("INSERT OR REPLACE INTO users(id,username,role,active,name,referrer_user) VALUES(?,?,?,?,?,?)").run(9101, 'ref_a', 'client', 1, 'محال', 9000);
  D.db.prepare("INSERT OR REPLACE INTO users(id,username,role,active,name,referrer_user) VALUES(?,?,?,?,?,?)").run(9102, 'ref_b', 'client', 1, 'محال تاني', 9000);
} catch (e) { }
try { D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,status,created_at,src_channel) VALUES(?,?,?,?,?,?,?)").run(9101, 'client', 'محال', '01000000001', 'مقبول', D.now(), 'إحالة'); } catch (e) { console.log('SEED-ERR', e.message); }
const u = D.db.prepare('SELECT * FROM users WHERE id=9101').get();
const c = R.channelOf(u);
ok('الحساب ليه قناة مصنّفة', !!c && typeof c.channel === 'string' && c.channel.length > 0, c && c.channel);
ok('الحساب اللي جه بكود إحالة قناته إحالة', !!c && /إحالة|referral/i.test(c.channel), c && c.channel);
ok('فيه حقل via (مين جابه)', !!c && typeof c.via === 'string', c && c.via);
const ch = R.byChannel();
ok('تقرير القنوات بيرجع صفوف', !!ch && (Array.isArray(ch) || Array.isArray(ch.rows)), ch && (Array.isArray(ch) ? ch.length : (ch.rows || []).length));
const j = JSON.stringify(ch || {});
ok('التقرير فيه عدد الحسابات والنقلات', /accounts/.test(j) && /trips/.test(j));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
