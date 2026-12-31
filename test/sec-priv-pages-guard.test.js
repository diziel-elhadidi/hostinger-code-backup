'use strict';
// ============================================================================
// test/sec-priv-pages-guard.test.js — SEC-PRIV-PAGES-403 (١ يناير ٢٠٢٧)
//
// العيب (بند 71 في الشيت + فحص ١ يناير على برود): ٩ صفحات داخلية كانت بترد ٢٠٠
// لزائر مجهول. السبب مش حراسة الدور — الحراسة موجودة وسليمة في server.js
// (PRIV_PAGES: جلسة + استثناء الأدوار الخارجية، وبتتخدم من private/). السبب إن
// سيرفر الويب بيخدم أي ملف موجود تحت public/ ستاتيك قبل ما الطلب يوصل لـNode،
// فالفرع كله مبيتقيّمش. الإصلاح: مفيش نسخة من أي مسار داخلي تحت public/.
//
// الفحص ده بيحرس القاعدة دي بنيويًا (ملف في public/ = ٢٠٠ مجهول مضمون) وسلوكيًا
// (مجهول ٤٠٣ · الدور الصح ٢٠٠ · الدور الخارجي ٤٠٣).
// التشغيل: node test/sec-priv-pages-guard.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('privpages');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const mm = SRC.match(/const PRIV_PAGES = \{([^}]*)\}/);
// النطاق في قيمة القايمة: ١ = ستاف · ٢ = أي جلسة · ٣ = ستاف أو بوابة المزود
const SCOPE = {};
const PATHS = mm ? [...mm[1].matchAll(/'(\/[^']+)':\s*(\d+)/g)].map((x) => { SCOPE[x[1]] = Number(x[2]); return x[1]; }) : [];
// chat.html هو الوحيد المسموح لأي جلسة (السواق والعميل بيفتحوه) — الباقي ستاف بس
const ANY_SESSION = new Set(PATHS.filter((p) => SCOPE[p] === 2));
const VENDOR_OK = new Set(PATHS.filter((p) => SCOPE[p] === 3));
// ٤ مداخل في PRIV_PAGES مالهاش ملف لا في public ولا في private من قبل الفيكس ده (اتأكدنا على 3308fd1c).
// يعني صفحة ميتة بترد ٤٠٤ للموظف كمان — مش تسريب، ومش شغل الباتش ده. بنثبتها هنا عشان أي مدخل جديد
// من غير ملف يبان كفشل بدل ما يعدي.
const KNOWN_DEAD = ['/changelog.html', '/docs.html', '/today-mock.html', '/today-mock-en.html'];

