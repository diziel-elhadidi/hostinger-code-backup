'use strict';
// test/22-notify-explicit-en.test.js — NOTIFY-EN-EXPLICIT-026 (٣٠ ديسمبر ٢٠٢٦)
// الإشعارات اللي النداء بيبني فيها جملة عربية جوه النص (اسم، عنوان مهمة، حالة) مش ممكن تترجم بقاموس،
// فلازم النداء نفسه يبعت title_en/body_en صريح. التيست بيمسك أي نداء فيه عربي من غير الإنجليزي المقابل.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'notify.js'), 'utf8');
const AR = /[\u0600-\u06FF]/;
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

// كل نداء notify(...) = من «notify(» لحد أول «});» أو 1500 حرف
const calls = [];
let i = -1;
while ((i = SRC.indexOf('notify(', i + 1)) >= 0) {
  if (SRC.slice(Math.max(0, i - 12), i).indexOf('function ') >= 0) continue;   // تعريف الدالة نفسها
  // لحد النداء اللي بعده — عشان كل نداء يتقاس لوحده
  const next = SRC.indexOf('notify(', i + 7);
  const chunk = SRC.slice(i, next > 0 ? Math.min(next, i + 1500) : i + 1500);
  calls.push({ at: SRC.slice(0, i).split('\n').length, chunk });
}
ok('فيه نداءات إشعار مقروءة', calls.length > 20, calls.length);

let arabicCalls = 0, missing = [];
for (const c of calls) {
  const hasArTitle = /title:\s*[`'][^`']*[\u0600-\u06FF]/.test(c.chunk) || /title:\s*[A-Za-z_$][\w$.]*\s*,/.test(c.chunk) && AR.test(c.chunk);
  const hasArBody = /body:\s*`[^`]*[\u0600-\u06FF]/.test(c.chunk) || /body:\s*b\b/.test(c.chunk);
  const hasEn = /title_en\s*:/.test(c.chunk) && /body_en\s*:/.test(c.chunk);
  if (hasArTitle || hasArBody) { arabicCalls++; if (!hasEn) missing.push({ line: c.at, head: c.chunk.slice(0, 110) }); }
}
ok('فيه نداءات عربية اتفحصت', arabicCalls >= 15, arabicCalls);
ok('كل نداء إشعار عربي معاه title_en و body_en', missing.length === 0, missing);

// الإنجليزي الصريح لازم ميكونش فيه عربي
const enLines = SRC.split('\n').filter((l) => /title_en\s*:|body_en\s*:/.test(l));
ok('عندنا سطور إنجليزي صريح', enLines.length >= 15, enLines.length);
const badEn = enLines.filter((l) => {
  const after = l.slice(Math.max(l.indexOf('title_en'), l.indexOf('body_en')));
  return /`[^`]*[\u0600-\u06FF][^`]*`/.test(after);
});
ok('مفيش نص إنجليزي صريح جواه عربي', badEn.length === 0, badEn.slice(0, 3));

// خريطة مراحل الرحلة بالإنجليزي موجودة ومفهاش عربي
const stageMap = /const STAGE_MSG_EN = \{([^}]*)\}/.exec(SRC);
ok('خريطة مراحل الرحلة بالإنجليزي موجودة', !!stageMap);
ok('خريطة المراحل فيها العناوين الإنجليزية', !!stageMap && ['Trip execution started', 'The trip ended', 'The trip was closed financially'].every((k) => stageMap[1].indexOf(k) >= 0));

console.log('\n22-notify-explicit-en: ' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) { for (const f of fails.slice(0, 10)) console.log('x ' + f); process.exit(1); }
