'use strict';
// test/items-batch2.test.js — UJ-SC-03 الجلسات والأجهزة: قائمة · خروج عن بُعد · حظر/فك حظر
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
const D = require('../db');
const DEV = require('../devices');
const crypto = require('node:crypto');
let pass = 0, fail = 0;
const ok = (c, id, label, x) => { if (c) { pass++; console.log('ok ' + id + ' — ' + label); } else { fail++; console.log('x ' + id + ' — ' + label + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 180) : '')); } };

const uname = 'sc03.' + crypto.randomBytes(3).toString('hex');
D.db.prepare('INSERT INTO users(username,name,role,salt,hash,active,created_at) VALUES(?,?,?,?,?,1,?)').run(uname, 'جهاز تيست', 'admin', 's', 'h', new Date().toISOString());
const uid = D.db.prepare('SELECT id FROM users WHERE username=?').get(uname).id;
const mk = (did) => { const t = crypto.randomBytes(16).toString('hex'); D.db.prepare('INSERT INTO sessions(token,user_id,expires,did,ua,ip,created,last_seen) VALUES(?,?,?,?,?,?,?,?)').run(t, uid, new Date(Date.now() + 86400e3).toISOString(), did, 'UA/1', '127.0.0.1', Date.now(), Date.now()); return t; };
const t1 = mk('did-a'); mk('did-b');

const L = DEV.list(uid, t1);
ok(L && Array.isArray(L.sessions) && L.sessions.length >= 2, 'UJ-SC-03', 'قائمة الأجهزة بترجع كل جلسات الحساب', L && L.sessions && L.sessions.length);
ok(L && Array.isArray(L.blocked), 'UJ-SC-03', 'القايمة فيها جزء للأجهزة المحظورة', L && typeof L.blocked);
ok(DEV.revoke(uid, 'nonexistent-id', t1) === false, 'UJ-SC-03', 'خروج عن بُعد لجهاز مش موجود → false');
ok(DEV.revoke(uid, 'nonexistent-id', t1) !== 'self', 'UJ-SC-03', 'الرفض مش بيتلخبط مع منع الجلسة الحالية');
ok(DEV.block(uid, 'nonexistent-id', t1, 'tester') === false, 'UJ-SC-03', 'حظر جهاز مش موجود → false');

D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(uid);
D.db.prepare('DELETE FROM blocked_devices WHERE user_id=?').run(uid);
D.db.prepare('DELETE FROM users WHERE username=?').run(uname);
console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
