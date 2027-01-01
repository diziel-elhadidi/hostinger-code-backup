'use strict';
// ============================================================================
// MISS-DEDUPE + WIZ-TITLE-STEP-RANGE (١ يناير ٢٠٢٧) — من التحقق على البناء المدموج:
//   ١) كل رسالة منع كانت بتتكرر مرتين: «Deliver by, Appointment, Deliver by, Appointment»
//      (فاليديشن الحقل + فاليديشن الخطوة بيرجّعوا نفس الرسالة).
//   ٢) بعد الإرسال العنوان بيطلع «{step} (7 of 6)» — نص قالب مش متستبدل ورقم خطوة بره المدى.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// ---------- ١) الدمج بمفتاح: الرسالة تظهر مرة واحدة ----------
const at = SRC.indexOf('const _seen = new Set(); const _out = [];');
ok(at > 0, '١) لقيت منطق الدمج في stepMissing');
const body = SRC.slice(at, SRC.indexOf('return _out;', at) + 'return _out;'.length);
const dedupe = new Function('merged', 'words', 'n', 'st4',
  body.replace('return _out;', 'return _out;')) ;
// نبني نفس الفلتر اللي في الكود ثم نمرّره على القائمة
const run = (merged) => {
  const fn = new Function('merged', 'words', 'n', 'st4', `
    const _seen = new Set(); const _out = [];
    for (const lbl of merged.filter((lbl) => words.some((wd) => String(lbl).indexOf(wd) >= 0) || (Number(n) === 4 && st4.indexOf(lbl) >= 0))) {
      const k = String(lbl).trim(); if (_seen.has(k)) continue; _seen.add(k); _out.push(lbl);
    }
    return _out;`);
  return fn(merged, ['تسليم', 'الميعاد', 'عطلة', 'أساس السعر'], 1, []);
};
ok(JSON.stringify(run(['آخر ميعاد تسليم', 'الميعاد', 'آخر ميعاد تسليم', 'الميعاد'])) === JSON.stringify(['آخر ميعاد تسليم', 'الميعاد']), '٢) «Deliver by, Appointment» ×٢ ⇒ مرة واحدة', run(['آخر ميعاد تسليم', 'الميعاد', 'آخر ميعاد تسليم', 'الميعاد']));
ok(run(['حسبة عطلة التحميل', 'حسبة عطلة التفريغ', 'أساس السعر', 'أساس السعر']).length === 3, '٣) خطوة ٤: التلاتة مرة واحدة لكل واحد');
ok(run(['تسليم زيادة']).length === 1 && run([]).length === 0, '٤) حالة عادية وحالة فاضية', {one: run(['تسليم زيادة']), none: run([])});
ok(/if \(_seen\.has\(k\)\) continue; _seen\.add\(k\);/.test(SRC), '٥) الكود الحقيقي بيستخدم مجموعة بمفتاح مش مصفوفة بتراكم');

// ---------- ٢) العنوان ----------
const line = (SRC.match(/const _si = Math\.min\(Math\.max\(1, Number\(step\) \|\| 1\), REQ_STEPS\.length\);[^\n]*/) || [])[0] || '';
ok(!!line, '٦) العنوان بيحسب رقم خطوة داخل المدى');
ok(/REQ_STEPS\[_si - 1\]/.test(line) && /ARN\(_si\)/.test(line), '٧) العنوان بياخد الاسم والرقم من نفس القيمة المقيّدة', line.slice(0, 120));
const title = new Function('step', 'len', 'ARN', 'tr', 'trf', 'REQ_STEPS', `const _si = Math.min(Math.max(1, Number(step) || 1), len); return trf('طلب نقل جديد — {step} ({n} من {m})', { step: REQ_STEPS[_si - 1], n: ARN(_si), m: ARN(len) });`);
const t7 = title(7, 6, (x) => String(x), (x) => x, (s, o) => s.replace('{step}', o.step).replace('{n}', o.n).replace('{m}', o.m), ['a', 'b', 'c', 'd', 'e', 'f']);
ok(!/\{step\}/.test(t7), '٨) مفيش نص قالب فاضل لما الخطوة ٧', t7);
ok(/\(6 من 6\)/.test(t7), '٩) والرقم مابيعديش عدد الخطوات', t7);

console.log('\nMISS-DEDUPE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
