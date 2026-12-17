'use strict';
/*
  verify-legal-privacy.js — أمر التحقق بعد النشر (بند ٤٩٦). قراءة بس، ما بيكتبش حاجة.
  الاستخدام: node scripts/verify-legal-privacy.js <الشجرة> [--url https://diziel.app]
  الفحوص:
    ١ فيه نسخة واحدة منشورة privacy/all
    ٢ النسخة published وليها تاريخ نفاذ وrequired=1 (عشان قبول المستخدمين يتسجل عليها)
    ٣ نص المنشور مطابق للملف legal/privacy-policy.md
    ٤ صفحة public/privacy.html ما اتلمستش (بصمة SHA-256)
    ٥ (لو --url) /legal/privacy بيرجّع النص · /privacy بيرجّع 200
*/
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = process.argv[2] || '.';
const urlArg = (() => { const i = process.argv.indexOf('--url'); return i > -1 ? process.argv[i + 1] : null; })();
const at = (f) => path.join(root, f);
const norm = (s) => String(s || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
let fail = 0;
const ok = (c, l, d) => { if (!c) fail++; console.log((c ? 'PASS ' : 'FAIL ') + l + (d ? ' — ' + d : '')); };

let D = null, dbErr = '';
try { D = require(path.resolve(root, 'db.js')); } catch (e) { dbErr = String(e.message || e).split('\n')[0]; }
const pub = D ? D.db.prepare("SELECT * FROM legal_docs WHERE kind='privacy' AND audience='all' AND status='published' ORDER BY version DESC").all() : [];
if (!D) console.log('… تعذّر فتح الداتابيز هنا (' + dbErr + ') — الفحوص ١–٣ محتاجة تشتغل على السيرفر نفسه.');

ok(D ? pub.length === 1 : false, '١ نسخة منشورة واحدة بس', D ? pub.length + ' نسخة' : 'الداتابيز مش متاحة');
const d = pub[0] || {};
ok(!!D && !!d.id && !!d.published_at && +d.required === 1, '٢ منشورة بتاريخ نفاذ وإجبارية', 'نسخة ' + (d.version || '—') + ' · نفاذ ' + (d.published_at || '—') + ' · required=' + d.required);
const fileBody = fs.readFileSync(at('legal/privacy-policy.md'), 'utf8');
ok(!!D && d.body && norm(d.body) === norm(fileBody), '٣ نص المنشور مطابق للملف', (d.body ? d.body.length : 0) + ' حرف مقابل ' + fileBody.length);
const want = fs.readFileSync(at('legal/privacy-page.sha256'), 'utf8').trim();
const got = crypto.createHash('sha256').update(fs.readFileSync(at('public/privacy.html'))).digest('hex');
ok(want === got, '٤ صفحة privacy.html ما اتلمستش', got.slice(0, 12));

(async () => {
  if (urlArg) {
    try {
      const r1 = await fetch(urlArg.replace(/\/$/, '') + '/legal/privacy?audience=all');
      const j = r1.ok ? await r1.json() : null;
      ok(r1.status === 200 && j && norm(j.body) === norm(fileBody), '٥أ /legal/privacy بيرجّع النص المنشور', 'HTTP ' + r1.status);
      const r2 = await fetch(urlArg.replace(/\/$/, '') + '/privacy');
      ok(r2.status === 200, '٥ب /privacy لسه شغالة', 'HTTP ' + r2.status);
    } catch (e) { ok(false, '٥ الاتصال بالسيرفر', e.message); }
  } else {
    console.log('… الفحص ٥ (الرابط) ما اشتغلش — ناديه بـ--url بعد النشر.');
  }
  console.log(fail ? 'NO — ' + fail + ' فحص فشل' : 'YES — كل الفحوص عدّت');
  process.exit(fail ? 1 : 0);
})();
