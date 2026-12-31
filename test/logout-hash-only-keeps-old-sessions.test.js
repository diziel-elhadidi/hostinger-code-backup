'use strict';
// ============================================================================
// test/logout-hash-only-keeps-old-sessions.test.js — LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS
//   العيب الأصلي: مسح الجلسة كان بالتوكن الخام والجلسات متخزنة هاش، فالخروج كان
//   بيسيب الصف شغال (اتصلح ٢٠٢٦-١٢-٢٢ بالمسح بالهاش والخام).
//   اللي فضل: الخروج كان بيقفل توكنات المتصفح اللي بيسجّل خروج بس — جلسة تانية على
//   نفس الحساب (جهاز/متصفح تاني) كانت تفضل شغالة. القرار الآمن (main ٢٥ ديسمبر):
//   الخروج يقفل كل جلسات الحساب.
//   node test/logout-hash-only-keeps-old-sessions.test.js
// ============================================================================
const H = require('./_evharness').boot('logoutall');
const D = H.D;

(async () => {
  const uid = H.user('out-user', 'operations');
  const ck1 = H.sess(uid);   // المتصفح الأول
  const ck2 = H.sess(uid);   // المتصفح التاني (نفس الحساب)

  const before = D.db.prepare('SELECT count(*) AS n FROM sessions WHERE user_id=?').get(uid).n;
  H.ok('٠) الحساب عنده جلستين قبل الخروج', before >= 2, 'جلسات: ' + before);

  const me1 = await H.call('GET', '/api/notifications', { cookie: ck1 });
  const me2 = await H.call('GET', '/api/notifications', { cookie: ck2 });
  H.ok('٠) الجلستين شغالين قبل الخروج', me1.status === 200 && me2.status === 200, me1.status + '/' + me2.status);

  const out = await H.call('POST', '/api/logout', { cookie: ck1 });
  H.ok('١) الخروج رد ٢٠٠', out.status === 200, out.status + ' ' + JSON.stringify(out.json || {}).slice(0, 120));

  const after1 = await H.call('GET', '/api/notifications', { cookie: ck1 });
  const after2 = await H.call('GET', '/api/notifications', { cookie: ck2 });
  H.ok('٢) الجلسة اللي سجّلت خروج مش شغالة', after1.status === 401 || after1.status === 403, String(after1.status));
  H.ok('٢) الجلسة التانية على نفس الحساب بقت مش شغالة', after2.status === 401 || after2.status === 403, String(after2.status) + ' ' + JSON.stringify(after2.json || {}).slice(0, 120));

  const left = D.db.prepare('SELECT count(*) AS n FROM sessions WHERE user_id=?').get(uid).n;
  H.ok('٣) مفيش صف جلسة فاضل للحساب', left === 0, 'فاضل: ' + left);

  // ٤) توكن التحديث (auth_tokens) مستقل عن الجلسة — الخروج ما بيبطّلهوش
  const AT = require('../authtok');
  const rt = AT.mintRefresh(uid, 'dev-integration');
  const beforeRot = AT.rotate(rt, 'dev-integration');
  H.ok('٤) توكن التحديث شغال قبل الخروج', !!beforeRot.refresh_token, JSON.stringify(beforeRot).slice(0, 140));
  const ckX = H.sess(uid);
  const revBefore = D.db.prepare('SELECT count(*) AS n FROM auth_tokens WHERE user_id=? AND revoked_at IS NOT NULL').get(uid).n;
  await H.call('POST', '/api/logout', { cookie: ckX });
  const revAfterLogout = D.db.prepare('SELECT count(*) AS n FROM auth_tokens WHERE user_id=? AND revoked_at IS NOT NULL').get(uid).n;
  H.ok('٤) الخروج نفسه ما زوّدش أي إلغاء على توكنات التحديث', revAfterLogout === revBefore, 'قبل: ' + revBefore + ' · بعد الخروج: ' + revAfterLogout);
  const afterRot = AT.rotate(beforeRot.refresh_token, 'dev-integration');
  H.ok('٤) بعد الخروج: توكن التحديث لسه بيطلّع access token', !!afterRot.access_token, JSON.stringify(afterRot).slice(0, 160));

  // ٤ب) الحماية الحقيقية: endSessions (تغيير باسورد / تعطيل / حذف حساب) لازم تلغي التوكنات
  const rt2 = AT.mintRefresh(uid, 'dev-stolen');
  AT.endSessions(uid);
  const rotAfterEnd = AT.rotate(rt2, 'dev-stolen');
  H.ok('٤ب) endSessions بيلغي توكن التحديث (لو الجهاز اتسرق)', !!rotAfterEnd.err, JSON.stringify(rotAfterEnd).slice(0, 140));
  H.ok('٤ب) والسبب إلغاء مش توكن غلط', rotAfterEnd.err === 'revoked', 'err=' + rotAfterEnd.err);

  // ٥) جلسة حساب تاني مش بتتأثر بخروج ده
  const uid2 = H.user('out-other', 'operations');
  const ck3 = H.sess(uid2);
  await H.call('POST', '/api/logout', { cookie: ck1 });
  const other = await H.call('GET', '/api/notifications', { cookie: ck3 });
  H.ok('٤) خروج حساب ما بيقفلش حساب تاني', other.status === 200, String(other.status));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
