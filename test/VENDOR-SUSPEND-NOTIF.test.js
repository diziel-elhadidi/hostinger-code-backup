'use strict';
// ============================================================================
// P40 · VENDOR-SUSPEND-NOTIF — إشعار المزود بالإيقاف وسببه وبالرفع
// التيست بينادي الكود الحقيقي (vendorsuspend.suspend/lift) ويتحقق من صف الإشعار في notifications.
//   node test/VENDOR-SUSPEND-NOTIF.test.js
// ============================================================================
const path = require('node:path');
const drill = require('./_drill');
const DIR = drill.mk('vsnotif');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');

let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

const D = require('../db');
const VS = require('../vendorsuspend');
const ADMIN = { role: 'admin', username: 'qa.admin' };

D.db.prepare("INSERT INTO parties(code,name,type) VALUES(?,?,?)").run('SP-N1', 'مزود إشعارات', 'مورد');
D.db.prepare("INSERT INTO users(username,role,party,active,name) VALUES(?,?,?,?,?)").run('spn1', 'portal', 'SP-N1', 1, 'مزود إشعارات');
const UID = D.db.prepare("SELECT id FROM users WHERE username='spn1'").get().id;
const lastNotif = () => D.db.prepare('SELECT title,body,tag FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(UID);
const notifCount = () => D.db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE user_id=?').get(UID).c;

const before = notifCount();
VS.suspend({ party: 'SP-N1', reason: 'رخصة النقل منتهية' }, ADMIN);
const n1 = lastNotif();
ok('إشعار الإيقاف اتسجل لحساب المزود', notifCount() === before + 1, 'count ' + before + '→' + notifCount());
ok('عنوان الإشعار عن الإيقاف', !!n1 && /إيقاف/.test(String(n1.title || '')), JSON.stringify(n1));
ok('نص الإشعار فيه السبب', !!n1 && /رخصة النقل منتهية/.test(String(n1.body || '')), JSON.stringify(n1));

VS.lift({ party: 'SP-N1', reason: 'اتجددت' }, ADMIN);
const n2 = lastNotif();
ok('إشعار الرفع اتسجل', notifCount() === before + 2, 'count=' + notifCount());
ok('عنوان الإشعار عن الرفع', !!n2 && /رفع/.test(String(n2.title || '')), JSON.stringify(n2));

// مزود من غير حساب مستخدم: مفيش إشعار ومفيش كسر
D.db.prepare("INSERT INTO parties(code,name,type) VALUES(?,?,?)").run('SP-N2', 'مزود بلا حساب', 'مورد');
let threw = null;
try { VS.suspend({ party: 'SP-N2', reason: 'سبب كافي للاختبار' }, ADMIN); } catch (e) { threw = e.message; }
ok('مزود من غير حساب: الإيقاف بينجح من غير كسر', !threw && VS.isSuspended('SP-N2') === true, threw || '');

console.log('RESULT VENDOR-SUSPEND-NOTIF pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
