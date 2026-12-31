'use strict';
// ⏱ مهلته: ٩٣ ثانية على صندوق التيست (boot الهارنس + طلبات حقيقية). أي مشغّل لازم يدّيه ≥ ١٨٠ ثانية،
// وإلا هيظهر «timeout» وهو سليم — اتقاس ٣١ ديسمبر ٢٠٢٦: rc=0 · ٥ فحوصات · ٩٣ ثانية.
// SEO-DIR-INDEX (٣٠/١٢/٢٠٢٦): صفحات الموقع الثابتة جوه مجلدات (public/<path>/index.html) كانت بترجع ٤٠٤
//   لأن السيرفر ماكانش بيقدّم index.html للمجلدات. الراوت بيقدّمها للمسارات اللي بتنتهي بـ/ بس، وجوه public بس.
const fs = require('node:fs');
const path = require('node:path');
const DIR = require('./_drill').mk('seodir-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('seodir');
const PUB = path.join(__dirname, '..', 'public');
const probeDir = path.join(PUB, '__seo_probe__');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };

(async () => {
  try {
    const _u = H.user('seo-probe', 'admin', {}); const ck = H.sess(_u.id || _u);
    fs.mkdirSync(probeDir, { recursive: true });
    fs.writeFileSync(path.join(probeDir, 'index.html'), '<!doctype html><html><body>SEO_PROBE_OK</body></html>', 'utf8');
    const r1 = await H.call('GET', '/__seo_probe__/', { cookie: ck });
    ok(r1.status === 200, '١) مجلد فيه index.html بيترد ٢٠٠', r1.status);
    ok(String(r1.body || '').includes('SEO_PROBE_OK'), '٢) نفس محتوى الملف بيترد');
    const r2 = await H.call('GET', '/__no_such_dir__/', { cookie: ck });
    ok(r2.status === 404, '٣) مجلد مش موجود لسه ٤٠٤', r2.status);
    const r3 = await H.call('GET', '/../etc/passwd', {});
    ok(r3.status !== 200, '٤) محاولة خروج بالمسارات مرفوضة', r3.status);
    const r4 = await H.call('GET', '/__seo_probe__', { cookie: ck });
    ok(r4.status !== 200 || !String(r4.body || '').includes('SEO_PROBE_OK'), '٥) من غير سلاش في الآخر مش بيقدّم الملف', r4.status);
  } catch (e) {
    bad++; console.log('✗ استثناء: ' + (e && e.message));
  } finally {
    try { fs.rmSync(probeDir, { recursive: true, force: true }); } catch (e) {}
  }
  console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
  if (bad) process.exitCode = 1;
})();
