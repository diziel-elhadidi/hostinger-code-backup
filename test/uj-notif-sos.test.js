'use strict';
// ============================================================================
// UJ-NOTIF-SOS — إشعار الاستغاثة أعلى أولوية، ومايتحبسش في مواعيد الصمت، ومايتجمعش
//   node test/uj-notif-sos.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-uj-sos-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const N = require(path.join(ROOT, 'notify'));
const uid = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,created_at) VALUES(?,?,?,?,?,1,?,?)").run('u-sos', 'مستخدم', 'operations', 's', 'h', '01000000076', D.now()).lastInsertRowid);

// نافذة صمت حوالين الوقت الحالي بتوقيت القاهرة
const fmt = (m) => String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0');
const cairoMin = (() => { const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()); const m = f.match(/^(\d{1,2}):(\d{2})$/); return +m[1] * 60 + +m[2]; })();
D.setSetting('notif_quiet', { from: fmt(cairoMin - 5), to: fmt(cairoMin + 5), tz: 'Africa/Cairo' });

// ١) الاستغاثة مستعجلة دايمًا
const pol = N.notifPolicy();
const r = N.resolvePriority({ kind: 'sos', type: 'sos' }, pol);
ok(r.priority === 'urgent' && r.key === 'sos', 'الاستغاثة أولويتها مستعجل دايمًا', JSON.stringify(r));
D.setSetting('notif_priority', { sos: 'low' });   // حتى لو حد حاول يخفّضها
const r2 = N.resolvePriority({ kind: 'sos' }, N.notifPolicy());
ok(r2.priority === 'urgent', 'إعداد مخفّض للاستغاثة ما بيأثرش', r2.priority);

// ٢) الاستغاثة ما بتتحبسش في مواعيد الصمت
N.notify([uid], { title: 'استغاثة من سواق', body: 'OP-1', url: '/staff/#/sos/OP-1', kind: 'sos', type: 'sos', tag: 'sos-OP-1' });
const row = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uid);
ok(row && row.hold_until == null, 'الاستغاثة ما اتحبستش في مواعيد الصمت', row && row.hold_until);
ok(row && row.priority === 'urgent', 'اتخزنت بأولوية مستعجل', row && row.priority);

// ٣) إشعار عادي في نفس اللحظة بيتحبس (للتأكيد إن النافذة شغالة أصلًا)
N.notify([uid], { title: 'تحديث عادي', body: 'x', url: '/staff/#/tasks', type: 'tasks', tag: 't-normal-1' });
const n2 = D.db.prepare("SELECT * FROM notifications WHERE user_id=? AND tag='t-normal-1'").get(uid);
ok(!!n2 && n2.hold_until != null, 'الإشعار العادي بيتحبس في نفس النافذة (الفحص مش وهمي)', n2 && n2.hold_until);

// ٤) استغاثتين بنفس التاج في ساعة = الاتنين بيتسجلوا (مفيش تجميع)
N.notify([uid], { title: 'استغاثة تانية', body: 'OP-1', url: '/staff/#/sos/OP-1', kind: 'sos', type: 'sos', tag: 'sos-OP-1' });
ok(D.db.prepare("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND tag='sos-OP-1'").get(uid).n === 2, 'الاستغاثة ما بتتجمعش — كل نداء بيوصل', D.db.prepare("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND tag='sos-OP-1'").get(uid).n);

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
