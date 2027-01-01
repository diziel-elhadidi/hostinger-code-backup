'use strict';
// ============================================================================
// WARM-MODULES-NAMED — ١ يناير ٢٠٢٧ (قرار محمد عبر main):
//   قايمة تسخين السيرفر كان فيها اسم ميت `employees` (ملف عمره ما كان موجود)، فعدّاد
//   الموديولات كان **٢٩/٣٠ دايمًا** — وأي موديول حقيقي يضيع كان بيختفي في نفس الضجيج.
//   القاعدة الجديدة: (١) مفيش اسم ميت في القايمة (٢) الناقص بيتقال **بالاسم** مش برقم.
//   التيست بيشغّل السيرفر الحقيقي وينادي warmNow() ويقرا الرد.
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('warmmods');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 240000);

(async () => {
  try {
    const S = require(path.join(__dirname, '..', 'server.js'));
    ok(typeof S.warmNow === 'function', '(١) warmNow مصدَّرة من السيرفر');
    const r = S.warmNow();
    ok(!!r && typeof r === 'object', '(٢) التسخين بيرجّع نتيجة', JSON.stringify(r && { ok: r.ok, modules: r.modules, total: r.total }));
    ok(Array.isArray(r.missing), '(٣) الرد فيه قايمة «ناقص» بالأسماء', typeof r.missing);
    // مش بنشترط صفر: القايمة فيها أسماء كيانات مش موديولات (offers/operations/…).
    // الشرط الحقيقي: **كل اسم في «ناقص» مفيش ليه ملف** — يعني مفيش موديول حقيقي ضايع.
    const fs = require('node:fs');
    const noFile = r.missing.filter((m) => !fs.existsSync(path.join(__dirname, '..', m + '.js')));
    ok(noFile.length === r.missing.length, '(٤) كل اسم في «ناقص» مفيش ليه ملف — مفيش موديول حقيقي ضايع', JSON.stringify(r.missing));
    ok(!r.missing.includes('employees'), '(٥) `employees` اتشال — الموظفين في hr.js مش موديول');
    ok(r.missing.length === 0 && r.modules === r.total, '(٦) العدّاد بقى ٢٠/٢٠ ومعناه حقيقي — صفر اسم ميت', r.modules + '/' + r.total + ' ناقص=' + JSON.stringify(r.missing));
    ok(r.missing.length > 0 ? r.missing.every((m) => typeof m === 'string' && m.length > 2) : true, '(٧) الأسماء ظاهرة في الرد (مش رقم مجهول)', JSON.stringify(r.missing));
  } catch (e) { fails++; console.log('✗ الاعتماد الناقص: ' + String((e && e.message) || e)); }
  console.log('');
  try { H.server.close(); } catch (e) { }
  if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
  console.log('OK WARM-MODULES-NAMED — صفر أسماء ميتة، والناقص بيتقال بالاسم');
  process.exit(0);
})();
