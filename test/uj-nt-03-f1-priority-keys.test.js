'use strict';
// ============================================================================
// UJ-NT-03-F1 — صفر إشعارات بلا مفتاح أولوية: كل إشعار بيتحل لمفتاح من إشاراته
//   (type → kind → بادئة tag → ref_type → نوع الرابط → مسار الرابط → other)
//   و GET /api/notify/keys بيرجّع المفاتيح اللي لسه محتاجة ضبط في settings.notif_priority.
//   node test/uj-nt-03-f1-priority-keys.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-nt-03-f1-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const N = require(path.join(ROOT, 'notify'));
const now = D.now();
const uid = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,created_at) VALUES(?,?,?,?,?,1,?,?)").run('u-ntf1', 'مستخدم', 'operations', 's', 'h', '01000000071', now).lastInsertRowid);

// إشعارات زي اللي بتتبعت فعلًا في النظام: كلها من غير type/kind صريح، بس لها url
const sent = [
  { title: 'مهمة جديدة', body: 'مهمة اتسندت', url: '/staff/#/tasks' },
  { title: 'نقلة جديدة عليك', body: 'نقلة', url: '/driver/' },
  { title: 'رحلتك بدأت', body: 'مرحلة', url: '/client/#/shipment/OP-2026-001' },
  { title: 'تنزيل نسخة احتياطية', body: 'نسخة', url: '/staff/#/backup' },
  { title: 'إشعار من غير رابط', body: 'نص بس' }
];
for (const s of sent) N.notify([uid], s);

const rk = N.recentKeys(50);
ok(rk.unkeyed === 0, 'صفر إشعارات بلا مفتاح', 'unkeyed=' + rk.unkeyed + ' من ' + rk.scanned);
ok(rk.keys.length > 0 && rk.keys.every((k) => !!k.key), 'كل مفتاح في القايمة له اسم', JSON.stringify(rk.keys.map((k) => k.key)));
const keys = rk.keys.map((k) => k.key);
ok(keys.includes('tasks') && keys.includes('driver') && keys.includes('shipment') && keys.includes('backup'), 'المفاتيح مستخرجة من مسار الرابط', JSON.stringify(keys));
ok(keys.includes('other'), 'الإشعار اللي مالوش رابط خالص ليه مفتاح other', JSON.stringify(keys));
ok(rk.without_priority.length > 0, 'المفاتيح اللي لسه محتاجة ضبط ظاهرة في without_priority', JSON.stringify(rk.without_priority.map((x) => x.key)));
ok(rk.without_priority.every((x) => x.key !== 'other' || x.via === 'default'), 'المفتاح المحتاج ضبط بيقول جاي من أنهي خطوة', JSON.stringify(rk.without_priority.map((x) => x.via)));

// ضبط أولوية لمفتاح مستخرج من المسار: بيشتغل من غير ما نلمس الكود
D.setSetting('notif_priority', { tasks: 'low', backup: 'urgent' });
const rk2 = N.recentKeys(50);
const tasks = rk2.keys.find((k) => k.key === 'tasks');
const backup = rk2.keys.find((k) => k.key === 'backup');
ok(tasks && tasks.priority === 'low' && tasks.configured === true, 'مفتاح tasks بقى «منخفض» بعد الضبط', JSON.stringify(tasks));
ok(backup && backup.priority === 'urgent' && backup.configured === true, 'مفتاح backup بقى «مستعجل» بعد الضبط', JSON.stringify(backup));
ok(rk2.without_priority.every((x) => x.key !== 'tasks' && x.key !== 'backup'), 'المفاتيح المضبوطة خرجت من قايمة المحتاج ضبط');

// الإشعار الجاي بنفس المسار بياخد الأولوية المضبوطة فعلًا
N.notify([uid], { title: 'مهمة تانية', body: 'اتسندت', url: '/staff/#/tasks?x=1' });
const row = D.db.prepare('SELECT priority,url FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uid);
ok(row && row.priority === 'low', 'الإشعار الجديد اتخزن بالأولوية المضبوطة', row && row.priority);


// نقطة الإرسال اللي كانت بتبعت بلا إشارة خالص (تنزيل النسخة الاحتياطية) — لازم يكون معاها رابط ونوع
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const bk = src.split('\n').find((l) => l.includes("title: 'تنزيل نسخة احتياطية'")) || '';
ok(/url: '\/staff\/#\/backup'/.test(bk) && /type: 'account'/.test(bk), 'إشعار تنزيل النسخة الاحتياطية بقى معاه رابط ونوع', bk.slice(0, 120));

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
