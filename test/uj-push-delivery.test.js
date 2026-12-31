'use strict';
// ============================================================================
// UJ-PUSH-01/02 — تسليم إشعارات الموبايل: إعادة محاولة + تتبّع وصول
//   القديم: الـpush الفاشل كان بيزود عدّاد وخلاص — مفيش إعادة، ومفيش أي أثر
//   إن الإشعار وصل ولا لأ. الإشعار اللي بيتبعت ومبيوصلش أسوأ من اللي مبيتبعتش.
//   node test/uj-push-delivery.test.js
// ============================================================================
async function main() {
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-push-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.PUSH_ALLOW_HOST = 'push.example.test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const N = require(path.join(ROOT, 'notify'));
const crypto = require('node:crypto');
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }

const uid = Number(db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,created_at) VALUES(?,?,?,?,?,1,?,?)").run('u-push', 'مستخدم', 'operations', 's', 'h', '01000000074', D.now()).lastInsertRowid);
const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
db.prepare('INSERT INTO push_subs(user_id,endpoint,p256dh,auth,created_at,fails) VALUES(?,?,?,?,?,0)').run(uid, 'https://push.example.test/ep-1', ecdh.getPublicKey().toString('base64url'), crypto.randomBytes(16).toString('base64url'), D.now());

// ---------- ١) فشل مؤقت → إعادة محاولة + سجل تسليم ----------
let calls = 0, mode = 500;
global.fetch = async () => { calls++; return { status: mode, ok: mode >= 200 && mode < 300 }; };
N.notify([uid], { title: 'إشعار تجربة', body: 'x', url: '/staff/#/tasks', type: 'trip' });
await new Promise((r) => setTimeout(r, 120));
const retry = db.prepare('SELECT * FROM push_retry').all();
ok(retry.length === 1, 'الـpush الفاشل دخل طابور إعادة المحاولة', retry.length);
ok(!!retry[0] && retry[0].tries >= 1 && !!retry[0].next_at, 'الطابور فيه عدد المحاولات وموعد الإعادة', retry[0] && [retry[0].tries, retry[0].next_at].join('|'));
const del1 = db.prepare('SELECT * FROM push_delivery').all();
ok(del1.length === 1 && del1[0].ok === 0, 'محاولة الفشل اتسجلت في سجل التسليم', JSON.stringify(del1.map((x) => x.ok)));
ok(!!del1[0] && !!del1[0].nid, 'سجل التسليم مربوط برقم الإشعار', del1[0] && del1[0].nid);

// ---------- ٢) الإعادة بتنجح لما الخدمة ترجع ----------
mode = 201;
db.prepare('UPDATE push_retry SET next_at=?').run('2000-01-01T00:00:00Z');
const rp = await N.retryPush();
ok(rp.ok && rp.sent === 1, 'الإعادة نجحت', JSON.stringify(rp));
ok(db.prepare('SELECT COUNT(*) n FROM push_retry').get().n === 0, 'الصف اتشال من الطابور بعد النجاح');
const del2 = db.prepare('SELECT * FROM push_delivery ORDER BY id').all();
ok(del2.length === 2 && del2[1].ok === 1, 'التسليم الناجح اتسجل كمان', JSON.stringify(del2.map((x) => x.ok)));

// ---------- ٣) الاشتراك الملغي (410) بيتشال من غير إعادة ----------
mode = 410;
const uid2 = Number(db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,created_at) VALUES(?,?,?,?,?,1,?,?)").run('u-push2', 'تاني', 'operations', 's', 'h', '01000000075', D.now()).lastInsertRowid);
db.prepare('INSERT INTO push_subs(user_id,endpoint,p256dh,auth,created_at,fails) VALUES(?,?,?,?,?,0)').run(uid2, 'https://push.example.test/ep-2', ecdh.getPublicKey().toString('base64url'), crypto.randomBytes(16).toString('base64url'), D.now());
N.notify([uid2], { title: 'إشعار تاني', body: 'x', url: '/staff/#/tasks', type: 'trip' });
await new Promise((r) => setTimeout(r, 120));
ok(db.prepare('SELECT COUNT(*) n FROM push_subs WHERE user_id=?').get(uid2).n === 0, 'الاشتراك الملغي اتشال');
ok(db.prepare('SELECT COUNT(*) n FROM push_retry WHERE sub_id NOT IN (SELECT id FROM push_subs)').get().n === 0, 'مفيش إعادة محاولة لاشتراك ملغي');

// ---------- ٤) إحصائيات التسليم للمستخدم ----------
const st = N.pushDeliveryStats(uid);
ok(st.ok >= 1 && st.fail >= 1 && st.queued === 0, 'إحصائيات التسليم بتحسب الناجح والفاشل والطابور', JSON.stringify(st));

// ---------- ٥) محاولة سادسة بتسقط من الطابور ----------
mode = 500;
db.prepare('INSERT INTO push_retry(sub_id,payload,tries,next_at,last_err,created_at) VALUES((SELECT id FROM push_subs WHERE user_id=?),?,5,?,?,?)').run(uid, JSON.stringify({ title: 'x', nid: 1 }), '2000-01-01T00:00:00Z', '500', D.now());
const rp2 = await N.retryPush();
ok(rp2.dropped >= 1, 'المحاولة اللي عدّت الحد بتسقط من الطابور', JSON.stringify(rp2));

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
}
main().then(() => { console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail); process.exit(fail ? 1 : 0); });
