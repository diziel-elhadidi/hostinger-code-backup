// 2808 TEMP-PW-IN-NOTIFICATION — كان بيبعت باسورد مؤقت **جوه إشعار وجوه بريد**.
//   الإصلاح: توكن لمرة واحدة (hash في users.reset_token_hash + users.reset_expires، صالح ٣٠ دقيقة)،
//   والحساب بيبقى مقفول (باسورد عشوائي محدش يعرفه) لحد ما صاحبه يحط باسورده من لينك /reset?t=…
//   التيست بيثبت: مفيش باسورد في أي رسالة · التوكن بيتحقق · يتلغي أول استخدام · المنتهي مرفوض.
const H = require('./_evharness').boot('2808-temp-pw');
const fs = require('node:fs'), path = require('node:path');
const D = H.D, RP = require('../resetpw');
const ok = H.ok;

const uid = H.user('emp_reset2808', 'employee');   // H.user بترجّع id مباشرة

// ١) مفيش باسورد في نصوص الإشعار/البريد: الكود بيبعت **لينك** بس
const adm = fs.readFileSync(path.join(__dirname, '..', 'adminpw.js'), 'utf8');
ok(!/كلمة السر المؤقتة:/.test(adm), 'مفيش نص «كلمة السر المؤقتة:» في adminpw.js');
ok(!/كلمة السر المؤقتة:/.test(adm) && !/'\\s*\\+\\s*tempPw\\s*\\+/.test(adm), 'الباسورد المؤقت مش بيتحط في أي نص رسالة');
ok(/\/reset\?t=/.test(adm), 'الرسالة فيها لينك /reset?t=… بدل الباسورد');
ok(/require\('\.\/resetpw'\)/.test(adm), 'adminpw بيستخدم resetpw (توكن) مش باسورد');

// ٢) التوكن: بيتولد ويتخزن hash مش نص صريح
const t1 = RP.issue(uid);
ok(!!t1.token && t1.token.length >= 32, 'التوكن طويل وعشوائي — طوله ' + (t1.token || '').length);
const row = D.db.prepare('SELECT reset_token_hash, reset_expires FROM users WHERE id=?').get(uid);
ok(row && row.reset_token_hash === RP.hashToken(t1.token), 'المخزّن هو hash التوكن مش التوكن نفسه');
ok(row && row.reset_token_hash !== t1.token, 'النص الصريح مش مخزّن في القاعدة');
ok(row && Number(row.reset_expires) > Date.now(), 'الصلاحية في المستقبل (٣٠ دقيقة)');

// ٣) التحقق + الاستخدام مرة واحدة
ok(RP.check(t1.token).ok === true, 'التوكن الصالح بيتقبل');
const c1 = RP.consume(t1.token, 'Passw0rd!2026');
ok(c1.ok === true, 'أول استخدام بيحط الباسورد — الفعلي ' + JSON.stringify(c1));
ok(RP.check(t1.token).ok === false, 'نفس التوكن مرفوض بعد أول استخدام');
ok(RP.consume(t1.token, 'Another!2026').ok === false, 'إعادة الاستخدام مش بتغيّر الباسورد');
const after = D.db.prepare('SELECT must_change, reset_token_hash FROM users WHERE id=?').get(uid);
ok(Number(after.must_change) === 0 && after.reset_token_hash == null, 'must_change اتشال والتوكن اتمسح');

// ٤) المنتهي مرفوض
const t2 = RP.issue(uid);
D.db.prepare('UPDATE users SET reset_expires=? WHERE id=?').run(Date.now() - 1000, uid);
const exp = RP.check(t2.token);
ok(exp.ok === false && exp.code === 'EXPIRED', 'التوكن المنتهي مرفوض بكود EXPIRED — الفعلي ' + JSON.stringify(exp));

// ٥) باسورد ضعيف مرفوض
const t3 = RP.issue(uid);
const weak = RP.consume(t3.token, '123');
ok(weak.ok === false && weak.code === 'WEAK', 'باسورد أقل من ٨ حروف مرفوض — الفعلي ' + JSON.stringify(weak));
// ٦) إصدار توكن جديد بيلغي القديم
const t4 = RP.issue(uid);
RP.issue(uid);
ok(RP.check(t4.token).ok === false, 'إصدار توكن جديد بيلغي اللي قبله');

console.log('2808 TEMP-PW ' + JSON.stringify({ token_len: t1.token.length, stored_is_hash: row.reset_token_hash === RP.hashToken(t1.token), one_time: RP.check(t1.token).ok === false, expired_rejected: exp.code }));
H.done();
