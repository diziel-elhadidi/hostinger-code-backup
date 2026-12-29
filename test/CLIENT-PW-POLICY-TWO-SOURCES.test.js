'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-PW-POLICY-TWO-SOURCES:
// سياسة كلمة السر كانت من مصدرين: /api/public من مكان و/api/signup من مكان تاني — فالشاشة تقول رقم والسيرفر يطبّق رقم.
// الصواب: مصدر واحد (pwpolicy) للاتنين، والقيم من الإعدادات.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('CLIENT-PW-POLICY-TWO-SOURCES');
const H = require('./_evharness').boot('pwpol');
(async () => {
  const D = H.D, PWP = require(path.join(ROOT, 'pwpolicy'));
  D.setSetting('password_policy', JSON.stringify({ partner: 6, staff: 12 }));
  const pub = await H.call('GET', '/api/public');
  N.ok(pub.status === 200, '١) /api/public بيفتح', pub.status);
  N.ok(pub.json && pub.json.pw_min === PWP.minFor('client'), '٢) pw_min = pwpolicy.minFor(client) — نفس مصدر السيرفر', (pub.json && pub.json.pw_min) + ' vs ' + PWP.minFor('client'));
  N.ok(pub.json && pub.json.pw_min === 6 && pub.json.pw_min_staff === 12, '٣) القيم من الإعداد ٦/١٢', (pub.json && pub.json.pw_min) + '/' + (pub.json && pub.json.pw_min_staff));
  const six = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل ستة', phone: '01001119701', password: 'Abc123', client_class: 'فرد', accept_terms: true } });
  N.ok(six.status === 200, '٤) ٦ حروف بتتقبل في /api/signup (نفس اللي الشاشة بتقوله)', six.status + ' ' + String(six.body).slice(0, 100));
  const five = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل خمسة', phone: '01001119702', password: 'Abc12', client_class: 'فرد', accept_terms: true } });
  N.ok(five.status === 400, '٥) ٥ حروف بتترفض', five.status);
  N.ok(/6/.test(String(five.body)), '٦) رسالة الرفض بتقول الحد الصح (٦)', String(five.body).slice(0, 100));
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  N.ok(/pw_min: _pc\.partner/.test(srv) && /مصدر واحد: pwpolicy\.cfg\(\)/.test(srv), '٧) [بنيوي] /api/public بيقرا من pwpolicy.cfg() ومكتوب إنه مصدر واحد');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  N.ok(/function pwMinFor\(/.test(app) && /pw_min_staff/.test(app), '٨) [بنيوي] الشاشة بتقرا الحد من السيرفر مش رقم مكتوب');
  N.ok(!/٨ حروف على الأقل/.test(app), '٩) [بنيوي] مفيش رقم ثابت قديم (٨) في لابل التسجيل');
  // ٢٩ ديسمبر (إصلاح العيب): مصدر واحد فعلاً — نفس الرقم اللي بيتبعت للشاشة هو اللي بيتفرض،
  // للعميل وللستاف، وبيتغيّر مع الإعدادات (مش أرقام مكتوبة في password.js).
  D.setSetting('password_policy', JSON.stringify({ partner: 7, staff: 14 }));
  const pub2 = await H.call('GET', '/api/public');
  N.ok(pub2.json && pub2.json.pw_min === 7 && pub2.json.pw_min_staff === 14, '١٠) الإعداد الجديد ٧/١٤ وصل للـAPI', (pub2.json && pub2.json.pw_min) + '/' + (pub2.json && pub2.json.pw_min_staff));
  const PW = require(path.join(ROOT, 'password'));
  N.ok(!!PW.weakReason('Kx9Tq2', { staff: false }), '١١) التحقق بيرفض ٦ للعميل لما الإعداد بقى ٧ (نفس الرقم)', PW.weakReason('Kx9Tq2', { staff: false }));
  N.ok(!!PW.weakReason('Kx9Tq2Wm4Bz1', { staff: true }), '١٢) التحقق بيرفض ١٢ للستاف لما الإعداد بقى ١٤', PW.weakReason('Kx9Tq2Wm4Bz1', { staff: true }));
  N.ok(!PW.weakReason('Kx9Tq2Wm4Bz1Qa', { staff: true }), '١٣) ١٤ حرف للستاف بتتقبل', PW.weakReason('Kx9Tq2Wm4Bz1Qa', { staff: true }));
  const pwsrc = fs.readFileSync(path.join(ROOT, 'password.js'), 'utf8');
  N.ok(!/const STAFF_MIN = \d+/.test(pwsrc) && !/const USER_MIN = \d+/.test(pwsrc), '١٤) [بنيوي] مفيش أرقام سياسة مكتوبة في password.js — بياخدها من pwpolicy');
  N.ok(/PWP\.minFor\(ctx\.staff/.test(pwsrc), '١٥) [بنيوي] weakReason بيقرا الحد من pwpolicy.minFor');
  const PWP2 = require(path.join(ROOT, 'pwpolicy'));
  N.ok(PWP2.minFor('agent') === 14 && PWP2.minFor('owner') === 14, '١٦) الوكيل والمالك على جانب الستاف (١٤)', PWP2.minFor('agent') + '/' + PWP2.minFor('owner'));
  N.ok(PWP2.minFor('driver') === 7 && PWP2.minFor('client') === 7, '١٧) السواق والعميل على جانب الشريك (٧)', PWP2.minFor('driver') + '/' + PWP2.minFor('client'));
  const srv2 = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  N.ok(/pw_min: require\('\.\/pwpolicy'\)\.minFor\(u\.role\)/.test(srv2), '١٨) [بنيوي] pw_min بتاع الستاف من pwpolicy.minFor (مش من password.js)');
  D.setSetting('password_policy', JSON.stringify({ partner: 6, staff: 12 }));   // نرجّع قرار محمد
  N.done();
})();
