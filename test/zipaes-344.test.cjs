'use strict';
// test/zipaes-344.test.cjs — بند ٣٤٤: ZIP-AES في النسخ الاحتياطي (zipaes.js).
// الدليل القديم كان grep (وجود 'pbkdf2Sync' وغياب 'scrypt') — بيثبت الاختيار في النص مش إن التشفير شغال فعليًا.
// هنا فحص تشغيلي حقيقي: تشفير حقيقي وفك تشفير حقيقي بـ encryptZip/decryptZip.
// شرط الفشل: لو فك التشفير بكلمة السر الصحيحة ما رجّعش نفس البايتات الأصلية حرفيًا، أو لو كلمة سر غلط
// نجحت في الفتح، أو لو تلاعب بايت واحد في الملف المشفّر ما كشفوش (فشل التوثيق HMAC) — الاختبار يفشل.
const assert_ = require('node:assert');
const Z = require('../zipaes');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const original = Buffer.from('بيانات تجريبية سرية لاختبار التشفير — ' + 'x'.repeat(5000), 'utf8');
const pw = 'كلمة-سر-قوية-123!';
const zip = Z.encryptZip('app.db', original, pw, new Date('2026-12-18T10:00:00Z'));

ok(Buffer.isBuffer(zip) && zip.length > 50, 'encryptZip رجّع بافر ZIP فيه بيانات (هيدرز + توثيق)', 'len=' + (zip && zip.length));
// توقيع ملف ZIP قياسي (PK\x03\x04) في أول local file header
ok(zip.readUInt32LE(0) === 0x04034b50, 'الملف الناتج فيه توقيع ZIP local-header صحيح');

// ---- الفحص الجوهري: فك التشفير بكلمة السر الصح بيرجّع نفس البيانات بالظبط ----
const back = Z.decryptZip(zip, pw);
ok(Buffer.isBuffer(back), 'decryptZip رجّع بافر');
ok(back.equals(original), 'فك التشفير بكلمة السر الصحيحة يرجّع نفس البايتات الأصلية 100%', 'len back=' + (back && back.length) + ' len orig=' + original.length);

// ---- كلمة سر غلط لازم تفشل (مش تفك حاجة غلط بصمت) ----
let wrongThrew = false, wrongMsg = '';
try { Z.decryptZip(zip, pw + 'x'); } catch (e) { wrongThrew = true; wrongMsg = e.message; }
ok(wrongThrew, 'فك التشفير بكلمة سر غلط بيرمي استثناء ولا يرجّع بيانات', wrongMsg);
ok(wrongThrew && /كلمة السر غلط/.test(wrongMsg), 'رسالة الخطأ بتحدد إن كلمة السر غلط', wrongMsg);

// ---- تلاعب في البايتات المشفرة لازم يكتشفه التوثيق (HMAC) ----
const tampered = Buffer.from(zip);
// نقلب بت واحد في نص الـbody (بعد الهيدر المحلي + الاسم + الـextra) — جوه الـciphertext
const flipAt = 30 + Buffer.byteLength('app.db') + 11 + 20; // جوه الـsalt/body، قبل الـMAC
tampered[flipAt] = tampered[flipAt] ^ 0xff;
let tamperThrew = false, tamperMsg = '';
try { Z.decryptZip(tampered, pw); } catch (e) { tamperThrew = true; tamperMsg = e.message; }
ok(tamperThrew, 'تلاعب ببايت واحد في الملف المشفّر بيخلي فك التشفير يفشل (ما يمررش بصمت)', tamperMsg);

// ---- ملف مش من نوعنا (توقيع غلط أو method flag مختلف) لازم يترفض فورًا ----
let badFileThrew = false;
try { Z.decryptZip(Buffer.alloc(40), pw); } catch (e) { badFileThrew = true; }
ok(badFileThrew, 'بافر عشوائي مش ملف ديزل المشفّر بيترفض فورًا من غير ما يحاول يفك تشفير');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
