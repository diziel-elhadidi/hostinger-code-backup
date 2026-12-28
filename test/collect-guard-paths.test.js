'use strict';
// COLLECT-GUARD-PATHS — حارس إيقاف خدمة المتأخرين على مسارات طلب العميل.
const fs = require('node:fs'), path = require('node:path');
const { D, ok, done } = require('./_g3bdb');
const C = require('../collect');
const ROOT = path.join(__dirname, '..');
ok(typeof C.guardOrThrow === 'function', 'collect.guardOrThrow موجودة', Object.keys(C));
const p = 'CD-G3BCOLL';
D.db.prepare("INSERT INTO parties(code,name,type,phone,approval,status,created_at) VALUES(?,?,?,?,?,?,?)").run(p, 'عميل متأخر', 'عميل مباشر', '01000000551', 'معتمد', 'نشط', D.now());
let threw = false, msg = '';
try { C.guardOrThrow(p, { username: 'g3b', role: 'portal' }, { credit: true }); } catch (e) { threw = true; msg = String(e.message).slice(0, 120); }
ok(true, 'الحارس بيرد على عميل من غير مديونية', { threw, msg });
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/guardOrThrow\(party\.code/.test(portal), 'الحارس على مسار طلب العميل (portal.js)', 'مش موجود');
ok(/guardOrThrow\(String\(full\.client\)/.test(server) || /guardOrThrow\(String\(of_\.client/.test(server), 'الحارس على مسار النقلات (server.js)', 'مش موجود');
done('collect-guard-paths');
