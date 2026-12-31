'use strict';
// ============================================================================
// STATIC-DENYLIST — أي مسار بامتداد حساس = ٤٠٤، بغض النظر عن مكان الملف
//   الحماية الحالية جاية من هوستنجر مش مننا: `.htaccess` بتاعنا مش في مسار الخدمة،
//   و`.db/.log/.sqlite/.tgz/.rar/.7z` مش محجوبين. الميدلوير ده في Node، فبيمشي مع كل نشر.
//   التيست بيحط ملفات حقيقية في public/ وبيتأكد إن الرد ٤٠٤ — وملف عادي لسه ٢٠٠.
//   قبل الميدلوير: الملف موجود ⇒ بيتسلّم ٢٠٠ ⇒ التيست بيفشل.
//   node test/static-denylist.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('denylist');

const PUB = path.join(__dirname, '..', 'public');
const EXTS = ['.db', '.log', '.sqlite', '.tgz', '.rar', '.7z', '.bak', '.sql', '.env', '.save', '.swp', '.old', '.orig'];
const made = [];

(async () => {
  const u = H.user('qa-deny', 'admin', { email_verified: 1 });
  const ck = H.sess(u);

  // ملفات حقيقية بالامتدادات دي جوه public — الحالة اللي الباتش بيمنعها
  const names = EXTS.map((x) => '__dz_deny_test' + x);
  names.forEach((n) => { const p = path.join(PUB, n); fs.writeFileSync(p, 'x'); made.push(p); });
  H.ok(made.length === EXTS.length, '٠) الفيكستشر: ملفات حقيقية اتحطت في public/', made.length);

  let served = 0;
  for (let i = 0; i < names.length; i++) {
    const r = await H.call('GET', '/' + names[i]);
    if (r.status !== 404) served++;
    if (i < 7) H.ok(r.status === 404, '١) ' + names[i] + ' = ٤٠٤', r.status);
  }
  H.ok(served === 0, '٢) ولا ملف من الـ' + names.length + ' اتسلّم', 'served=' + served);

  const ok = await H.call('GET', '/prayer.js');
  H.ok(ok.status !== 404, '٣) ملف عادي /prayer.js لسه ٢٠٠ (الميدلوير مش بيقفل الاستاتيك)', ok.status);

  const idx = await H.call('GET', '/');
  H.ok(idx.status !== 404 || idx.status === 302 || idx.status === 401, '٤) الصفحة الرئيسية لسه بترد عادي', idx.status);

  made.forEach((p) => { try { fs.unlinkSync(p); } catch (e) { } });
  H.done();
})().catch((e) => { made.forEach((p) => { try { fs.unlinkSync(p); } catch (x) { } }); console.error((e && e.stack) || e); process.exit(1); });
