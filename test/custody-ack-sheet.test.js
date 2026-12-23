'use strict';
// ============================================================================
// إقرار استلام العهدة من شاشة النص (قرار محمد ٢٠٢٦-١٢-٢٣، عبر main)
// ١) النص القانوني بيتعرض للسواق في شيت: النص + ☐ «أقررت بما سبق» + «تأكيد».
// ٢) الزرار الأصلي («استلمت — بعد التحميل») بيفتح الشيت بس — مايسجّلش إقرار.
// ٣) الإقرار يتسجل بس عند «تأكيد»، ومعه: هوية السواق · كود النقلة · نسخة النص ·
//    بصمة النص (sha256) · وقت السيرفر.
// ٤) السيرفر بيرفض إقرار من غير نسخة + بصمة مطابقة (مفيش إقرار تلقائي).
//   node test/custody-ack-sheet.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// ---- قاعدة في الذاكرة: بنستبدل db.js و actionlog.js عشان الاختبار ما يلمسش داتا حقيقية ----
const mem = new DatabaseSync(':memory:');
mem.exec(`CREATE TABLE operations (code TEXT PRIMARY KEY, driver TEXT, status TEXT, has_custody TEXT,
  c_custody REAL, s_custody REAL, custody_confirms TEXT, custody_driver_ack TEXT, custody_client_ack TEXT,
  custody_delegations TEXT, load_arrived_at TEXT, dwell_json TEXT, updated_at TEXT, updated_by TEXT)`);
mem.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, name TEXT, role TEXT, party TEXT)');
mem.exec('CREATE TABLE drivers (code TEXT, user_id INTEGER)');
mem.exec("INSERT INTO users(id,username,name,role,party) VALUES(1,'drv1','سواق تجريبي','driver','DRV-1')");
mem.exec("INSERT INTO drivers(code,user_id) VALUES('DRV-1',1)");
mem.exec("INSERT INTO operations(code,driver,status,has_custody,c_custody,load_arrived_at) VALUES('OP-ACK-1','DRV-1','تم التحميل','نعم',5000,'2026-12-23T03:00:00Z')");
mem.exec("INSERT INTO operations(code,driver,status,has_custody,c_custody,load_arrived_at) VALUES('OP-ACK-2','DRV-1','تم التحميل','نعم',5000,'2026-12-23T03:10:00Z')");

const FAKE_NOW = '2026-12-23T04:00:00Z';
const D = {
  db: { prepare: (q) => mem.prepare(q), exec: (q) => mem.exec(q) },
  now: () => FAKE_NOW,
  audit: () => {}, bump: () => {},
  update: (t, code, patch, by) => { const ks = Object.keys(patch); mem.prepare('UPDATE ' + t + ' SET ' + ks.map((k) => k + '=?').join(',') + ' WHERE code=?').run(...ks.map((k) => patch[k]), code); },
  tx: (fn) => fn(),
};
const dbP = require.resolve('../db'); require.cache[dbP] = { id: dbP, filename: dbP, loaded: true, exports: D };
const alP = require.resolve('../actionlog'); require.cache[alP] = { id: alP, filename: alP, loaded: true, exports: { log() {} } };

let CA;
try { CA = require('../custodyack'); } catch (e) { console.log('✗ تحميل custodyack.js فشل — ' + e.message); process.exit(1); }
const DRVSRC = R('driver.js'), APPSRC = R('public/app.js');

const drv = { username: 'drv1', name: 'سواق تجريبي', role: 'driver', id: 1, party: 'DRV-1' };
const throwsWith = (fn, status, label) => { try { fn(); ok(false, label, 'ما رماش خطأ'); } catch (e) { ok(e.status === status, label, 'status=' + e.status + ' msg=' + e.message); } };

// ---- ١) النص المعتمد ----
const info = CA.ackTextInfo();
ok(info && info.version === CA.ACK_TEXT_VERSION, 'نسخة النص معلومة (' + (info && info.version) + ')');
ok(info.version === '2026-12-23.2', 'نسخة النص اللي اتصلح فيها اسم الزرار (2026-12-23.2)');
ok(/الضغط على «استلمت — بعد التحميل» إقرار منك باستلام البضاعة والعهدة/.test(info.text) && /مسؤوليتك عنها من التحميل لحد التسليم والتفريغ/.test(info.text), 'السطر الأول بيسمّي الزرار الحقيقي «استلمت — بعد التحميل»');
ok(!/«استلمت البضاعة»/.test(info.text), 'مفيش إشارة لاسم زرار مش موجود («استلمت البضاعة»)');
ok(APPSRC.indexOf("'استلمت — بعد التحميل'") > 0 && info.text.indexOf('«استلمت — بعد التحميل»') > 0, 'اسم الزرار في الشاشة = الاسم اللي في النص');
ok(/في نقص أو تلف/.test(info.text) && /بعد الضغط النقص بيتحسب عليك/.test(info.text), 'السطر الثاني (النقص/التلف) موجود بالحرف');
ok(/^[0-9a-f]{64}$/.test(info.hash) && info.hash === CA.ackTextHash(), 'بصمة النص sha256 ثابتة ومطابقة');

