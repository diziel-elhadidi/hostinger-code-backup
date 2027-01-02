'use strict';
// ============================================================================
// test/backup-download-code-0102.test.js — بند BACKUP-DOWNLOAD-CODE (٢ يناير ٢٠٢٧ · قرار main)
//
// العيب: زرار «تنزيل» في شاشة #/backup كان بيطلب كود تأكيد العملية (bkconfirm) وبس،
// والسيرفر في نفس العملية (action='get') بيطلب كمان كود إيميل التنزيل
// (backupotp purpose=backup_download). فالكود اللي الشاشة بتبعته مكانش كفاية،
// والسيرفر كان بيرفض التنزيل دايمًا — زرار موجود في الشاشة وبيرفضه السيرفر.
//
// الإصلاح: الشاشة بتطلب كود التنزيل (backup-x/otp purpose=backup_download) وبتسأل عليه
// وبتبعته في نفس الطلب مع كود تأكيد العملية.
//
// التيست بيثبت تلات حاجات مش كلام:
//   ١) السيرفر فعلاً بيفرض كود التنزيل على action='get' (وإلا الإصلاح مش لازم).
//   ٢) كود التنزيل الصح بيعدي، والغلط/المستخدم بيتحرق.
//   ٣) الشاشة بقت بتطلب الكود وبتبعته في نفس الطلب.
//
//   node test/backup-download-code-0102.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('bkdl');
process.env.NODE_ENV = 'test';

const ROOT = path.join(__dirname, '..');
const D = require('../db');
const OTP = require('../backupotp');
const appSrc = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };
const thrown = (fn) => { try { fn(); return null; } catch (e) { return String((e && e.message) || e); } };

// ---- ١) السيرفر بيفرض الكودين على التنزيل ----
const getBranch = (() => {
  const i = srvSrc.indexOf("if (b.action === 'get')");
  return i < 0 ? '' : srvSrc.slice(i, i + 700);
})();
ok(!!getBranch, 'عملية التنزيل (get) موجودة في السيرفر');
ok(/bkconfirm'\)\.verifyCode\(u, 'get'/.test(getBranch), 'السيرفر بيطلب كود تأكيد العملية (bkconfirm/get)');
ok(/backupotp'\)\.verify\(u, 'backup_download'/.test(getBranch), 'السيرفر بيطلب كود إيميل التنزيل (backupotp/backup_download)');
ok(/b\.code/.test(getBranch), 'السيرفر بيقرا كود التنزيل من الطلب (b.code)');

// ---- ٢) سلوك الكود: مفيش كود = رفض، كود صح = نجاح، الاستخدام التاني = مرفوض ----
const u = { id: 9911, username: 'dl-tester', salt: 's1' };
const msgNone = thrown(() => OTP.verify(u, 'backup_download', '123456'));
ok(!!msgNone && /كود جديد|صلاحيته|منتهي/.test(msgNone), 'من غير كود مُصدر: رفض واضح', msgNone);

const code = '654321', salt = crypto.randomBytes(8).toString('hex');
const hash = crypto.createHash('sha256').update(`${salt}|${u.id}|backup_download|${u.salt}|${code}`).digest('hex');
D.db.prepare("DELETE FROM backup_otp WHERE user_id=? AND purpose='backup_download'").run(u.id);
D.db.prepare('INSERT INTO backup_otp(user_id,purpose,hash,csalt,expires,attempts,sent_at) VALUES(?,?,?,?,?,0,?)')
  .run(u.id, 'backup_download', hash, salt, Date.now() + 600000, Date.now());
ok(OTP.verify(u, 'backup_download', code) === true, 'كود التنزيل الصح بيعدي');
const msgAgain = thrown(() => OTP.verify(u, 'backup_download', code));
ok(!!msgAgain, 'الكود بيتحرق بعد الاستخدام (المرة التانية مرفوضة)', msgAgain);

// ---- ٣) الشاشة: بتطلب الكود وبتبعته ----
const getFn = (() => {
  const i = appSrc.indexOf('// BACKUP-DOWNLOAD-CODE');
  return i < 0 ? '' : appSrc.slice(i, i + 1400);
})();
ok(!!getFn, 'دالة التنزيل المعدّلة موجودة في الشاشة');
ok(/backup-x\/otp/.test(getFn) && /backup_download/.test(getFn), 'الشاشة بتطلب كود التنزيل (backup-x/otp purpose=backup_download)');
ok(/askText\('وصلك كود تنزيل/.test(getFn), 'الشاشة بتسأل المستخدم على كود التنزيل');
ok(/confirm_code: code, code: String\(ocode\)\.trim\(\)/.test(getFn), 'الشاشة بتبعت الكودين في نفس الطلب (confirm_code + code)');
ok(!/const get = \(f\) => async \(\) => \{ if \(!apL\.value\) return toast\('اكتب كلمة مرور حسابك في الخانة فوق القايمة'\); const code = await bkCode\('get', apL\.value\); if \(!code\) return; try \{ const sha = await dl\(\{ action: 'get', name: f\.name, confirm_code: code \}/.test(appSrc), 'الشكل القديم (من غير كود التنزيل) اتشال');

// ---- ٤) الترجمة ----
const cat = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const ar = 'وصلك كود تنزيل من ٦ أرقام على إيميل حسابك (صالح ١٠ دقايق). اكتبه هنا:';
const hit = Object.values(cat.entries).find((e) => e && e.ar === ar);
ok(!!hit && !!String(hit.en || '').trim(), 'نص الكود الجديد له إنجليزي في القاموس المرجعي', hit && hit.en);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
console.log('BACKUP-DOWNLOAD-CODE: ' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
