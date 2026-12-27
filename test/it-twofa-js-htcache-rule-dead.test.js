'use strict';
// TWOFA-JS-HTCACHE-RULE-DEAD — قاعدة <FilesMatch> لـtwofa.js في .htaccess مالهاش أثر
// (docroot مش فيه .htaccess أصلاً)، ف/twofa.js بياخد كاش ٧ أيام من الويب سيرفر.
// الإصلاح: الملف خرج من الجذر الاستاتيكي وبيتخدم من Node بـno-cache.
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('ittwofa');

(async () => {
  const _uid = H.user('qa-it-static', 'admin');
  const ck = H.sess(_uid);
  const _fx = H.db.prepare('SELECT count(*) c FROM users WHERE id=?').get(_uid).c;
  const _fs = H.db.prepare('SELECT count(*) c FROM sessions WHERE token=?').get(String(ck).replace(/^sid=/,'')).c;
  H.ok('TWOFA-JS-HTCACHE-RULE-DEAD · الفيكستشر: المستخدم والجلسة موجودين في قاعدة البيانات قبل القياس', _fx === 1 && _fs === 1, 'user=' + _fx + ' session=' + _fs);

  const r = await H.call('GET', '/twofa.js', { cookie: ck });
  const hh = r.headers || {};
  const cc = String(Object.keys(hh).filter((k) => k.toLowerCase() === 'cache-control').map((k) => hh[k]).join(',') || '');
  H.ok('TWOFA-JS-HTCACHE-RULE-DEAD · /twofa.js بيرد 200', r.status === 200, 'status=' + r.status);
  H.ok('TWOFA-JS-HTCACHE-RULE-DEAD · الرد بـno-cache (مش max-age طويل)', /no-cache/i.test(cc) && !/max-age=[1-9]/i.test(cc), 'cache-control=' + cc);
  const shadow = path.join(__dirname, '..', 'public', 'twofa.js');
  H.ok('TWOFA-JS-HTCACHE-RULE-DEAD · مفيش نسخة في public/ تسبق Node بكاش ٧ أيام', !fs.existsSync(shadow), shadow + ' موجودة');
  H.done();
})().catch((e) => { console.log('✗ CRASH ' + (e && e.stack || e)); process.exit(1); });
