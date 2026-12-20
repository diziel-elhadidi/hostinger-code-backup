'use strict';
// test/docscore-apof.test.cjs — ترتيب الاعتمادات لما اعتماد ورفض يحصلوا في نفس المللي ثانية
// العيب: الترتيب كان بـ at بس، فالاتنين ليهم نفس at والترتيب بيبقى عشوائي —
// يعني مستند مرفوض ممكن يتعدّ، أو معتمد يتلغي، حسب الصدفة.
const { DatabaseSync } = require('node:sqlite');
const DS = require('../docscore');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE trucks(code TEXT PRIMARY KEY, head_plate TEXT, insurance_exp TEXT, head_exp TEXT, gps_no TEXT, is_archived INTEGER DEFAULT 0)");
db.exec("CREATE TABLE drivers(code TEXT PRIMARY KEY, name TEXT, national_id TEXT, license_no TEXT, license_exp TEXT, face_ref_approved TEXT, is_archived INTEGER DEFAULT 0)");
db.exec("CREATE TABLE parties(code TEXT PRIMARY KEY, name TEXT, commercial_reg TEXT, tax_no TEXT, national_id TEXT, is_archived INTEGER DEFAULT 0)");
db.exec("CREATE TABLE attachments(id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT, ref_code TEXT, kind TEXT, name TEXT, created_at TEXT)");
db.exec("CREATE TABLE IF NOT EXISTS docscore_approvals(id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, ref_code TEXT NOT NULL, kind TEXT NOT NULL, attachment_id INTEGER, state TEXT NOT NULL, expires_at TEXT, by_user TEXT, at TEXT, note TEXT)");
let settings = {};
DS._use({ D: { db, getSettings: () => settings, setSetting: (k, v) => { settings = Object.assign({}, settings, { [k]: v }); }, audit: () => { } } });
DS._use({ NT: { staff: () => [], notify: () => 0 } });

db.prepare('INSERT INTO trucks(code,head_plate) VALUES(?,?)').run('TR-1', 'ط س 900');
const attId = Number(db.prepare('INSERT INTO attachments(entity,ref_code,kind,name) VALUES(?,?,?,?)').run('trucks', 'TR-1', 'التأمين', 'التأمين').lastInsertRowid);
const AT = new Date().toISOString();
const ins = db.prepare('INSERT INTO docscore_approvals(entity,ref_code,kind,attachment_id,state,by_user,at,note) VALUES(?,?,?,?,?,?,?,?)');
// نفس المللي ثانية بالحرف: الأول اعتماد، وبعده رفض
ins.run('trucks', 'TR-1', 'التأمين', attId, 'معتمد', 'admin', AT, '');
ins.run('trucks', 'TR-1', 'التأمين', attId, 'مرفوض', 'admin', AT, 'مرفوض بعدها');

let c = DS.compute('trucks', 'TR-1');
let insItem = c.items.find((i) => i.k === 'insurance');
eq(insItem.state, 'pending', 'نفس المللي ثانية: الرفض الأخير هو اللي بيحكم (المستند مش متحسب)');
ok(c.score === 0 || !c.items.find((i) => i.k === 'insurance' && i.state === 'ok'), 'والنسبة مابتحسبهوش', String(c.score));

// والعكس: رفض الأول وبعده اعتماد → الاعتماد هو الأخير
db.prepare('DELETE FROM docscore_approvals').run();
ins.run('trucks', 'TR-1', 'التأمين', attId, 'مرفوض', 'admin', AT, '');
ins.run('trucks', 'TR-1', 'التأمين', attId, 'معتمد', 'admin', AT, '');
c = DS.compute('trucks', 'TR-1');
insItem = c.items.find((i) => i.k === 'insurance');
eq(insItem.state, 'ok', 'والعكس: الاعتماد الأخير هو اللي بيحكم');

// وبفرق زمني عادي الترتيب زي ما هو
db.prepare('DELETE FROM docscore_approvals').run();
ins.run('trucks', 'TR-1', 'التأمين', attId, 'معتمد', 'admin', new Date(Date.now() - 60000).toISOString(), '');
ins.run('trucks', 'TR-1', 'التأمين', attId, 'مرفوض', 'admin', new Date().toISOString(), '');
c = DS.compute('trucks', 'TR-1');
eq(c.items.find((i) => i.k === 'insurance').state, 'pending', 'وفرق دقيقة: الأحدث بيحكم برضه');

console.log('\n' + (fails ? 'FAILED' : 'ALL PASS') + ' — ' + (fails ? fails + ' فشل' : 'كله تمام'));
process.exit(fails ? 1 : 0);
