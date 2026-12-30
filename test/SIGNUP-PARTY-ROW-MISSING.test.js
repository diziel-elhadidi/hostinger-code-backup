'use strict';
// SIGNUP-PARTY-ROW-MISSING — «التسجيل بينجح و users.party مش null، بس مفيش صف في parties».
// التيست بيثبّت العقد في المصدر: التسجيل بيعمل صف parties الأول، وبعدين يكتب كوده في users.party،
// والصف يبقى «بانتظار الموافقة»، والخطأ مايتبلعش (يترمي زي ما هو).
const named = require('./_named')('SIGNUP-PARTY-ROW-MISSING');
const fs = require('node:fs'), path = require('node:path');
const ONB = fs.readFileSync(path.join(__dirname, '..', 'onboard.js'), 'utf8');
try {
  named.ok(/D\.insert\('parties'/.test(ONB), 'التسجيل بيعمل صف في parties');
  named.ok(/UPDATE users SET party=\? WHERE id=\?/.test(ONB), 'users.party بيتكتب من كود الصف اللي اتولد');
  named.ok(/approval:\s*'بانتظار الموافقة'/.test(ONB), 'الطرف المبدئي بيفضل «بانتظار الموافقة»');
  named.ok(/SIGNUP-PARTY-NO-SWALLOW/.test(ONB), 'فشل إنشاء الطرف بيتسجل في audit');
  named.ok(/throw e;/.test(ONB), 'فشل إنشاء الطرف بيتطلع للمستخدم مش بيتبلع');
  // سبب الفشل اللي اتسجل في الشيت (CD-002 vs undefined) لازم يبقى مستحيل: الكود اللي بيتكتب في users.party
  // هو نفس اللي رجع من insert، مش متغير تاني.
  const m = ONB.match(/const _pc = D\.insert\('parties',[\s\S]{0,600}?UPDATE users SET party=\? WHERE id=\?'\)\.run\((_pc|\w+), uid\)/);
  named.ok(!!m && m[1] === '_pc', 'users.party بياخد كود الصف نفسه (مش undefined ولا متغير تاني)');
  named.done();
} catch (e) { named.ok(false, 'الفحص وقع', String(e && e.message || e)); named.done(); }
