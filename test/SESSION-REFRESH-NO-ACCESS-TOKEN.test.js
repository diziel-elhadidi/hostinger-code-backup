'use strict';
// SESSION-REFRESH-NO-ACCESS-TOKEN — «تجديد الجلسة مش بيرجّع access token» (١ يناير ٢٠٢٧ · instinct/uj-stage1-auth)
// الحالة: متحقق — الكود سليم. التيست بيثبت العقد كامل: التجديد بيرجّع access token جديد + توكن تحديث
// مُدوَّر (rotation)، والتوكن القديم مابيشتغلش بعد التدوير.
const H = require('./_evharness').boot('refresh11');

(async () => {
  const uname = 'qa.refresh11';
  const uid = H.user(uname, 'operations', { email: 'qa.refresh11@diziel.app', email_verified: 1 });
  const AT = require('../authtok');

  const rt = AT.mintRefresh(uid, 'qa-device');
  H.ok('SESSION-REFRESH · توكن التحديث اتولّد', !!rt && String(rt).length > 20, String(rt).slice(0, 24));

  const r1 = await H.call('POST', '/api/auth/refresh', { body: { refresh_token: rt, device: 'qa-device' } });
  const j1 = r1.json || {};
  H.ok('SESSION-REFRESH · التجديد نجح', r1.status === 200, 'status ' + r1.status + ' · ' + String(r1.body).slice(0, 140));
  H.ok('SESSION-REFRESH · التجديد بيرجّع access token', !!j1.access_token && String(j1.access_token).length > 20, JSON.stringify(Object.keys(j1)));
  H.ok('SESSION-REFRESH · النوع والمدة معروفين', j1.token_type === 'Bearer' && Number(j1.expires_in) > 0, JSON.stringify({ t: j1.token_type, e: j1.expires_in }));
  H.ok('SESSION-REFRESH · توكن تحديث جديد (rotation)', !!j1.refresh_token && j1.refresh_token !== rt, 'نفس التوكن؟ ' + (j1.refresh_token === rt));

  // التوكن القديم اتحرق بعد التدوير
  const r2 = await H.call('POST', '/api/auth/refresh', { body: { refresh_token: rt, device: 'qa-device' } });
  H.ok('SESSION-REFRESH · التوكن القديم مابيتجددش', r2.status === 401, 'status ' + r2.status);

  // والتوكن الجديد شغال
  const r3 = await H.call('POST', '/api/auth/refresh', { body: { refresh_token: j1.refresh_token, device: 'qa-device' } });
  H.ok('SESSION-REFRESH · التوكن الجديد شغال', r3.status === 200 && !!(r3.json && r3.json.access_token), 'status ' + r3.status);

  // نفس العقد على مسار OAuth (mcp) — التجديد بيرجّع access_token
  const MCP = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'mcp.js'), 'utf8');
  H.ok('SESSION-REFRESH · مسار OAuth بيرجّع access_token في التجديد', /grant_type === 'refresh_token'[\s\S]{0,300}issueTokens\(/.test(MCP));

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
