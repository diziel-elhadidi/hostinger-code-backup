'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// test/pv-ip-limit.test.js — حد محاولات تأكيد رقم الموبايل لكل IP (٢٢ ديسمبر ٢٠٢٦، أمر main):
// ٥ محاولات / ١٥ دقيقة، والسادسة ٤٢٩ + سطر تدقيق phone_verify_blocked_ip.
// التشغيل: node test/pv-ip-limit.test.js
const H = require('./_evharness').boot('pvlimit');
(async () => {
  H.ins('drivers', { code: 'DR-PV', name: 'سواق تأكيد', phone: '01000000333', status: 'نشط', approval: 'معتمد' });
  const uid = H.user('qa-pv', 'driver', { party: 'DR-PV', email_verified: 1, phone_verified: 0 });
  const ck = H.sess(uid);
  const ip = '203.0.113.7';
  const codes = [];
  for (let i = 0; i < 5; i++) { const r = await H.call('POST', '/api/phone-verify/confirm', { cookie: ck, ip, body: { code: '000000' } }); codes.push(r.status); }
  H.ok('أول ٥ محاولات مش 429', codes.every((s) => s !== 429), JSON.stringify(codes));
  const sixth = await H.call('POST', '/api/phone-verify/confirm', { cookie: ck, ip, body: { code: '000000' } });
  H.ok('المحاولة السادسة من نفس الـIP = 429', sixth.status === 429, sixth.status + ' ' + String(sixth.body).slice(0, 120));
  const aud = H.db.prepare("SELECT detail FROM audit WHERE action='phone_verify_blocked_ip' LIMIT 1").get();
  H.ok('الرفض اتسجل في التدقيق', !!aud && /window_min/.test(String(aud.detail)), String(aud && aud.detail).slice(0, 140));
  const other = await H.call('POST', '/api/phone-verify/confirm', { cookie: ck, ip: '203.0.113.8', body: { code: '000000' } });
  H.ok('IP تانية لسه مسموحة', other.status !== 429, other.status);
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
