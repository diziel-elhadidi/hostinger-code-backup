'use strict';
// ============================================================================
// CLIENT-BELL-NOTIFS (بند 2653) — جرس العميل: خمسة أنواع + عدّاد + كل إشعار يفتح صفحته
//
// الأنواع: بوليصات · موافقة عربية · موافقة إقفال · مستند ناقص · عرض بيخلص.
// كل إشعار بيتسجل في `notifications` بـ`kind` و`ref_code` ورابط صفحته، والعدّاد
// بيتقاس من نفس الجدول (غير مقروء) — مش رقم مخترع ومش شاشة بلا رقم.
//
// التشغيل: node test/client-bell-notifs-2653.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-bell2653');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const B = require('../notifbell');
const t = D.now();
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-B1', 'عميل الجرس', 'عميل مباشر', 'نشط', t);
const uid = Number(D.db.prepare("INSERT INTO users(username,name,phone,role,party,active,created_at) VALUES(?,?,?,?,?,1,?)").run('bell1', 'عميل الجرس', '01111119999', 'portal', 'PT-B1', t).lastInsertRowid);
D.bump();
const rows = () => D.db.prepare('SELECT id,kind,ref_type,ref_code,url,title,read_at FROM notifications WHERE user_id=? ORDER BY id').all(uid);

console.log('== 2653: الأنواع الخمسة ==');
ok('2653 notifbell فيه خمسة أنواع', Object.keys(B.TYPES).length === 5, Object.keys(B.TYPES).join(','));
ok('2653 بوليصة صادرة ⇒ إشعار للعميل', B.bolIssued({ code: 'OP-B1', client: 'PT-B1', bol_no: 'BOL-1' }) > 0);
ok('2653 عربية مستنية الموافقة ⇒ إشعار', B.truckApprovalNeeded({ code: 'OP-B1', client: 'PT-B1' }) > 0);
ok('2653 إقفال مستني الموافقة ⇒ إشعار', B.closeApprovalNeeded({ code: 'OP-B1', client: 'PT-B1' }) > 0);
ok('2653 مستند ناقص ⇒ إشعار', B.docMissing('PT-B1', ['بطاقة الرقم القومي']) > 0);
ok('2653 عرض بيخلص ⇒ إشعار', B.quoteExpiring({ code: 'OF-B1', client: 'PT-B1', days_left: 2 }) > 0);
let r = rows();
ok('2653 الخمسة اتسجلوا في notifications', r.length === 5, r.length);
const kinds = r.map((x) => x.kind);
ok('2653 كل نوع اتسجل بكوده الصح', ['bol', 'truck_approval', 'close_approval', 'doc_missing', 'quote_expiring'].every((k) => kinds.indexOf(k) >= 0), kinds.join(','));

console.log('== 2653: كل إشعار يفتح صفحته بالكود ==');
const bol = r.find((x) => x.kind === 'bol');
const truck = r.find((x) => x.kind === 'truck_approval');
const quote = r.find((x) => x.kind === 'quote_expiring');
const docs = r.find((x) => x.kind === 'doc_missing');
ok('2653 رابط البوليصة فيه كود النقلة', !!bol && bol.url === '/client/#/bol/OP-B1', bol && bol.url);
ok('2653 رابط موافقة العربية فيه كود النقلة', !!truck && truck.url === '/client/#/shipment/OP-B1', truck && truck.url);
ok('2653 رابط العرض فيه كود العرض', !!quote && quote.url === '/client/#/request/OF-B1', quote && quote.url);
ok('2653 رابط المستندات صفحة المستندات', !!docs && docs.url === '/client/#/documents', docs && docs.url);
ok('2653 كل إشعار معاه ref_code', r.every((x) => !!x.ref_code), JSON.stringify(r.map((x) => x.ref_code)));

console.log('== 2653: العدّاد ==');
ok('2653 العدّاد = ٥ غير مقروء', B.counter(uid) === 5, B.counter(uid));
ok('2653 القايمة بترجع ٥ عناصر', B.items(uid, 50).length === 5);
D.db.prepare('UPDATE notifications SET read_at=? WHERE id=?').run(D.now(), r[0].id);
ok('2653 بعد قراءة واحد العدّاد = ٤', B.counter(uid) === 4, B.counter(uid));
ok('2653 إشعار مستخدم تاني مش بيتحسب', B.counter(99999) === 0);

console.log('== 2653: الربط في المسارات ==');
const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok('2653 موافقة العربية مربوطة في البوابة', /truckApprovalNeeded\(/.test(PORTAL));
ok('2653 المستند الناقص مربوط في البوابة', /docMissing\(/.test(PORTAL));
// الربط في bol.js وquotes.js — مش محتاج server.js، فالملف المتجمّد ملمسناهوش
ok('2653 إصدار البوليصة مربوط عند الإصدار (bol.js)', /bolIssued\(/.test(fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8')));
ok('2653 انتهاء العرض مربوط في تنبيه العرض (quotes.js)', /quoteExpiring\(/.test(fs.readFileSync(path.join(__dirname, '..', 'quotes.js'), 'utf8')));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
