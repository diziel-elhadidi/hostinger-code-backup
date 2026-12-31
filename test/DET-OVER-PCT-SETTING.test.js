'use strict';
// ============================================================================
// test/DET-OVER-PCT-SETTING.test.js — ٣١ ديسمبر ٢٠٢٦ (أمر main)
//   «١٠٪ زيادة وقت التحميل المسموح» كان مكتوب في compute.js (DET_REVIEW_PCT) وبيظهر كنص على
//   صفحة الشروط. بقى إعداد (settings.det_over_pct، افتراضي ١٠) — والسلوك مايتغيّرش لحد ما يتغيّر.
//   الفحص سلوكي: بنغيّر الإعداد وبنشوف قرار المراجعة نفسه + نص صفحة الشروط.
//   node test/DET-OVER-PCT-SETTING.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('detover');
const ok = H.ok;
const D = require(path.join(ROOT, 'db'));
const M = require(path.join(ROOT, 'meta'));
const LA = require(path.join(ROOT, 'legaladdr'));

const TPL = () => fs.readFileSync(path.join(ROOT, 'templates', 'legal', 'terms-index.html'), 'utf8');
const detLine = (b) => { const m = String(b).match(/الزيادة التي تعدّي[^.،]{0,30}/); return m ? m[0] : ''; };

(async () => {
  // ١) الافتراضي ١٠ في مكان واحد، والقالب فيه علامة مش رقم
  ok(M.DEFAULT_SETTINGS.det_over_pct === 10, '١) الافتراضي ١٠٪ في meta', M.DEFAULT_SETTINGS.det_over_pct);
  ok(/__DET_OVER_PCT__/.test(TPL()) && !/تعدّي\s*[٠-٩\d]+\s*٪/.test(TPL()), '٢) قالب الشروط بياخد الرقم من الإعداد');

  // ٢) السلوك الافتراضي: ١٠٪ على صفحة الشروط
  const l0 = detLine(LA.fill(TPL(), '', ''));
  ok(l0.includes('١٠٪'), '٣) الصفحة بتقول ١٠٪ (الافتراضي)', l0);

  // ٣) تغيير الإعداد لـ٢٠ ⇒ الصفحة تتحرك
  const own = H.user('own6', 'admin');
  try { H.ins('owner_accounts', { username: 'own6' }); } catch (e) { }
  const ck = H.sess(own);
  const put = await H.call('PUT', '/api/settings', { cookie: ck, body: { det_over_pct: 20 } });
  ok(put.status === 200, '٤) الإعداد اتحفظ (٢٠٪)', put.status + ' ' + String(put.body).slice(0, 120));
  ok(+((D.getSettings() || {}).det_over_pct) === 20, '٥) القيمة الشغالة ٢٠', (D.getSettings() || {}).det_over_pct);
  const l1 = detLine(LA.fill(TPL(), '', ''));
  ok(l1.includes('٢٠٪') && !l1.includes('١٠٪'), '٦) الصفحة بقت ٢٠٪ (مش نص ثابت)', l1);
  const r = await H.call('GET', '/terms/', { cookie: ck });
  ok(r.status === 200 && detLine(String(r.body || '')).includes('٢٠٪'), '٧) /terms/ نفسه بيعرض ٢٠٪', r.status + ' :: ' + detLine(String(r.body || '')));

  // ٧ب) دالة القرار نفسها (اللي compute بيستخدمها) بتقرا الإعداد
  const C = require(path.join(ROOT, 'compute'));
  ok(typeof C.detReviewPct === 'function', '٧ب) detReviewPct متاحة', typeof C.detReviewPct);
  ok(Math.abs(C.detReviewPct() - 0.2) < 1e-9, '٧ج) العتبة الشغالة ٠٫٢ (٢٠٪) بعد التغيير', C.detReviewPct());

  // ٨) قيمة غلط مرفوضة
  const bad = await H.call('PUT', '/api/settings', { cookie: ck, body: { det_over_pct: 500 } });
  ok(bad.status === 400, '٨) قيمة أكبر من ١٠٠ مرفوضة', bad.status);

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
