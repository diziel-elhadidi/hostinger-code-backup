'use strict';
// ============================================================================
// test/p432-browser-keypair.test.js — بند ٤٣٢: الزوج بيتولّد في متصفح المالك، السيرفر بيحمل العام بس
//   node test/p432-browser-keypair.test.js
// ============================================================================
const path = require('node:path'), fs = require('node:fs'), crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const throws = (fn, re, label) => { try { fn(); ok(false, label, 'مافیش خطأ'); } catch (e) { ok(re.test(String(e.message)), label, String(e.message).slice(0, 90)); } };

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)`);
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', {
  DATA_DIR: '/tmp', db, now: () => '2026-12-18T00:00:00.000Z',
  audit: (u, a, e, c, d) => db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run('x', u, a, e, c, JSON.stringify(d)),
});
const KP = require('../bkkeypair');

// المتصفح هو اللي بيولّد — الاختبار بيقف مكانه بـnode
const pair = (bits) => crypto.generateKeyPairSync('rsa', { modulusLength: bits || 3072, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const p1 = pair(3072);

// ---------- ١) تسجيل مفتاح عام جاي من المتصفح ----------
const r1 = KP.registerPublic('owner', p1.publicKey, false);
ok(r1.kid && r1.fingerprint && r1.bits === 3072, 'المفتاح العام من المتصفح اتسجل (كود + بصمة + ٣٠٧٢ بت)', JSON.stringify({ kid: r1.kid, fp: r1.fingerprint, bits: r1.bits }));
ok(r1.private_pem === undefined && r1.private === undefined, 'الرد مافيهوش أي مفتاح خاص');
const stored = KP.activeKey();
ok(stored && stored.public_pem.includes('BEGIN PUBLIC KEY'), 'المخزَّن على السيرفر مفتاح عام بس');
ok(!/PRIVATE/.test(stored.public_pem), 'مفيش أي أثر لمفتاح خاص في قاعدة البيانات');
ok(stored.fingerprint === r1.fingerprint, 'البصمة متطابقة');

// ---------- ٢) التشفير بيشتغل بالمخزَّن فعلًا ----------
const fileKey = crypto.randomBytes(32);
const w = KP.wrapKey(fileKey);
ok(w.kid === r1.kid && Buffer.isBuffer(w.wrapped), 'مفتاح الملف بيتغلّف بالعام المخزَّن');
const back = crypto.privateDecrypt({ key: p1.privateKey, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, w.wrapped);
ok(back.equals(fileKey), 'المالك بيفك الغلاف بالخاص اللي في متصرفه — السيرفر مش قادر');

// ---------- ٣) رفض المفاتيح الضعيفة/الغلط ----------
throws(() => KP.registerPublic('owner', pair(2048).publicKey, true), /3072/, 'مفتاح ٢٠٤٨ بت مرفوض (ضعيف)');
const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256', publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
throws(() => KP.registerPublic('owner', ec.publicKey, true), /RSA/, 'مفتاح مش RSA مرفوض');
throws(() => KP.registerPublic('owner', '-----BEGIN PUBLIC KEY-----\nxxxx\n-----END PUBLIC KEY-----', true), /مش صالح/, 'PEM تالف مرفوض');
throws(() => KP.registerPublic('owner', '', true), /مطلوب/, 'مفتاح فاضي مرفوض');

// ---------- ٤) مش بيستبدل مفتاح شغال من غير تأكيد صريح ----------
throws(() => KP.registerPublic('owner', pair(3072).publicKey, false), /شغال بالفعل/, 'مفتاح جديد فوق مفتاح شغال: مرفوض من غير تأكيد');
ok(KP.activeKey().kid === r1.kid, 'المفتاح الشغال ما اتغيرش');

// ---------- ٥) التدوير بتأكيد صريح ----------
const p2 = pair(3072);
const r2 = KP.registerPublic('owner', p2.publicKey, true);
ok(r2.kid !== r1.kid && KP.activeKey().kid === r2.kid, 'التدوير بتأكيد صريح: المفتاح اتغير');
const w2 = KP.wrapKey(fileKey);
const back2 = crypto.privateDecrypt({ key: p2.privateKey, oaepHash: 'sha256', padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, w2.wrapped);
ok(back2.equals(fileKey), 'بعد التدوير: الغلاف بيتفك بالخاص الجديد');
const rot = db.prepare("SELECT COUNT(*) c FROM audit WHERE action='backup_keypair_rotate'").get().c;
ok(rot === 1, 'التدوير مسجل في التدقيق');

// ---------- ٦) مفيش توليد على السيرفر ولا مفتاح خاص بيرجع من أي مكان ----------
const src = fs.readFileSync(path.join(__dirname, '..', 'bkkeypair.js'), 'utf8');
ok(!/generateKeyPairSync/.test(src), 'bkkeypair.js مبقى فيه توليد مفاتيح على السيرفر');
ok(/module\.exports = \{ activeKey, registerPublic/.test(src), 'bkkeypair صدر registerPublic بدل generate');
const NI = fs.readFileSync(path.join(__dirname, '..', 'nightly.js'), 'utf8');
ok(/registerKeypair/.test(NI) && !/function generateKeypair/.test(NI), 'nightly عندها registerKeypair ومفيش generateKeypair');
ok(!/private_pem/.test(NI), 'nightly مبيرجعش مفتاح خاص في أي رد');
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/keypair_register/.test(srv), 'السيرفر عنده مسار تسجيل المفتاح العام');
ok(/توليد المفتاح أصبح في متصفحك (بند 432): /.test(srv), 'مسار التوليد القديم بيرفض ويوجّه للمتصفح');

// ---------- ٧) الواجهة: التوليد في المتصفح + نسختين قبل القفل ----------
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/crypto\.subtle\.generateKey/.test(app), 'الواجهة بتولّد الزوج في المتصفح (WebCrypto)');
ok(/exportKey\('pkcs8'/.test(app) && /exportKey\('spki'/.test(app), 'بتصدّر العام والخاص من المتصفح');
ok(/keypair_register/.test(app), 'بتبعت للسيرفر العام بس عبر keypair_register');
const genBlock = app.slice(app.indexOf('const genKeypair = async'), app.indexOf('const genKeypair = async') + 3500);
ok(!/private_pem/.test(genBlock) && !/private_pem\s*:/.test(app), 'الخاص مبيتبعتش في أي طلب للسيرفر');
ok(/bk-key-2copies/.test(app) && /bk-key-done/.test(app), 'شاشة الحفظ فيها تأكيد نسختين قبل القفل');
ok(/disabled: 'disabled'/.test(genBlock), 'زرار القفل مقفول لحد ما النسختين يتأكدوا');
ok(/a\.download = file/.test(app), 'فيه تنزيل ملف للمفتاح الخاص');

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
