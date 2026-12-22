'use strict';
// 2026-12-22 (عطل نشر 5b5419e6): تعريف متغير ملزوق في آخر تعليق // بيتحوّل لتعليق، والمتغير يفضل غير معرّف
// لحد أول استخدام → ReferenceError وقت التشغيل (مش وقت التحميل). عطل برود كان: seo.js:575 PUBLIC_HOST.
// القاعدة: لو فيه // على السطر، والجزء اللي قبله جملة كاملة (بينتهي بـ;)، والجزء اللي بعده فيه تعريف — يبقى كود مدفون.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { if (c) console.log('✓ ' + m); else { fails++; console.log('✗ ' + m); } };

// الفحص العام بـregex على // طلع ١٤٧ نتيجة أغلبها تعليقات بتذكر كلمات مفتاحية (مش كود مدفون)،
// فمش صالح كبوابة. البوابة الحقيقية: التعريفات المهمة لازم تكون على سطر مستقل.
const FILES = ['seo.js'];
const DECL = /\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=/;

const hits = [];
for (const f of FILES) {
  const p2 = path.join(root, f);
  if (!fs.existsSync(p2)) continue;
  fs.readFileSync(p2, 'utf8').split('\n').forEach((line, i) => {
    const idx = line.indexOf('//');
    if (idx < 0) return;
    const before = line.slice(0, idx).trim();
    const after = line.slice(idx + 2);
    if (!before.endsWith(';')) return;
    if (!DECL.test(after)) return;
    hits.push(f + ':' + (i + 1) + ' — ' + line.trim().slice(0, 110));
  });
}

ok(hits.length === 0, 'مفيش تعريف متغير مدفون بعد تعليق // (' + hits.length + ' حالة)');
for (const h of hits.slice(0, 5)) console.log('   ' + h);

const seo = fs.readFileSync(path.join(root, 'seo.js'), 'utf8');
ok(/^const PUBLIC_HOST\s*=/m.test(seo), 'PUBLIC_HOST معرّف على سطر مستقل في seo.js');
ok(/^const PUBLIC\s*=/m.test(seo), 'PUBLIC معرّف على سطر مستقل في seo.js');

console.log(fails ? (fails + ' فشل') : 'كله نجح');
process.exit(fails ? 1 : 0);
