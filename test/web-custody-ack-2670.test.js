'use strict';
// ============================================================================
// WEB-CUSTODY-ACK-MISSING-TEXT-VERSION-HASH (2670) — إقرار العهدة من شاشة الويب
// العيب: شاشة السواق على الويب كانت بتبعت التأكيد من غير نسخة نص الإقرار وبصمتها.
//   السيرفر بيرفض/مايسجّلش الإقرار من غيرهم (قرار محمد ٢٠٢٦-١٢-٢٣)، فالنتيجة:
//   السواق يضغط «أكدت استلام العهدة» ويشوف رسالة نجاح، والبوابة تفضل مقفولة والرحلة مش بتتحرك.
// المطلوب (نفس قرار ٢٣ ديسمبر): النص يتعرض بالحرف · ☐ «أقررت بما سبق» · البصمة تتحسب في
//   المتصفح من نفس النص المعروض · النسخة والبصمة يتبعتوا مع التأكيد · الرد لازم يقول إن الإقرار
//   اتسجل فعلًا. ولو أي عميل تاني بعت ناقص، السيرفر يسجّله في التدقيق (مراقبة، مش منع).
//   node test/web-custody-ack-2670.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// ---- قاعدة في الذاكرة (نفس نمط test/custody-ack-sheet.test.js) ----
const mem = new DatabaseSync(':memory:');
mem.exec(`CREATE TABLE operations (code TEXT PRIMARY KEY, driver TEXT, status TEXT, has_custody TEXT,
  c_custody REAL, s_custody REAL, custody_confirms TEXT, custody_driver_ack TEXT, custody_client_ack TEXT,
  custody_delegations TEXT, load_arrived_at TEXT, dwell_json TEXT, updated_at TEXT, updated_by TEXT)`);
mem.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, name TEXT, role TEXT, party TEXT)');
mem.exec('CREATE TABLE drivers (code TEXT, user_id INTEGER)');
mem.exec("INSERT INTO users(id,username,name,role,party) VALUES(1,'drv1','سواق تجريبي','driver','DRV-1')");
mem.exec("INSERT INTO drivers(code,user_id) VALUES('DRV-1',1)");
mem.exec("INSERT INTO operations(code,driver,status,has_custody,c_custody,load_arrived_at) VALUES('OP-2670-A','DRV-1','تم التحميل','نعم',5000,'2026-12-28T03:00:00Z')");
mem.exec("INSERT INTO operations(code,driver,status,has_custody,c_custody,load_arrived_at) VALUES('OP-2670-B','DRV-1','تم التحميل','نعم',5000,'2026-12-28T03:10:00Z')");

const D = {
  db: { prepare: (q) => mem.prepare(q), exec: (q) => mem.exec(q) },
  now: () => '2026-12-28T04:00:00Z',
  audit: () => {}, bump: () => {},
  update: (t, code, patch, by) => { const ks = Object.keys(patch); mem.prepare('UPDATE ' + t + ' SET ' + ks.map((k) => k + '=?').join(',') + ' WHERE code=?').run(...ks.map((k) => patch[k]), code); },
  tx: (fn) => fn(),
};
const dbP = require.resolve('../db'); require.cache[dbP] = { id: dbP, filename: dbP, loaded: true, exports: D };
const alP = require.resolve('../actionlog'); require.cache[alP] = { id: alP, filename: alP, loaded: true, exports: { log() {} } };

let CA;
try { CA = require('../custodyack'); } catch (e) { console.log('✗ تحميل custodyack.js فشل — ' + e.message); process.exit(1); }
const APPSRC = R('public/app.js'), DRVSRC = R('driver.js');

const drv = { username: 'drv1', name: 'سواق تجريبي', role: 'driver', id: 1, party: 'DRV-1' };
const throwsWith = (fn, status, label) => { try { fn(); ok(false, label, 'ما رماش خطأ'); } catch (e) { ok(e.status === status, label, 'status=' + e.status + ' msg=' + e.message); } };
const info = CA.ackTextInfo();

