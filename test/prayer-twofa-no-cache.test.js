'use strict';
// test/prayer-twofa-no-cache.test.js — PRAYER-JS-CACHE-NOT-FIXED + TWOFA-JS-HTCACHE-RULE-DEAD (2026-12-25)
//
// القياس على برود ٢٥ ديسمبر: /prayer.js و /twofa.js بيرجّعوا
//   cache-control: public, max-age=604800
// رغم إن Node بيحط no-cache (server.js) — لأن سيرفر الويب بيخدم أي ملف موجود تحت public/
// من الديسك **قبل** ما الطلب يوصل لـNode. يعني أي هيدر في Node على المسارات دي كود ميت.
//
// الحل: نفس حل الصفحات القانونية و /sw.js — الملف بيتنقل بره الجذر الاستاتيكي (templates/)
// وبيتخدم من Node بالمسار نفسه، فمفيش ملف على الديسك يسبق Node.
//
// التيست بيثبت التلاتة: الملف مش في public/ · الاستجابة من Node بـno-cache · المحتوى هو نفسه.
//
//   node test/prayer-twofa-no-cache.test.js

const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('prayertwofa');

(async () => {
  // ١) مفيش ملف على الديسك في الجذر الاستاتيكي (ده اللي كان بيسبق Node على برود)
  for (const f of ['prayer.js', 'twofa.js']) {
    H.ok(!fs.existsSync(path.join(ROOT, 'public', f)), 'PRAYER/TWOFA: public/' + f + ' اتشال من الجذر الاستاتيكي');
    H.ok(fs.existsSync(path.join(ROOT, 'templates', f)), 'PRAYER/TWOFA: templates/' + f + ' موجود (بيتخدم من Node)');
  }

  // ٢) الاستجابة: 200 + no-cache + نفس المحتوى
  for (const f of ['prayer.js', 'twofa.js']) {
    const r = await H.call('GET', '/' + f, {});
    const cc = String((r.headers && (r.headers['cache-control'] || r.headers['Cache-Control'])) || '');
    H.ok(r.status === 200, 'PRAYER/TWOFA: GET /' + f + ' بيرجّع 200', r.status);
    H.ok(/no-cache/.test(cc) && !/max-age=604800/.test(cc), 'PRAYER/TWOFA: GET /' + f + ' بـno-cache مش max-age=604800', cc);
    const src = fs.readFileSync(path.join(ROOT, 'templates', f), 'utf8');
    H.ok(String(r.body || '').length === src.length, 'PRAYER/TWOFA: GET /' + f + ' بيرجّع نفس محتوى templates/' + f, { got: String(r.body || '').length, want: src.length });
  }

  // ٣) مانيفست النشر: المسارات الجديدة، ومفيش أثر للمسارات القديمة
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'release-files.json'), 'utf8'));
  const hk = Object.keys((man && man.hashes) || {});
  H.ok(hk.indexOf('templates/prayer.js') >= 0 && hk.indexOf('templates/twofa.js') >= 0, 'PRAYER/TWOFA: المانيفست فيه المسارات الجديدة');
  H.ok(hk.indexOf('public/prayer.js') < 0 && hk.indexOf('public/twofa.js') < 0, 'PRAYER/TWOFA: المانيفست مفيهوش المسارات القديمة');

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.message)); process.exitCode = 1; process.exit(1); });
