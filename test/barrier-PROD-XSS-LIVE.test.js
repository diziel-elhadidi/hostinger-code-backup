'use strict';
// ============================================================================
// test/barrier-PROD-XSS-LIVE.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: `host.innerHTML = RadarClient.render(d)` في public/app.js — الرادار بيرسم HTML
//   من بيانات السيرفر (لوحة العربية · النوع · اسم · وقت التحديث). لو أي حقل مش مهرّب،
//   ده تنفيذ كود في متصفح العميل مش عيب شاشة.
//   الفحص: (١) قاعدة الـlint على app.js = صفر مخالفة،
//          (٢) بنحقن <img onerror> في **كل** حقل نصي ونشغّل render الحقيقية ونتأكد إن
//              مفيش تاج خام في الناتج، وإن التهريب موجود فعلًا (مش مجرد غياب).
//   node test/barrier-PROD-XSS-LIVE.test.js
// ============================================================================
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { harness } = require('./_barrier');
const T = harness('PROD-XSS-LIVE');
const ROOT = path.join(__dirname, '..');
const RC = require('../public/radar-client.js');

// (١) قاعدة الـlint
{
  let out = '', code = 0;
  try { out = execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'lint-innerhtml.js'), 'public/app.js'], { cwd: ROOT, encoding: 'utf8' }); }
  catch (e) { code = e.status; out = String((e.stdout || '') + (e.stderr || '')); }
  T.ok(code === 0, '١ · قاعدة innerHTML على public/app.js: صفر مخالفة', out.split('\n').filter(Boolean).slice(0, 4).join(' | '));
  T.ok(/0 مخالفة/.test(out), '١ · التقرير نفسه بيقول صفر', out.trim().slice(-80));
}

// (٢) حقن في كل حقل نصي
const X = '<img src=x onerror=alert(1)>';
const payload = {
  updated_label: X, updated_min: 3, radius_km: 50, radii: [10, 25, 50],
  trucks: [{
    truck: X, label: X, type: X, distance_km: 3, distance_kind: 'road', road_minutes: 5,
    last: { at: new Date().toISOString(), age_min: 2, lat: 30, lng: 31 }, x: 100, y: 100,
  }],
};
const html = String(RC.render(payload) || '');
T.ok(html.length > 500, '٢ · الرادار بيرسم صفحة فعلية (مش فاضية)', html.length);
T.ok(!html.includes('<img'), '٢ · مفيش تاج <img> خام في ناتج الرادار', html.slice(0, 120));
T.ok(!/onerror\s*=/.test(html.replace(/&lt;img[^&]*&gt;/g, '')), '٢ · مفيش onerror حي بره النص المهرّب');
T.ok(html.includes('&lt;img'), '٢ · الحقن اتهرّب فعلًا (&lt;img موجود) — يعني الحماية شغالة مش الحقل فاضي', '');
T.ok((html.match(/&lt;img/g) || []).length >= 3, '٢ · التهريب حصل في أكتر من حقل (لوحة/اسم/نوع/تحديث)', (html.match(/&lt;img/g) || []).length);

// (٣) نفس الحقن في شاشة اختيار النوع
{
  const t = String(RC.typeChooser({ types: [{ code: 'a<b>', label: X }] }) || '');
  T.ok(!t.includes('<img'), '٣ · شاشة اختيار النوع كمان بتهرّب', t.slice(0, 100));
}

// (٤) حقن في بيانات السواق/العربية عبر دوال الرسم التانية
{
  const dots = String(RC.dots ? RC.dots(payload) : '') ;
  T.ok(!dots.includes('<img'), '٤ · دوال الرسم التانية (dots) مابتسرّبش', dots.slice(0, 80));
}
T.done();
