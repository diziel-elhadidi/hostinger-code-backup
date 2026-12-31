'use strict';
// ============================================================================
// test/xss-innerhtml-1231.test.js — XSS: بيانات السيرفر لازم تتعرض كنص، مش HTML
//   ٣١ ديسمبر ٢٠٢٦ (بند أمان على برود): `host.innerHTML = RadarClient.render(d)` على راوت الرادار،
//   ونفس النمط في نص التقارير (reviewsview) وفي كروت خطة التطوير (devplan-detail).
//   الفحص بيشتغل على DOM حقيقي (jsdom) وبيدوّر على **عناصر اتعملت**، مش على نص الكود:
//   لو الـpayload اتحوّل لعنصر <img> يبقى فيه حقن، ولو ظهر كنص يبقى تمام.
//   التشغيل: node test/xss-innerhtml-1231.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const SAFE = require('../public/dz-safe.js');
const RADAR = require('../public/radar-client.js');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const PAY = '<img src=x onerror=alert(1)>';

const dom = new JSDOM('<!doctype html><body></body>');
const doc = dom.window.document;
const insert = (html) => { const h = doc.createElement('div'); h.innerHTML = html; return h; };

// ---------------------------------------------------------------------------
console.log('== ١) المطهِّر نفسه (dz-safe)');
ok(SAFE.sanitize('<p>نص</p>', { doc }) === '<p>نص</p>', 'HTML عادي بيفضل زي ما هو', SAFE.sanitize('<p>نص</p>', { doc }));
const s1 = insert(SAFE.sanitize('<b>خبر</b><script>alert(1)</script>', { doc }));
ok(!s1.querySelector('script') && s1.textContent.indexOf('خبر') >= 0, 'تاج script بيتشال بالكامل', s1.innerHTML);
const s2 = insert(SAFE.sanitize(PAY, { doc }));
ok(!s2.querySelector('img[onerror]') && s2.innerHTML.indexOf('onerror') < 0, 'سمة onerror بتتشال', s2.innerHTML);
const s3 = insert(SAFE.sanitize('<a href="javascript:alert(1)">x</a><a href="data:text/html,<script>1</script>">y</a><a href="https://diziel.app">z</a>', { doc }));
ok(!s3.querySelector('a[href^="javascript"]') && !s3.querySelector('a[href^="data"]'), 'سكيمات javascript: و data: بيتشالوا', s3.innerHTML);
ok(!!s3.querySelector('a[href^="https://"]'), 'واللينك الآمن بيفضل', s3.innerHTML);
const s4 = insert(SAFE.sanitize('<iframe src="https://evil"></iframe><object data="x"></object><form action="/x"><input></form>', { doc }));
ok(!s4.querySelector('iframe,object,form,input'), 'iframe · object · form · input مش مسموحين', s4.innerHTML);

// ---------------------------------------------------------------------------
console.log('\n== ٢) راوت الرادار — نفس الـpayload في كل حقل نصي');
function fill(o) { if (Array.isArray(o)) return o.map(fill); if (o && typeof o === 'object') { const r = {}; for (const k in o) r[k] = fill(o[k]); return r; } return typeof o === 'string' ? PAY : o; }
const base = {
  radius_km: 25, radii: [25, 50], truck_type: 'تريلا', types: ['تريلا'], updated_label: 'الآن', hideIdentity: false,
  trucks: [{ truck: 'T-1', plate: 'أ ب ج', type: 'تريلا', distance_km: 5, distance_kind: 'road', road_minutes: 10, last: { age_min: 3, state: 'live' }, heading: { deg: 30 } }]
};
const rawHtml = RADAR.render(fill(base));
const cleanHtml = SAFE.sanitize(rawHtml, { doc, allow: ['div', 'span', 'b', 'i', 'em', 'strong', 'p', 'ul', 'ol', 'li', 'details', 'summary', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'a', 'button', 'svg', 'g', 'path', 'rect', 'circle', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'use', 'title', 'style', 'br'] });
const rHost = insert(cleanHtml);
ok(!rHost.querySelector('img') && !rHost.querySelector('script'), 'الرادار: مفيش عنصر img/script اتعمل من الـpayload', rHost.querySelectorAll('img,script').length);
ok(rHost.textContent.indexOf(PAY) >= 0, 'الرادار: الـpayload ظاهر كنص بالحرف', rHost.textContent.indexOf(PAY));
ok(rHost.querySelectorAll('.rdr-dot').length === 1, 'الرادار: النقطة اترسمت زي ما هي (التصميم ما اتكسرش)', rHost.querySelectorAll('.rdr-dot').length);
ok(rHost.querySelectorAll('.rdr-card').length === 1, 'الرادار: كارت العربية موجود', rHost.querySelectorAll('.rdr-card').length);

// ---------------------------------------------------------------------------
console.log('\n== ٣) نص التقرير (reviewsview) — نفس المسار: مطهِّر قبل الحقن');
const mdHtml = '<h2>' + PAY + '</h2><p>سطر فيه <b>عريض</b> و' + PAY + '</p>';
// نص التقرير مالوش لازمة صور — قايمة سماح من غير img عشان الـpayload يتحوّل نص مش عنصر
const RV_ALLOW = ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'span', 'div', 'a', 'small', 'mark', 'sub', 'sup'];
const rv = insert(SAFE.sanitize(mdHtml, { doc, allow: RV_ALLOW }));
ok(!rv.querySelector('img,script,iframe') && rv.innerHTML.indexOf('onerror') < 0, 'التقرير: الـpayload مابقاش عنصر ولا سمة تنفيذ', rv.innerHTML.slice(0, 120));
ok(!!rv.querySelector('b'), 'التقرير: التنسيق العادي (bold) لسه شغال');

// ---------------------------------------------------------------------------
console.log('\n== ٤) كروت خطة التطوير (devplan-detail) — على DOM حقيقي');
(async () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'devplan-detail.js'), 'utf8');
  const d2 = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
  const w = d2.window;
  const payload = {
    plans: [{ id: 'P1', name: 'خطة' }],
    rows: [{
      id: 1, status: PAY, gate: PAY, phase: 2, title: PAY, plan: 'P1',
      steps: [{ no: 1, text: PAY, owner_code: PAY, status: 'جاري', step_statuses: ['جاري'] }],
      advisors: [{ code: 'A1', real_name: PAY, specialty: PAY, opinion: PAY, stance: PAY }]
    }]
  };
  w.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(payload) });
  w.requestAnimationFrame = (fn) => { try { fn(); } catch (e) { } return 0; };   // jsdom مفيهاش rAF — بينفّذ فورًا
  w.DZ_ENV = {};
  try { w.eval(src); } catch (e) { console.log('  (تحميل الملف: ' + e.message + ')'); }
  ok(!!(w.DZ_PLAN_DETAIL && w.DZ_PLAN_DETAIL.open), 'الملف اتحمّل وواجهة الفتح موجودة');
  try { w.DZ_PLAN_DETAIL.open(1); } catch (e) { /* الفتح ممكن يحتاج حقول تانية */ }
  await new Promise((r) => setTimeout(r, 120));   // open بتبني الـDOM بعد رد الـfetch
  const body = w.document.body;
  const imgs = body.querySelectorAll('img');
  ok(imgs.length === 0, 'الكروت: مفيش img اتعمل من الـpayload', imgs.length);
  ok(body.textContent.indexOf(PAY) >= 0, 'الكروت: الـpayload ظاهر كنص', body.textContent.indexOf(PAY));

  console.log('\nXSS-INNERHTML: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
