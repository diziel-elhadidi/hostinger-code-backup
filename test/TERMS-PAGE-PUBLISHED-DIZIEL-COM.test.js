'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند «نشر صفحة الشروط على diziel.com/terms»:
// الصفحة لازم تكون منشورة فعلًا على النطاق العام (٢٠٠) وفيها الإصدار وتنبيه «قيد المراجعة القانونية».
// التيست بيقرا الرابط الحقيقي — لو النت مقطوع بيفشل صريح (مش SKIP).
const https = require('node:https');
const N = require('./_named')('TERMS-PAGE-PUBLISHED');

const get = (url) => new Promise((resolve, reject) => {
  const req = https.get(url, { headers: { 'User-Agent': 'diziel-check/1.0', 'Accept-Language': 'ar' } }, (res) => {
    let b = ''; res.setEncoding('utf8'); res.on('data', (d) => { b += d; });
    res.on('end', () => resolve({ status: res.statusCode, body: b, loc: res.headers.location }));
  });
  req.setTimeout(15000, () => { req.destroy(new Error('timeout')); });
  req.on('error', reject);
});

(async () => {
  let r;
  try { r = await get('https://diziel.com/terms'); } catch (e) { N.ok(false, '١) الرابط https://diziel.com/terms فتح', String(e && e.message)); return N.done(); }
  N.ok(r.status === 200, '١) https://diziel.com/terms بيرد ٢٠٠', String(r.status));
  const t = r.body || '';
  N.ok(/الشروط والأحكام/.test(t), '٢) الصفحة فيها عنوان «الشروط والأحكام»');
  N.ok(/الإصدار/.test(t), '٣) الصفحة فيها رقم الإصدار');
  N.ok(/قيد المراجعة القانونية/.test(t), '٤) الصفحة فيها تنبيه «قيد المراجعة القانونية»');
  N.ok(/الشبكة العنكبوتية/.test(t), '٥) الصفحة فيها الاسم القانوني للشركة');
  N.ok(/٢٧٣|الوكالة بالعمولة|وسيط/.test(t), '٦) الصفحة فيها طبيعة الخدمة (وسيط/وكالة بالعمولة)');
  N.done();
})();
