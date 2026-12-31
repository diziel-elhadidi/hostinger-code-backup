'use strict';
// ============================================================================
// UI-062 — زرار «إظهار/إخفاء البيانات التجريبية» في شريط الأدمن: الكلاينت كان بيبعت الطلب
//   من غير هيدر X-Requested-With فالسيرفر بيرفضه 403 قبل ما يوصل للمسار.
//   الفحص: الراوت الحقيقي بيرد ٢٠٠ بالهيدر وبيرفض من غيره، والشريط في app.js بيمشي على api()
//   (اللي بتحط الهيدر) — مش fetch خام.
//   node test/UI-062.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('ui062');
const ADMIN = H.sess(H.user('ui062_admin', 'admin', {}));
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const S = (r) => r.status + ' ' + String(r.body || '').slice(0, 120).replace(/\n/g, ' ');

(async () => {
  const on = await H.call('POST', '/api/demo-pref', { cookie: ADMIN, body: { on: true } });
  ok(on.status === 200, 'POST /api/demo-pref بالهيدر = ٢٠٠', S(on));

  const noHdr = await H.call('POST', '/api/demo-pref', { cookie: ADMIN, headers: { 'x-requested-with': '' }, body: { on: false } });
  ok(noHdr.status === 403, 'من غير الهيدر = ٤٠٣ (حارس عام، مش عيب المسار)', S(noHdr));

  const off = await H.call('POST', '/api/demo-pref', { cookie: ADMIN, body: { on: false } });
  ok(off.status === 200, 'الإرجاع لـ«مخفي» شغال كمان', S(off));

  // الواجهة: زرار الشريط بيمشي على api() مش fetch خام
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const seg = APP.slice(APP.indexOf("id: 'demoToggle'"), APP.indexOf("id: 'demoToggle'") + 400);
  ok(/api\('demo-pref'/.test(seg), 'زرار الشريط بينادي api(demo-pref)', seg.slice(0, 80));
  ok(!/fetch\(/.test(seg), 'مفيش fetch خام في زرار الشريط');
  ok(/X-Requested-With/.test(APP.slice(APP.indexOf('function api('), APP.indexOf('function api(') + 1200)) || /'X-Requested-With': 'app'/.test(APP), 'api() بتحط الهيدر', '');

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
