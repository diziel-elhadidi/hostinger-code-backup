'use strict';
// PRAYER-JS-CACHE-NOT-FIXED — prayer.js وdz-avatar.js وstyle.css كانوا بيتخدموا بـ?v= متجمّد
// مع max-age أسبوع، فتعديل الملف مابيوصلش للمتصفح. الحل: بصمة بناء في اللينك نفسه (stampV).
const DIR = require('./_drill').mk('p03pray-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03pray');
const D = H.D;

(async () => {
  const r = await H.call('GET', '/index.html', {});
  H.ok(r.status === 200, 'PRAYER-JS-CACHE-NOT-FIXED: الصفحة العامة بترجع ٢٠٠', r.status);
  const body = String(r.body || '');
  const m = body.match(/prayer\.js\?v=([A-Za-z0-9._-]+)/);
  H.ok(!!m, 'PRAYER-JS-CACHE-NOT-FIXED: prayer.js متحمّل بلينك فيه نسخة', m && m[0]);
  H.ok(!!m && /^[0-9a-f]{6,}$/i.test(m[1]), 'PRAYER-JS-CACHE-NOT-FIXED: النسخة بصمة بناء (hash) مش رقم ثابت زي v=4', m && m[1]);
  H.ok(!/\?pv=4|\?v=4(?!\d)/.test(body), 'PRAYER-JS-CACHE-NOT-FIXED: مفيش لينك متجمّد على v=4 في الصفحة');
  const m2 = body.match(/\/app\.js\?v=([A-Za-z0-9._-]+)/) || body.match(/app\.[0-9a-f]{6,}\.js\?v=([A-Za-z0-9._-]+)/);
  H.ok(!m2 || /^[0-9a-f]{6,}$/i.test(m2[1]), 'PRAYER-JS-CACHE-NOT-FIXED: app.js كمان متبصم بنفس الطريقة', m2 && m2[0]);
  H.done();
})();