// ---- ١) الشاشة: النص بيتعرض، البصمة بتتحسب من المعروض، والنسخة والبصمة بيتبعتوا ----
ok(/function drvCustAckSheet\(t\)/.test(APPSRC), 'WEB-CUSTODY-ACK: شيت الإقرار موجود في شاشة السواق (drvCustAckSheet)');
ok(/pTxt\.textContent = text/.test(APPSRC), 'النص بيتعرض بالحرف (textContent) — مش ترجمة تغيّر اللي السواق شافه');
ok(/أقررت بما سبق/.test(APPSRC) && /!chk\.checked/.test(APPSRC), 'مربع «أقررت بما سبق» موجود والتأكيد بيتقفل من غيره');
ok(/crypto\.subtle\.digest\('SHA-256'/.test(APPSRC) && /drvSha256/.test(APPSRC), 'البصمة بتتحسب في المتصفح من نفس النص المعروض');
ok(/hash !== info\.hash/.test(APPSRC), 'لو النص اللي اتعرض اتغيّر عن نص السيرفر، الشاشة بترفض قبل ما تبعت');
ok(/stage: 'بعد التحميل', ack_text_version: info && info\.version, ack_text_hash: hash/.test(APPSRC), 'التأكيد بيبعت نسخة النص وبصمته للسيرفر');
ok(/custody_ack_recorded === false/.test(APPSRC), 'الشاشة بتتأكد إن الإقرار اتسجل فعلًا (مش بس رسالة نجاح)');
ok(!/drvCustConfirm/.test(APPSRC), 'النداء القديم اللي كان بيسجّل من غير نسخة النص اتشال');
ok(/onclick: \(\) => drvCustAckSheet\(t\)/.test(APPSRC), 'زرار «أكدت استلام العهدة» بيفتح الشيت');
ok(/stage: 'قبل التحرك'|stage: 'بعد التحميل'/.test(APPSRC) && !/custody-confirm', \{ method: 'POST', body: \{ code: t\.code, stage: 'قبل التحرك' \} \}/.test(APPSRC), 'مفيش نداء custody-confirm ناقص النسخة والبصمة');

// ---- ٢) السيرفر: النص والنسخة والبصمة بيوصلوا للشاشة، والناقص بيتسجل في التدقيق ----
ok(/custody_ack_text: \(\(\) => \{ try \{ return require\('\.\/custodyack'\)\.ackTextInfo\(\)/.test(DRVSRC), 'حمولة الرحلة للسواق فيها نص الإقرار ونسخته وبصمته');
ok(/custody_ack_text_missing/.test(DRVSRC), 'أي عميل يبعت تأكيد من غير نسخة النص بيتسجل في التدقيق (مراقبة، مش منع)');

// ---- ٣) السلوك: من غير نسخة/بصمة مفيش إقرار، وبالاتنين الإقرار بيتسجل ----
throwsWith(() => CA.driverAck({ op: 'OP-2670-A', user: drv }), 400, 'تأكيد من غير نسخة/بصمة = مرفوض (400) — ده اللي كان بيخلي البوابة مقفولة');
throwsWith(() => CA.driverAck({ op: 'OP-2670-A', user: drv, text_version: info.version, text_hash: 'x'.repeat(64) }), 409, 'بصمة مش مطابقة لنص السيرفر = مرفوض (409)');
ok(!CA.state(mem.prepare("SELECT * FROM operations WHERE code='OP-2670-A'").get()).driver_ok, 'بعد المحاولتين: مفيش إقرار مسجل على النقلة');
const res = CA.driverAck({ op: 'OP-2670-B', user: drv, text_version: info.version, text_hash: info.hash, ip: '10.0.0.7' });
ok(res && res.ok === true && res.driver_ok === true, 'تأكيد بنسخة النص وبصمته = الإقرار اتسجل والبوابة بتتفتح');
const rec = CA.state(mem.prepare("SELECT * FROM operations WHERE code='OP-2670-B'").get()).driver;
ok(rec && rec.text_version === info.version && rec.text_hash === info.hash, 'الإقرار محفوظ بنسخة النص وبصمته اللي الشاشة عرضتهم');

console.log(fails ? '\n✗ ' + fails + ' فشل من ' + checks : '\n✓ كل الـ' + checks + ' فحص عدّوا');
process.exit(fails ? 1 : 0);
