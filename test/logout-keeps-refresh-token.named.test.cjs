'use strict';
// ============================================================================
// LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS — الخروج بيقفل الجلسة وبس، مش توكن التحديث
//   قرار main ٢٥ ديسمبر: توكن التحديث مستقل عن صف الجلسة (لكل جهاز، ٦٠ يوم) وبيستخدمه التطبيق،
//   فإلغاؤه من متصفح واحد بيقطع جهاز تاني شغال. الخروج يلغي الجلسات، والتوكن يفضل شغال.
//   الأب (ca45502d): الخروج بيلغي كل توكنات المستخدم ⇒ /api/auth/refresh بيرد 401.
//   الإصلاح 10115673: الخروج بيسيب التوكن ⇒ 200 بتوكن جديد.
// ============================================================================
const H = require('./_evharness').boot('logout-refresh');
const CODE = 'LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  const AT = require('../authtok');
  const u = H.user('logout3_ops', 'operations');
  const raw = 'tok3-' + Math.random().toString(36).slice(2);
  H.ins('sessions', { token: require('../db').th(raw), user_id: u, expires: Date.now() + 86400000 });
  const cookie = 'sid=' + raw;
  const refresh = AT.mintRefresh(u, 'dev-phone');

  const out = await H.call('POST', '/api/logout', { cookie, body: {} });
  ok(out.status === 200, 'الخروج بيرد 200', out.status);

  const after = await H.call('GET', '/api/offers', { cookie });
  ok(after.status === 401, 'الجلسة بقت مرفوضة بعد الخروج', after.status);

  const r = await H.call('POST', '/api/auth/refresh', { body: { refresh_token: refresh, device: 'dev-phone' } });
  ok(r.status === 200, 'توكن التحديث لسه شغال بعد الخروج (جهاز تاني مقطوعش)', r.status + ' ' + String(r.body).slice(0, 160));
  ok(!!(r.json && r.json.access_token), 'الرد فيه access_token جديد', r.json && Object.keys(r.json).join(','));

  H.done(null, { pass, fail });
})();
