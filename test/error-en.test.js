'use strict';
// test/error-en.test.js — حارس ترجمة رسايل الخطأ (error_en).
// كل رسالة خطأ بترجع للمستخدم لازم يكون معاها نسخة إنجليزية في errtext.js.
// الاختبار بيمسح الكود ساكنًا وبيعدّ الرسايل اللي لسه بلا ترجمة، وبيمنع إن العدد يزيد.
// لما تترجم دفعة جديدة: قلّل MAX_UNTRANSLATED للرقم الجديد (الرقم ده سقف، مش هدف).
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert');

const MAX_UNTRANSLATED = 1419;
const ROOT = path.join(__dirname, '..');
const E = require('../errtext');
const AR = /[\u0600-\u06FF]/;

let pass = 0, fail = 0;
function check(name, fn) { try { fn(); pass++; console.log('✓ ' + name); } catch (e) { fail++; console.log('✗ ' + name + ' — ' + (e && e.message)); } }

// ١) مفيش قيمة إنجليزية فيها حروف عربية (ترجمة فيها عربي = مش ترجمة)
// الاستثناء الوحيد: رسالة بتطلب من المستخدم يكتب كلمة تأكيد عربية بالحرف.
// الاستثناءات: رسالة بتطلب كتابة كلمة تأكيد عربية، ورسالة مثالها لوحة عربية بالحروف.
const ALLOW_AR = new Set(['اكتب كلمة التأكيد: استرجاع', 'لوحة الرأس (القاطرة): لازم تحتوي على حروف وأرقام (مثال: ن ق ل 4521)']);
check('مفيش ترجمة فيها حروف عربية', () => {
  const bad = Object.entries(E.MAP).filter(([k, v]) => AR.test(String(v)) && !ALLOW_AR.has(k)).map(([k]) => k);
  assert.deepStrictEqual(bad, [], 'قيم فيها عربي: ' + bad.join(' | '));
});

// ٢) رسايل معروفة بتترجم صح
check('رسايل شائعة ليها ترجمة', () => {
  const cases = ['الطلب مش موجود', 'المستند غير موجود', 'بوليصة غير موجودة', 'الملف مش موجود على السيرفر', 'سجّل الدخول الأول'];
  for (const ar of cases) {
    const en = E.en(ar);
    assert.ok(en && !AR.test(en), 'مفيش ترجمة إنجليزية: ' + ar + ' → ' + en);
  }
});

// ٣) السقف: عدد الرسايل الفريدة اللي لسه بلا ترجمة ما يزيدش
check('عدد الرسايل بلا ترجمة تحت السقف (' + MAX_UNTRANSLATED + ')', () => {
  const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
  const re = /(?:new HttpErr\(\s*\d{3}\s*,\s*|(?:bad|forbid|nf|conflict|unauth)\(\s*)'((?:[^'\\]|\\.)*)'/g;
  const missing = new Set();
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    let m;
    while ((m = re.exec(src))) {
      const s = m[1].replace(/\\'/g, "'");
      if (!AR.test(s)) continue;
      if (!E.en(s)) missing.add(s);
    }
  }
  assert.ok(missing.size <= MAX_UNTRANSLATED, 'بلا ترجمة: ' + missing.size + ' (السقف ' + MAX_UNTRANSLATED + ')');
  console.log('  عدد الرسايل الفريدة بلا ترجمة دلوقتي: ' + missing.size);
});

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