// ---- ٢) مفيش إقرار من غير نسخة + بصمة ----
throwsWith(() => CA.driverAck({ op: 'OP-ACK-1', user: drv }), 400, 'إقرار من غير نسخة/بصمة = مرفوض (400)');
throwsWith(() => CA.driverAck({ op: 'OP-ACK-1', user: drv, text_version: CA.ACK_TEXT_VERSION }), 400, 'نسخة من غير بصمة = مرفوض (400)');
throwsWith(() => CA.driverAck({ op: 'OP-ACK-1', user: drv, text_version: CA.ACK_TEXT_VERSION, text_hash: 'x'.repeat(64) }), 409, 'بصمة غلط = مرفوض (409)');
throwsWith(() => CA.driverAck({ op: 'OP-ACK-1', user: drv, text_version: '2020-01-01.0', text_hash: CA.ackTextHash() }), 409, 'نسخة نص قديمة = مرفوض (409)');
ok(!CA.state(mem.prepare("SELECT * FROM operations WHERE code='OP-ACK-1'").get()).driver_ok, 'بعد كل المحاولات المرفوضة: مفيش إقرار مسجل');

// ---- ٣) الإقرار الصريح بيتسجل بكل اللي لازم ----
const res = CA.driverAck({ op: 'OP-ACK-1', user: drv, text_version: info.version, text_hash: info.hash, ip: '10.0.0.9' });
ok(res && res.ok === true && res.driver_ok === true, 'الإقرار الصريح بالنسخة والبصمة = اتسجل');
const rec = CA.state(mem.prepare("SELECT * FROM operations WHERE code='OP-ACK-1'").get()).driver;
ok(rec && rec.text_hash === info.hash, 'البصمة المحفوظة = بصمة النص اللي اتعرض');
ok(rec && rec.text_version === info.version, 'نسخة النص محفوظة مع الإقرار');
ok(rec && rec.op === 'OP-ACK-1' && rec.driver_code === 'DRV-1', 'كود النقلة وهوية السواق محفوظين في الإقرار');
const _atMs = rec && Date.parse(rec.at);
ok(rec && rec.at_source === 'server' && /^\d{4}-\d{2}-\d{2}T/.test(String(rec.at)) && Math.abs(Date.now() - _atMs) < 120000, 'الوقت هو وقت السيرفر لحظة الإقرار (مش وقت الجهاز، ومش وقت ثابت من العميل)');
ok(rec && rec.by === 'drv1' && rec.by_name === 'سواق تجريبي', 'اسم المستخدم اللي أقر محفوظ');
ok(rec && rec.ip === '10.0.0.9', 'IP الإقرار محفوظ');
throwsWith(() => CA.driverAck({ op: 'OP-ACK-1', user: drv, text_version: info.version, text_hash: info.hash }), 409, 'إقرار تاني على نفس النقلة = مرفوض (409)');

// ---- ٤) التوصيل في الكود: الشيت هو اللي بيسجّل، مش الزرار ----
ok(/checkAckText\(\{ version: b\.ack_text_version, hash: b\.ack_text_hash \}\)/.test(DRVSRC), 'مسار driver/custody-confirm بيتحقق من نسخة/بصمة الشيت قبل أي كتابة');
ok(/if \(_ackTx\) require\('\.\/custodyack'\)\.driverAck\(\{ op: o\.code, user: u, note, photo_id: b\.photo_id, text_version: _ackTx\.version, text_hash: _ackTx\.hash/.test(DRVSRC), 'كتابة إقرار العهدة مربوطة بالشيت (_ackTx) مش تلقائية');
ok(/custody_ack_recorded: !!_ackTx/.test(DRVSRC), 'الرد بيقول هل الإقرار اتسجل ولا لأ');
ok(/custody_ack_text: \(\(\) => \{ try \{ return require\('\.\/custodyack'\)\.ackTextInfo\(\)/.test(DRVSRC), 'النص والنسخة والبصمة بيوصلوا لشاشة السواق من السيرفر');
ok(/text_version: _ackTx \? _ackTx\.version : null, text_hash: _ackTx \? _ackTx\.hash : null/.test(DRVSRC), 'صف custody_confirms القديم بياخد النسخة والبصمة كمان');
ok(!/driverAck\(\{ op: o\.code, user: u, note, photo_id: b\.photo_id, ip:/.test(DRVSRC), 'مفيش نداء إقرار من غير نسخة/بصمة');

// ---- ٥) الشيت على الويب ----
ok(/function drvCustAckSheet\(t\)/.test(APPSRC), 'شيت الإقرار موجود في شاشة السواق');
ok(/أقررت بما سبق/.test(APPSRC), 'مربع «أقررت بما سبق» موجود');
ok(/'استلمت — بعد التحميل'/.test(APPSRC), 'الزرار اسمه «استلمت — بعد التحميل»');
ok(/pTxt\.textContent = text/.test(APPSRC), 'النص بيتعرض بالحرف (textContent) — من غير ترجمة تغيّر اللي السواق شافه');
ok(/drvSha256/.test(APPSRC) && /crypto\.subtle\.digest\('SHA-256'/.test(APPSRC), 'الشيت بيحسب بصمة النص اللي اتعرض في المتصفح');
ok(/stage: 'بعد التحميل', ack_text_version: info && info\.version, ack_text_hash: hash/.test(APPSRC), '«تأكيد» بيبعت النسخة والبصمة للسيرفر');
ok(!/drvCustConfirm/.test(APPSRC), 'النداء القديم اللي كان بيسجّل من غير نص اتشال');
ok(/onclick: \(\) => drvCustAckSheet\(t\)/.test(APPSRC), 'الزرار بيفتح الشيت — مش بيسجّل على طول');

console.log('\n' + (fails ? ('✗ ' + fails + ' فشل من ' + checks) : ('✓ كل الـ' + checks + ' فحص عدّوا')));
process.exit(fails ? 1 : 0);
