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
  // قرار محمد ٣١ ديسمبر ٢٠٢٦: الإيميل بقى إجباري في التسجيل — كل تسجيل هنا لازم يبعت إيميل.
  const six = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل ستة', phone: '01001119701', password: 'Abc123', client_class: 'فرد', national_id: '29001011234502', email: 'pwpol.six@example.com', accept_terms: true } });
  N.ok(six.status === 200, '٤) ٦ حروف بتتقبل في /api/signup (نفس اللي الشاشة بتقوله)', six.status + ' ' + String(six.body).slice(0, 100));
  const five = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل خمسة', phone: '01001119702', password: 'Abc12', client_class: 'فرد', national_id: '29001011234503', email: 'pwpol.five@example.com', accept_terms: true } });
  N.ok(five.status === 400, '٥) ٥ حروف بتترفض', five.status);
  N.ok(/6/.test(String(five.body)), '٦) رسالة الرفض بتقول الحد الصح (٦)', String(five.body).slice(0, 100));
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  N.ok(/pw_min: _pc\.partner/.test(srv) && /مصدر واحد: pwpolicy\.cfg\(\)/.test(srv), '٧) [بنيوي] /api/public بيقرا من pwpolicy.cfg() ومكتوب إنه مصدر واحد');
  const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  N.ok(/function pwMinFor\(/.test(app) && /pw_min_staff/.test(app), '٨) [بنيوي] الشاشة بتقرا الحد من السيرفر مش رقم مكتوب');
  N.ok(!/٨ حروف على الأقل/.test(app), '٩) [بنيوي] مفيش رقم ثابت قديم (٨) في لابل التسجيل');
  N.done();
})();
