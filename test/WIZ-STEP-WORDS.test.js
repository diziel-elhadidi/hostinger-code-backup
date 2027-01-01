'use strict';
// ============================================================================
// test/WIZ-STEP-WORDS.test.js — حارس: كل رسالة تحقق في معالج الطلب ليها كلمة في STEP_WORDS
// (١ يناير ٢٠٢٧ — قرار main بعد REQ-NEW-09)
//
// العيب اللي الحارس ده بيمنعه: «التالي» بيفحص خطوة واحدة بـstepMissing(n)، واللي بيحصل إن
// validate(1) بيرجّع كل الرسائل، وstepMissing بيفلترها بكلمات STEP_WORDS. أي رسالة كلمتها
// مش في القايمة بتتشال **بصمت**: الفحص شغال، والرسالة مش بتمنع حاجة، والشاشة تعدّي.
//   REQ-NEW-09: «الكمية المطلوبة» و«وحدة الحساب» — الوزن ووحدة الحساب كانوا بيعدّوا.
//   WIZ-STEPWORDS-AUDIT: «مكان التسليم» — وجهة فاضية كانت بتعدّي خطوة ٢.
//
// القاعدة: كل رسالة = كلمة (أو جزء كلمة) في STEP_WORDS بتاعة الخطوة اللي بترفعها.
// الاستثناءات المسجولة تحت **مقفولة على قرار** ومش مسموح تزيد من غير قرار مكتوب.
// التشغيل: node test/WIZ-STEP-WORDS.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const SRC = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
// STRICT-SLICE (١ يناير ٢٠٢٧): القطع بالنص اللي بعده كان بيسحب أقواس بعيدة (زي REQ_KINDS) فتطلع
//   كلمات من بره STEP_WORDS وتخلّي الحارس أخضر كذاب. بنقطع بمطابقة الأقواس بالظبط.
function blockAfter(src, marker) {
  const at = src.indexOf(marker); if (at < 0) return '';
  let i = src.indexOf('{', at); if (i < 0) return '';
  let depth = 0;
  for (let n = i; n < src.length; n++) {
    const c = src[n];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return src.slice(at, n + 1); }
  }
  return src.slice(at);
}
const vBody = blockAfter(SRC, 'const validate = (n) => {');
const swBody = blockAfter(SRC, 'const STEP_WORDS = {');
ok(vBody.length > 200 && swBody.length > 50, '١) لقيت validate() وSTEP_WORDS في public/app.js', [vBody.length, swBody.length]);

const steps = {};
for (const m of swBody.matchAll(/(\d+):\s*\[([^\]]*)\]/g)) {
  steps[Number(m[1])] = m[2].split(',').map((x) => x.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
}
ok(Object.keys(steps).length >= 5, '٢) خطوات STEP_WORDS اتقرأت', Object.keys(steps));

// الرسائل = أي نص عربي جوه miss.push(...) — النصوص القصيرة اللاتينية (replace/compare) مش رسائل
const msgs = new Set();
for (const m of vBody.matchAll(/miss\.push\(([^;]{0,300}?)\);/g)) {
  for (const lit of m[1].matchAll(/'([^']{2,80})'/g)) {
    const t = lit[1].trim();
    if (/[\u0600-\u06FF]/.test(t) && t !== ' *') msgs.add(t);
  }
}
ok(msgs.size >= 20, '٣) رسائل validate() اتقرأت', msgs.size);

// مفيش استثناءات مفتوحة. الاتنين بتوع السعر اتفعّلوا (REQ-NEW-11، ١ يناير ٢٠٢٧).
// ملاحظة: «ردّك على السعر» مش بتوصل عمليًا لأن priceState بيبدأ 'needs_quotes' (app.js:13809) —
//   سيبت الكلمة في STEP_WORDS عشان لو الافتراضي اتغيّر يومًا ما، الرسالة تمنع بدل ما تتشال بصمت.
const KNOWN = [];
const covered = (msg) => Object.keys(steps).some((st) => steps[st].some((w) => w && (msg.includes(w) || w.includes(msg))));
const uncovered = [...msgs].filter((m) => !covered(m)).sort();
const newOnes = uncovered.filter((m) => !KNOWN.includes(m));
const gone = KNOWN.filter((m) => !uncovered.includes(m));

ok(newOnes.length === 0, '٤) مفيش رسالة تحقق بتتشال بصمت (كلمتها مش في STEP_WORDS)', newOnes);
ok(gone.length === 0, '٥) الاستثناءات المقفولة على قرار لسه موجودة زي ما هي', gone);
// الحالتين اللي اتصلحوا — لو رجعوا، التيست يمسكهم
for (const [msg, step] of [['الكمية المطلوبة', 3], ['وحدة الحساب', 3], ['مكان التسليم', 2], ['حسبة عطلة التحميل', 2]]) {
  ok(covered(msg), '٦) «' + msg + '» بتمنع في خطوتها (' + step + ')', steps[step]);
}
console.log('\nWIZ-STEP-WORDS: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