(async () => {
  H.ok('SEC-PRIV-PAGES: قايمة PRIV_PAGES مقروءة من server.js', PATHS.length >= 20, PATHS.length);

  // ---------- ١) القاعدة البنيوية ----------
  const inPublic = PATHS.filter((p) => fs.existsSync(path.join(ROOT, 'public', p.slice(1))));
  H.ok('SEC-PRIV-PAGES: مفيش أي مسار داخلي ليه نسخة تحت public/ (وجود نسخة = ٢٠٠ مجهول)', inPublic.length === 0, inPublic.join(' , '));
  const noPriv = PATHS.filter((p) => !fs.existsSync(path.join(ROOT, 'private', p.slice(1))));
  H.ok('SEC-PRIV-PAGES: كل مسار داخلي ليه ملف في private/ (الحذف من public مش بيضيّع صفحة) — ما عدا الميت المعروف',
    noPriv.length === KNOWN_DEAD.length && noPriv.every((p) => KNOWN_DEAD.includes(p)), noPriv.join(' , '));

  // ---------- ٢) مجهول = ٤٠٣ ----------
  const anon = [];
  for (const p of PATHS) {
    const r = await H.call('GET', p, {});
    if (r.status !== 403) anon.push(p + '=' + r.status);
  }
  H.ok('SEC-PRIV-PAGES: كل مسار داخلي بيرد ٤٠٣ لزائر مجهول', anon.length === 0, anon.join(' , '));

  // ---------- ٣) الدور الصح = ٢٠٠ ----------
  const staff = H.sess(H.user('qa.secstaff', 'admin'));
  const bad = [];
  for (const p of PATHS) {
    const r = await H.call('GET', p, { cookie: staff });
    if (KNOWN_DEAD.includes(p)) { if (r.status !== 404) bad.push(p + '=متوقع-404-لصفحة-ميتة-ورد-' + r.status); continue; }
    if (r.status !== 200) { bad.push(p + '=' + r.status); continue; }
    const h = r.headers || {};
    const xf = h['X-Frame-Options'] || h['x-frame-options'] || '';
    if (String(xf).toUpperCase() !== 'DENY') bad.push(p + ':200-بلا-XFO');
    if (!/no-store/i.test(String(h['Cache-Control'] || h['cache-control'] || ''))) bad.push(p + ':200-بلا-no-store');
  }
  H.ok('SEC-PRIV-PAGES: نفس المسارات ٢٠٠ للدور الصح ومعاها X-Frame-Options DENY و no-store', bad.length === 0, bad.join(' , '));

  // ---------- ٤) كل دور بياخد اللي ليه بس ----------
  const ext = [];
  for (const role of ['driver', 'portal']) {
    const ck = H.sess(H.user('qa.sec' + role, role));
    for (const p of PATHS) {
      const r = await H.call('GET', p, { cookie: ck });
      const want = ANY_SESSION.has(p) || (role === 'portal' && VENDOR_OK.has(p)) ? 200 : 403;
      if (r.status !== want) ext.push(role + ' ' + p + '=' + r.status + ' (المتوقع ' + want + ')');
    }
  }
  H.ok('SEC-PRIV-PAGES: سواق/عميل = ٤٠٣ على صفحات الستاف، و٢٠٠ على نطاق «أي جلسة»، والمزود (portal) ٢٠٠ على صفحات /vendor/ بس',
    ext.length === 0, ext.join(' , '));

  // ---------- ٥) المسار النضيف البديل ----------
  const aliasAnon = await H.call('GET', '/staff/reports', {});
  H.ok('SEC-PRIV-PAGES: /staff/reports (من غير .html) بيرد ٤٠٣ لمجهول', aliasAnon.status === 403, aliasAnon.status);
  const aliasStaff = await H.call('GET', '/staff/reports', { cookie: staff });
  H.ok('SEC-PRIV-PAGES: /staff/reports بيرد ٢٠٠ للموظف', aliasStaff.status === 200, aliasStaff.status);
  // اختصارات المجلدات الجديدة: /team/ و/guide/ لازم يعدّوا على نفس الحراسة مش يبقوا ٤٠٤
  for (const a of ['/team/', '/guide/', '/weigh/']) {
    const ra = await H.call('GET', a, {});
    const rs = await H.call('GET', a, { cookie: staff });
    H.ok('SEC-PRIV-PAGES: ' + a + ' محمي (مجهول ٤٠٣) وبيتفتح للموظف (٢٠٠)', ra.status === 403 && rs.status === 200, 'anon=' + ra.status + ' staff=' + rs.status);
  }


  // ---------- ٦) شجرتي المعاينة اتشالوا من النشر (قرار محمد ١ يناير ٢٠٢٧) ----------
  for (const d of ['public/site-preview', 'public/site-preview-v1']) {
    H.ok('SEC-PREVIEW-TREES: ' + d + ' مش موجودة في المسار المنشور', !fs.existsSync(path.join(ROOT, d)), 'الشجرة رجعت للنشر');
  }
  const GONE = ['/site-preview/hq/index.html', '/site-preview/guide/index.html', '/site-preview/game/index.html',
    '/site-preview/prerender/ar/cargo/beet.html', '/site-preview-v1/hq/index.html', '/site-preview-v1/prerender/en/prices.html',
    '/site-preview/index.html', '/site-preview-v1/index.html'];
  const notGone = [];
  for (const g of GONE) {
    const r = await H.call('GET', g, {});
    if (r.status !== 404) notGone.push(g + '=' + r.status);
  }
  H.ok('SEC-PREVIEW-TREES: مسارات المعاينة بترد ٤٠٤ (مفيش صفحة بتتخدم من الشجرة)', notGone.length === 0, notGone.join(' , '));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
