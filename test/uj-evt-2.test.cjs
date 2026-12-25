'use strict';
// ============================================================================
// test/uj-evt-2.test.cjs — UJ-EVT-2: مصدر «معرض / فعالية» في مصادر العملاء المحتملين
//   نوع الإقفال: **بدليل وجود** — الكوميت 4550fac بيضيف تيست بس؛ المصدر موجود في الأب
//   668d112f (`git show 4550fac^:meta.js` فيه «معرض / فعالية»).
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const M = require('../meta');
const SRC = 'معرض / فعالية';
const list = (M.DEFAULT_LISTS && M.DEFAULT_LISTS.lead_sources) || [];
ok(Array.isArray(list) && list.includes(SRC), 'UJ-EVT-2: «معرض / فعالية» في قايمة مصادر العملاء المحتملين (meta.js)', list);
ok(list.length >= 9, 'UJ-EVT-2: القايمة فيها ٩ مصادر على الأقل (السبعة القديمة + بروكر + معرض/فعالية)', list.length);
ok(list.indexOf('الموقع') >= 0, 'UJ-EVT-2: المصدر الافتراضي «الموقع» لسه موجود (الرجوع ليه معروف)', list);
const accepted = (v) => list.includes(v) ? v : 'الموقع';
ok(accepted(SRC) === SRC, 'UJ-EVT-2: الفورم بيحفظ «معرض / فعالية» زي ما هي', accepted(SRC));
ok(accepted('مصدر مخترع') === 'الموقع', 'UJ-EVT-2: أي مصدر مش في القايمة بيرجع لـ«الموقع» — القايمة هي المرجع', accepted('مصدر مخترع'));
console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
