'use strict';
// ============================================================================
// test/ui-020-custody-blocks-move.test.js — UI-020 (مرحلة التطبيقات)
//
// البند في docs/not-in-repo.md: «تطبيق الشريك: driver/custody-confirm — بوابة العهدة بتمنع
//   ‹في الطريق› لحد الإقرار».
// السلوك ده اتحوّل من تحذير (أمر-١٩٣/١ · ٢٣ ديسمبر) لمنع بقرار محمد ٢٨ ديسمبر ٧:٤٧م.
// التيست ده بيحرس: البوابة موجودة، بتمنع مش بتحذّر، بتسمّي الطرف الناقص، وبتتسجل في التدقيق.
// دليل الإغلاق: حارس كود · الإثبات السلوكي بعد النشر.
//
//   node test/ui-020-custody-blocks-move.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const DRV = R('driver.js'), CA = R('custodyack.js'), CF = R('custodyflow.js'), APP = R(path.join('public', 'app.js'));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 180) : '')); } };

console.log('\n== ١) مسار الإقرار نفسه');
ok(/p\[1\] === 'custody-confirm' && method === 'POST'/.test(DRV), 'مسار driver/custody-confirm موجود (POST)');
ok(/const VALID = \['قبل التحرك', 'بعد التحميل', 'قبل التفريغ', 'بعد التفريغ'\]/.test(DRV), 'المراحل الأربعة محددة، وأي مرحلة تانية تترفض');
ok(/if \(!stage\) throw bad\('اختار مرحلة تأكيد العهدة'\)/.test(DRV), 'مرحلة غلط ⇒ ٤٠٠ برسالة مفهومة');
ok(/custody_confirms: JSON\.stringify\(list\)/.test(DRV), 'الإقرار بيتسجل على النقلة (custody_confirms)');
ok(/custody_ack_text_missing/.test(DRV), 'إقرار من غير نسخة/بصمة نص بيتسجل في التدقيق (مراقبة)');
ok(/driver\/custody-confirm/.test(APP), 'التطبيق بينادي المسار ده فعلًا');

console.log('\n== ٢) «في الطريق» مقفولة لحد الإقرار');
const gate = DRV.slice(DRV.indexOf("if (to === 'في الطريق') {"), DRV.indexOf("if (to === 'في الطريق') {") + 2600);
ok(/custodyack'\)\.bothOk\(_caRow\)/.test(gate), 'البوابة بتسأل custodyack.bothOk (إقرار مزدوج: عميل + سواق)');
ok(/const _miss = require\('\.\/custodyack'\)\.missingSide\(_caRow\)/.test(gate), 'وبتحدد الطرف الناقص بالاسم');
ok(/throw _e/.test(gate) || /throw e/.test(gate), 'الناقص ⇒ منع (throw) مش تحذير');
ok(/policy: 'block'/.test(gate), 'سطر التدقيق مكتوب فيه policy=block');
ok(!/policy: 'warn'/.test(gate), 'مفيش مسار تحذير باقي في البوابة');
ok(/التحرك ممنوع قبل الإقرار المزدوج/.test(gate), 'رسالة المنع بتقول للسواق يعمل إيه');
ok(/CF\.gate\(cur\.code\)/.test(gate) && /need_custody_confirm/.test(gate), 'وبوابة custodyflow كمان بتقفل: الإقرار لازم من الشاشة (driver_ack)');
ok(/أكّد استلام العهدة الأول/.test(gate), 'ورسالتها بتقول له يضغط «أكدت استلام العهدة»');

console.log('\n== ٣) البوابة على النقلة اللي عليها عهدة بس');
ok(/function bothOk\(o\) \{ const s = state\(o\); return !s\.required \|\| s\.both; \}/.test(CA), 'bothOk بترجّع true لو النقلة مش محتاجة عهدة (مش بتقفل كل النقلات)');
ok(/required/.test(CA), 'الشرط مبني على required مش على وجود عهدة عمياء');
ok(/if \(!s\.client_ok && !s\.driver_ok\) return 'الطرفين'/.test(CA), 'missingSide بتقول «الطرفين» لو مفيش حد أقر، وتسمّي الناقص لو واحد أقر');

console.log('\n== ٤) البوابة مش قابلة للكسر بالتحذير القديم');
ok(!/catch \(e\) \{ \}/.test(gate), 'مفيش catch فاضي بياكل المنع (كل فشل بيتسجل في auditfail)');
ok(/ده بيقلب أمر-١٩٣\/١/.test(DRV), 'التعليق بيسجّل إن قرار ٢٨ ديسمبر قلب التحذير لمنع — التاريخ محفوظ في الكود');
ok(/custody_ack_block_move/.test(DRV), 'كل منع بيتسجل باسم واضح في التدقيق');
ok(/auditfail/.test(DRV), 'ولو التدقيق نفسه فشل، الفشل بيتسجل — المنع بيفضل منع');

console.log('\nui-020: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
