'use strict';
// PRAYER-JS-CACHE-NOT-FIXED — /prayer.js كان بيتخدم ستاتيك من public/ بهيدر max-age=604800
// (سيرفر الويب بيسبق Node)، فتعديل الهيدر في Node مابيوصلش للمتصفح.
// الإصلاح: الملف خرج من الجذر الاستاتيكي وبيتخدم من Node بـno-cache.
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('itprayer');

(async () => {
  const ck = H.sess(H.user('qa-it-static', 'admin'));
  const r = await H.call('GET', '/prayer.js', { cookie: ck });
  const hh = r.headers || {};
  const cc = String(Object.keys(hh).filter((k) => k.toLowerCase() === 'cache-control').map((k) => hh[k]).join(',') || '');
  H.ok('PRAYER-JS-CACHE-NOT-FIXED · /prayer.js بيرد 200', r.status === 200, 'status=' + r.status);
  H.ok('PRAYER-JS-CACHE-NOT-FIXED · الرد بـno-cache (مش max-age طويل)', /no-cache/i.test(cc) && !/max-age=[1-9]/i.test(cc), 'cache-control=' + cc);
  const shadow = path.join(__dirname, '..', 'public', 'prayer.js');
  H.ok('PRAYER-JS-CACHE-NOT-FIXED · مفيش نسخة في public/ تسبق Node بكاش ٧ أيام', !fs.existsSync(shadow), shadow + ' موجودة');
  H.done();
})().catch((e) => { console.log('✗ CRASH ' + (e && e.stack || e)); process.exit(1); });
