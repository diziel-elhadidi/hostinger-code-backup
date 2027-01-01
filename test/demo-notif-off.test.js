'use strict';
// test/demo-notif-off.test.js — إشعارات الصفوف التجريبية ممنوعة توصل لجهاز حد (أمر محمد ٢١ ديسمبر).
//   العلامة الصريحة: notes = MARK بتاع demo.js. فلاج is_test مش موثوق لوحده.
//   node test/demo-notif-off.test.js
require('./_harness').prepare('demonooff');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const D = require('../db');
const NT = require('../notify');
const DEMO = require('../demo');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const DEMO_MARK = DEMO.MARK;

// --- ١) البوابة موجودة وموصولة قبل الإرسال ---
const SRC = fs.readFileSync(path.join(ROOT, 'notify.js'), 'utf8');
ok(/function isDemoNotification\(n\)/.test(SRC), 'notify.js فيه بوابة isDemoNotification');
ok(/if \(isDemoNotification\(n\)\) \{/.test(SRC), 'البوابة بتتنادى في notify قبل _notify');
ok(/notif_demo_suppressed/.test(SRC), 'كل إشعار بيتلغي بيتسجل في audit');

// --- ٢) سلوك فعلي: صف موسوم تجريبي → صفر إشعارات ---
D.db.prepare("INSERT INTO users(username,name,role,active) VALUES(?,?,?,1)").run('notif-demo-t', 'مستخدم اختبار', 'admin');
const u = D.db.prepare("SELECT id FROM users WHERE username='notif-demo-t'").get().id;
const opCode = 'OP-2026-900';
try { D.db.prepare('INSERT INTO operations(code,status,notes,created_at) VALUES(?,?,?,?)').run(opCode, 'جاري التنفيذ', DEMO_MARK, D.now()); } catch (e) { }
const before = D.db.prepare('SELECT COUNT(*) c FROM notifications').get().c;
const sent = NT.notify([u], { title: 'نقلة جديدة', body: 'عملية عرض', tag: 'op-' + opCode, url: '/staff/#/operations/' + opCode });
const after = D.db.prepare('SELECT COUNT(*) c FROM notifications').get().c;
ok(sent === 0, 'الإشعار على سجل تجريبي بيرجع صفر مستلم', sent);
ok(after === before, 'مفيش صف إشعار اتكتب في الداتابيز', { before: before, after: after });

// --- ٣) فلاج صريح على الإشعار نفسه كمان بيمنع ---
const sent2 = NT.notify([u], { title: 'اختبار', body: 'x', demo: true });
ok(sent2 === 0, 'إشعار عليه demo:true بيتلغي حتى من غير كود سجل');

// --- ٤) السجل الحقيقي مش بيتأثر ---
const realCode = 'OP-2026-901';
try { D.db.prepare('INSERT INTO operations(code,status,notes,created_at) VALUES(?,?,?,?)').run(realCode, 'جاري التنفيذ', null, D.now()); } catch (e) { }
const sent3 = NT.notify([u], { title: 'نقلة جديدة', body: 'عملية حقيقية', tag: 'op-' + realCode, url: '/staff/#/operations/' + realCode });
ok(sent3 > 0, 'الإشعار على سجل حقيقي بيتبعت عادي', sent3);

console.log(fails ? '\nFAILED demo-notif-off — ' + fails + '/' + checks : '\nOK demo-notif-off — ' + checks + '/' + checks + ' فحص: إشعارات صفوف العرض بتتلغي، والحقيقي بيعدي');
process.exit(fails ? 1 : 0);
