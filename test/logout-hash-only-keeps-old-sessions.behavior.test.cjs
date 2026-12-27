'use strict';
// ============================================================================
// LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS — الخروج بيقفل الجلسة ومابيلغيش توكنات التحديث
//   العيب: الخروج من متصفح واحد كان بيلغي كل توكنات التحديث (auth_tokens) بتاعة
//   الحساب فيقطع تكامل شغال. القرار (٢٥ ديسمبر): الجلسات بس — الإلغاء الكامل
//   مكانه endSessions (حذف الحساب/تغيير الباسورد/التعطيل).
//   الإصلاح: 10115673 · الأب: 10115673^
// ============================================================================
const H = require('./_evharness').boot('logoutrt');
let pass = 0, fail = 0;
const CODE = 'LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
(async () => {
  try {
    const uid = H.user('qa-rt', 'admin');
    const ck = H.sess(uid);
    const AT = require('../authtok');
    const rt = AT.mintRefresh(uid, 'dev-integration');
    ok('توكن تحديث واحد شغال قبل الخروج', !!rt && AT.activeCount(uid) === 1, { rt: !!rt, active: AT.activeCount(uid) });
    const lo = await H.call('POST', '/api/logout', { cookie: ck, body: {} });
    ok('الخروج رجع ٢٠٠', lo && lo.status === 200, { status: lo && lo.status });
    ok('توكن التحديث لسه شغال بعد الخروج (العداد ١ مش ٠)', AT.activeCount(uid) === 1, AT.activeCount(uid));
    const rot = AT.rotate(rt, 'dev-integration');
    ok('والتوكن بيلفّ عادي بعد الخروج', !!(rot && rot.ok !== false), rot);
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
