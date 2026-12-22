'use strict';
// test/authtok-reuse.test.js — كشف إعادة استخدام توكن التحديث (٢٢ ديسمبر ٢٠٢٦، أمر main):
//  • نفس التوكن القديم جوه ٦٠ ثانية من التبديل = إعادة محاولة عادية → رد عادي ومنقفلش العيلة.
//  • بعد ٦٠ ثانية = سرقة → كل عيلة التوكنات تتقفل + تدقيق refresh_reuse_detected + تنبيه.
// التشغيل: node test/authtok-reuse.test.js
const H = require('./_evharness').boot('authreuse');
const AT = require('../authtok');

const mk = (name) => H.user(name, 'operations', { email_verified: 1 });

(async () => {
  // ١) إعادة محاولة جوه النافذة
  const u1 = mk('qa-reuse-fast');
  const t1 = AT.mintRefresh(u1, 'dev1');
  const r1 = AT.rotate(t1, 'dev1');
  H.ok('التبديل الأول بيرجّع توكن جديد', !!r1.refresh_token, JSON.stringify(r1).slice(0, 120));
  const again = AT.rotate(t1, 'dev1');
  H.ok('التوكن القديم جوه النافذة → رد عادي (revoked مش reuse)', again.err === 'revoked', JSON.stringify(again));
  H.ok('جوه النافذة: العيلة ما اتقفلتش', AT.activeCount(u1) >= 1, String(AT.activeCount(u1)));
  const okNew = AT.rotate(r1.refresh_token, 'dev1');
  H.ok('التوكن الجديد لسه شغال', !!okNew.refresh_token, JSON.stringify(okNew).slice(0, 120));

  // ٢) إعادة استخدام بعد النافذة = سرقة
  const u2 = mk('qa-reuse-theft');
  const t2 = AT.mintRefresh(u2, 'dev2');
  const r2 = AT.rotate(t2, 'dev2');
  H.db.prepare("UPDATE auth_tokens SET last_used=?, revoked_at=? WHERE hash=?").run(new Date(Date.now() - 120000).toISOString(), new Date(Date.now() - 120000).toISOString(), AT.H(t2));
  const stolen = AT.rotate(t2, 'dev2');
  H.ok('بعد النافذة → reuse', stolen.err === 'reuse', JSON.stringify(stolen));
  H.ok('بعد السرقة: كل العيلة اتقفلت (التوكن الحالي كمان)', AT.activeCount(u2) === 0, String(AT.activeCount(u2)));
  const after = AT.rotate(r2.refresh_token, 'dev2');
  H.ok('التوكن الحالي مرفوض بعد إغلاق العيلة', after.err === 'revoked' || after.err === 'invalid', JSON.stringify(after));
  const aud = H.db.prepare("SELECT detail FROM audit WHERE action='refresh_reuse_detected' AND code=?").get(String(u2));
  H.ok('التدقيق اتسجل', !!aud && /age_sec/.test(String(aud.detail)), String(aud && aud.detail).slice(0, 120));

  // ٣) توكن غير معروف / فاضي
  H.ok('توكن غير معروف → invalid', AT.rotate('nope-nope', 'x').err === 'invalid');
  H.ok('فاضي → missing', AT.rotate('', 'x').err === 'missing');

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
