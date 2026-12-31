'use strict';
// ============================================================================
// test/shell-scripts-1231.test.js — APP-LOGIN-16S (بطء شاشة الدخول)
//   العيب: قشرة التطبيق (public/index.html — اللي /app/client/ و /app/partner/ بيقدموها)
//   كانت بتحمّل ١٠٣ سكربت، منهم ٣٩ مكررين (بلوك كامل متكرر) ⇒ ٦٤٧ كيلو بارس زايد
//   على الموبايل قبل أول رسم.
//   الفحص: بيقرا ملف القشرة الحقيقي ويشوف كل <script src> بالترتيب:
//     ١) مفيش src متكرر (نفس المسار) — التكرار = تحميل وبارس مرتين.
//     ٢) كل src بيتحل لملف موجود: public/<path> أو templates/<name> (سيرفر Node بيقدّم
//        /prayer.js و /twofa.js من templates بالقصد — هيدرز كاش).
//     ٣) الحجم الكلي للسكربتات مش بيرجع فوق ٣.٨ ميجا.
//   التشغيل: node test/shell-scripts-1231.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const PUB = path.join(__dirname, '..', 'public'), TPL = path.join(__dirname, '..', 'templates');
const SRC = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };

const tags = [...SRC.matchAll(/<script[^>]*\bsrc="([^"]+)"[^>]*>/g)].map(m => m[1]);
const clean = (u) => u.split('?')[0].split('#')[0];
const resolve = (u) => {
  const rel = clean(u).replace(/^\//, '');
  for (const base of [PUB, TPL]) { const p = path.join(base, rel); if (fs.existsSync(p) && fs.statSync(p).isFile()) return p; }
  return null;
};

ok(tags.length > 40, '١) القشرة بتحمّل سكربتاتها (' + tags.length + ' سكربت)', tags.length);
const seen = new Map(), dups = [];
for (const t of tags) { const k = clean(t); if (seen.has(k)) dups.push(k); else seen.set(k, 1); }
ok(dups.length === 0, '٢) مفيش سكربت متكرر في القشرة', dups.length + ' مكرر: ' + [...new Set(dups)].slice(0, 10).join(' · '));

const missing = [...seen.keys()].filter(k => !resolve(k));
ok(missing.length === 0, '٣) كل سكربت في القشرة بيتحل لملف موجود', missing.join(' · '));

const total = [...seen.keys()].reduce((a, k) => { const p = resolve(k); return a + (p ? fs.statSync(p).size : 0); }, 0);
ok(total < 3.8 * 1024 * 1024, '٤) الحجم الكلي للسكربتات تحت ٣.٨ ميجا (' + (total / 1024 / 1024).toFixed(2) + ' ميجا)', (total / 1024 / 1024).toFixed(2));

// ترتيب التحميل: app.js لازم يفضل قبل سكربتات الشاشات (الواجهة بتعتمد عليه)
const idx = (n) => tags.findIndex(t => clean(t) === n);
ok(idx('/app.js') >= 0 && idx('/app.js') < tags.length - 1, '٥) app.js موجود وقبل آخر سكربت', idx('/app.js'));

console.log(`\nSHELL-SCRIPTS: ${pass} ✓ / ${fail} ✗ · ${seen.size} سكربت فريد`);
process.exit(fail ? 1 : 0);
