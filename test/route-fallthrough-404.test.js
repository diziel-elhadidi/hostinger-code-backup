'use strict';
// test/route-fallthrough-404.test.js — الهاندلر العام مايعاملش مسار فرعي مش معروف كإنشاء.
// قرار main 2026-12-22: POST /api/offers/ORD-123/cancel كان بيوصل لهاندلر الإنشاء وبيطلب حقول reqNew،
// والأخطر إن POST /api/expenses/<أي-حاجة> و POST /api/custody/<أي-حاجة> كانوا بينشئوا صفوف فلوس حقيقية.
// ⚠ مؤقت: الفحص بنيوي (ترتيب أسطر + وجود الحارس) ومش نداء HTTP حقيقي — بيتفشل لو الملف اتعاد ترتيبه وهو سليم.
//   يستبدل بنداء HTTP على التيست بعد النشر: POST /api/expenses/أي-حاجة → ٤٠٤، والخمسة الشرعية → ٢٠٠.
const fs = require('node:fs');
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const lines = SRC.split('\n');
const at = (needle) => lines.findIndex((l) => l.indexOf(needle) >= 0) + 1;

// ١) الحارس موجود جوه فرع الإنشاء
const guard = at("if (p[1]) throw nf('الراوت غير موجود: POST /'");
ok(guard > 0, 'الحارس موجود في الهاندلر العام (سطر ' + guard + ')');

// ٢) الحارس قبل أي إنشاء
// 2026-12-24: الشكل اتغيّر (بقى فيه creditWarn) — بنمسك نداء الإنشاء نفسه مش شكل التفكيك.
const insert = at('= prepare(e, b, u, null)');
ok(guard > 0 && insert > guard, 'الحارس قبل مسار الإنشاء المفرد (prepare→insert) — (' + guard + ' < ' + insert + ')');

// ٣) الراوتات الشرعية بتتنادى قبل الهاندلر العام (فمش متأثرة بالحارس)
for (const [name, needle] of [
  ['custodyflow (custody/…/client-ack · delegation)', "require('./custodyflow')"],
  ['expbearer (expenses/…/transfer)', "require('./expbearer')"],
  ['claims (custody/…/void|approve|reject)', "require('./claims')"],
]) {
  const ln = at(needle);
  ok(ln > 0 && ln < guard, name + ' بيتنادى قبل الهاندلر العام (' + ln + ' < ' + guard + ')');
}

// ٤) الحارس مش عام على كل POST — جوه فرع الإنشاء بس
const branch = lines.slice(guard - 4, guard).join('\n');
ok(/if \(method === 'POST'\) \{/.test(branch), 'الحارس جوه فرع method === POST (مش حارس عام على كل المسارات)');

// ٥) الحارس مش قبل تعريف def/u (يعني مش بيأثر على راوتات تانية)
ok(at('const def =') > 0 && at('const def =') < guard, 'الحارس بعد تعريف def — جوه معالجة الكيان');

console.log(fails ? '\nFAIL ' + fails : '\nOK — المسار الفرعي المش معروف بيرجع 404، والراوتات الشرعية سليمة');
process.exit(fails ? 1 : 0);
