'use strict';
// uj-sc-03-sharp.test.js — UJ-SC-03 «الجلسات والأجهزة»: حماية «ما تقفلش جلستك الحالية».
// التوكن في sessions متخزن **هاش**، والكوكي جاي **خام**. القايمة بترجع id مشتق من المخزن،
// فاستدعاء الخروج/الحظر بالتوكن الخام لازم يتعرف إنه الجلسة الحالية ('self') ومايمسحهاش.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), crypto = require('node:crypto');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-sc03-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const V = require(path.join(ROOT, 'devices'));

const uid = Number(D.db.prepare("INSERT INTO users (username,name,role,salt,hash,active,must_change) VALUES ('sc03','جهاز','operations','s','h',1,0)").run().lastInsertRowid);
const raw = 'raw-sc03-token-' + process.pid;
const stored = D.th(raw);                       // اللي بيتخزن = هاش التوكن
const did = 'a'.repeat(32);
D.db.prepare('INSERT INTO sessions (token,user_id,expires,did,ua,ip) VALUES (?,?,?,?,?,?)').run(stored, uid, new Date(Date.now() + 3600e3).toISOString(), did, 'Mozilla/5.0 Linux Chrome', '127.0.0.1');
const id = crypto.createHash('sha256').update(String(stored)).digest('hex').slice(0, 16);  // نفس sid() في devices.js
const alive = () => D.db.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id=?').get(uid).c;

const L = V.list(uid, raw);
ok(Array.isArray(L.sessions) && L.sessions.length === 1, 'القايمة بترجع الجلسة الحالية', L.sessions && L.sessions.length);
ok(L.sessions && L.sessions[0] && L.sessions[0].id === id, 'معرّف الجلسة في القايمة = sid(التوكن المخزن)', L.sessions && L.sessions[0] && L.sessions[0].id);

const rv = V.revoke(uid, id, raw);
ok(rv === 'self', "الخروج عن بُعد على الجلسة الحالية بيرجع 'self' (مش true)", rv);
ok(alive() === 1, 'والجلسة الحالية مااتمسحتش', alive());

const bl = V.block(uid, id, raw, 'sc03');
ok(bl === 'self', "الحظر على الجلسة الحالية بيرجع 'self'", bl);
ok(alive() === 1, 'والجلسة الحالية عايشة بعد محاولة الحظر', alive());
ok(D.db.prepare('SELECT COUNT(*) c FROM blocked_devices WHERE user_id=?').get(uid).c === 0, 'والجهاز ماتحطش في المحظورين', 0);

// الضابط: جلسة تانية (مش الحالية) لازم تتمسح فعلًا
const raw2 = 'raw-sc03-other-' + process.pid, stored2 = D.th(raw2);
D.db.prepare('INSERT INTO sessions (token,user_id,expires,did,ua,ip) VALUES (?,?,?,?,?,?)').run(stored2, uid, new Date(Date.now() + 3600e3).toISOString(), 'b'.repeat(32), 'iPhone Safari', '127.0.0.1');
const id2 = crypto.createHash('sha256').update(String(stored2)).digest('hex').slice(0, 16);
const rv2 = V.revoke(uid, id2, raw);
ok(rv2 === true, 'الخروج على جهاز تاني بيرجع true (اتنفّذ)', rv2);
ok(alive() === 1, 'والجهاز التاني اتشال والباقي واحد', alive());

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
