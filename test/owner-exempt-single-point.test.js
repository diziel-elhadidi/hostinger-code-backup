'use strict';
// OWNER-EXEMPT-SINGLE-POINT — استثناءات المالك كانت كلها معلّقة على نداء واحد ممكن يرمي.
//   المشكلة: backupx.ownerNames() بتقرا القاعدة في كل نداء (adminNames + owner_accounts). أي خطأ فيها
//   (قاعدة مشغولة/مقفولة/الجدول مش موجود) كان بيرمي استثناء عند ~٢٠ مستدعي، وكل مستدعي بيتعامل مع الفشل
//   بطريقته: perms/itperms → false (المالك يفقد كل شيء)، adminpw → true. يعني عطل قاعدة لحظي بيشيل
//   استثناءات المالك في كل المواضع مرة واحدة، وبشكل متضارب.
//   الإصلاح: الدالة مبترميش استثناء أبدًا، وبترجّع آخر قايمة سليمة لمدة أقصاها OWNER_STALE_MS (١٠ دقايق)،
//   وبعدها [] (فشل مقفول). بعد أي تعليم/إلغاء تعليم الكاش بيتشال فورًا.
//   الفشل-الأول: على الكود القديم السطر ٤ بيرمي «no such table» والسطر ٥/٦ بيرموا برضه.
//   node test/owner-exempt-single-point.test.js
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('owner-exempt-');
process.env.DIZIEL_OWNER_STALE_MS = '150';   // نافذة قصيرة عشان نختبر انتهاء الصلاحية من غير انتظار ١٠ دقايق

const D = require('../db');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };

// أدمنّين: واحد مالك وواحد لأ
const ins = D.db.prepare('INSERT OR IGNORE INTO users(username,name,role,active) VALUES(?,?,?,1)');
ins.run('boss', 'المالك', 'admin'); ins.run('other', 'أدمن تاني', 'admin');
D.db.prepare('INSERT OR REPLACE INTO owner_accounts(username,decision_txt,set_by,at) VALUES(?,?,?,?)').run('boss', 'تيست', 'tester', new Date().toISOString());

const BX = require('../backupx');
const P = require('../perms');
const IT = require('../itperms');
const boss = { username: 'boss', role: 'admin' }, other = { username: 'other', role: 'admin' };

// ١) الحالة السليمة
ok('قبل الفشل: ownerNames = [boss]', JSON.stringify(BX.ownerNames()) === '["boss"]', JSON.stringify(BX.ownerNames()));
ok('قبل الفشل: perms.isOwner(boss) = true', P.isOwner(boss) === true);
ok('قبل الفشل: itperms.isOwner(boss) = true', IT.isOwner(boss) === true);
ok('قبل الفشل: perms.isOwner(other) = false', P.isOwner(other) === false);

// ٢) حقن فشل حقيقي: الجدول يتشال من غير ما نمسح البيانات
D.db.exec('ALTER TABLE owner_accounts RENAME TO owner_accounts_off');
let threw = null, got = null;
try { got = BX.ownerNames(); } catch (e) { threw = e; }
ok('فشل القراءة: ownerNames مبترميش استثناء', threw === null, threw && threw.message);
ok('فشل القراءة: المالك محتفظ باستثنائه من آخر قراءة سليمة', Array.isArray(got) && got.length === 1 && got[0] === 'boss', JSON.stringify(got));

let itThrew = null, itGot = null;
try { itGot = IT.isOwner(boss); } catch (e) { itThrew = e; }
ok('فشل القراءة: itperms.isOwner (كان بيبني على throw) = true ومفيش استثناء', itThrew === null && itGot === true, itThrew && itThrew.message);
ok('فشل القراءة: perms.isOwner(boss) = true', P.isOwner(boss) === true);
ok('فشل القراءة: perms.isOwner(other) = false (مش بيدّي استثناء لحد تاني)', P.isOwner(other) === false);

// ٣) الكاش مش قابل للتعديل من بره
const leaked = BX.ownerNames(); leaked.push('other');
ok('قايمة الكاش مش بتتعدل من المستدعي', JSON.stringify(BX.ownerNames()) === '["boss"]');

// ٤) بعد انتهاء النافذة: فشل مقفول — مفيش مالك (استثناءات مالك ملغي/قديم مبتتمدش)
const wait = (ms) => { const t = Date.now(); while (Date.now() - t < ms) { } };
wait(220);
ok('بعد انتهاء النافذة: مفيش استثناء ومفيش مالك (فشل مقفول)', JSON.stringify(BX.ownerNames()) === '[]', JSON.stringify(BX.ownerNames()));
ok('بعد انتهاء النافذة: perms.isOwner(boss) = false', P.isOwner(boss) === false);

// ٥) الرجوع: القراءة تنجح تاني → الكاش يتجدد والملك يرجع
D.db.exec('ALTER TABLE owner_accounts_off RENAME TO owner_accounts');
ok('بعد رجوع القاعدة: المالك رجع فورًا', JSON.stringify(BX.ownerNames()) === '["boss"]', JSON.stringify(BX.ownerNames()));
ok('بعد رجوع القاعدة: perms.isOwner(boss) = true', P.isOwner(boss) === true);

// ٦) تغيير فعلي بيشيل الكاش: بعد إلغاء التعليم مفيش استثناء من قايمة قديمة
const before = BX.ownerNames();
D.db.prepare('DELETE FROM owner_accounts WHERE LOWER(username)=?').run('boss');
ok('بعد إلغاء التعليم: مفيش مالك', JSON.stringify(BX.ownerNames()) === '[]', JSON.stringify(before));
D.db.exec('ALTER TABLE owner_accounts RENAME TO owner_accounts_off2');
ok('إلغاء التعليم + فشل القراءة: مفيش رجوع لاستثناءات قديمة', JSON.stringify(BX.ownerNames()) === '[]', JSON.stringify(BX.ownerNames()));
D.db.exec('ALTER TABLE owner_accounts_off2 RENAME TO owner_accounts');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
