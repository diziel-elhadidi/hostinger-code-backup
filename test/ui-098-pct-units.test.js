'use strict';
// ============================================================================
// test/ui-098-pct-units.test.js — بند UI-098
// «وحدات مختلطة في نفس الشاشة: الضريبة والخصم بكسر عشري (0.14 = 14%) والعمولة والمصاريف
//  الإدارية بنسبة %، وده بيسهّل إدخال 14 مكان 0.14. مفيش تأكيد يبيّن القديم والجديد».
//
// القاعدة (قرار main ٢٥ ديسمبر): كسر في التخزين · نسبة في العرض · تحويل صريح في الإدخال.
//   node test/ui-098-pct-units.test.js
// ============================================================================
const P = require('../pct');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

// ---------- العرض: كسر → نسبة ----------
ok(P.pctText(0.14) === '14٪', '(عرض) 0.14 بتظهر 14٪', P.pctText(0.14));
ok(P.pctText(0.035, 1) === '3.5٪', '(عرض) 0.035 بتظهر 3.5٪', P.pctText(0.035, 1));
ok(P.pctText(0) === '0٪', '(عرض) صفر بتظهر 0٪', P.pctText(0));
ok(P.pctText(null) === '—' && P.pctText('') === '—', '(عرض) الفاضي بيظهر شرطة مش صفر');
ok(P.pctText(1) === '100٪', '(عرض) 1 بتظهر 100٪', P.pctText(1));

// ---------- الإدخال: نسبة → كسر ----------
let r = P.parsePctInput('14');
ok(r.ok && r.value === 0.14, '(إدخال) «14» بتتخزن 0.14', r);
ok(/14٪ = 0\.14/.test(String(r.note)), '(إدخال) والنص بيبيّن 14٪ = 0.14 قبل الحفظ', r.note);
r = P.parsePctInput('14%');
ok(r.ok && r.value === 0.14, '(إدخال) «14%» زيها', r);
r = P.parsePctInput('3.5');
ok(r.ok && r.value === 0.035, '(إدخال) «3.5» بتتخزن 0.035', r);
r = P.parsePctInput('');
ok(r.ok && r.value === null, '(إدخال) الفاضي = مفيش قيمة', r);
r = P.parsePctInput('140');
ok(!r.ok && r.code === 'PCT_TOO_BIG', '(إدخال) «140» مرفوضة — مفيش قبول صامت', r);
r = P.parsePctInput('abc');
ok(!r.ok && r.code === 'PCT_NOT_NUMBER', '(إدخال) النص مش رقم ⇒ مرفوض', r);
r = P.parsePctInput('-5');
ok(!r.ok && r.code === 'PCT_NEGATIVE', '(إدخال) السالب مرفوض', r);

// ---------- اتجاهين: عرض ← إدخال ----------
const shown = P.pctText(0.14);                 // '14٪'
const back = P.parsePctInput(shown);           // 0.14
ok(back.ok && Math.abs(back.value - 0.14) < 1e-9, '(اتجاهين) 0.14 → «14٪» → 0.14 من غير فقد', back);

console.log('\nUI-098: ' + (fails ? 'FAILED: ' + fails : 'ALL PASS'));
process.exit(fails ? 1 : 0);
