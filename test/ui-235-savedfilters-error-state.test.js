'use strict';
// test/ui-235-savedfilters-error-state.test.js — UI-235
// العيب: لو تحميل الفلاتر المحفوظة فشل، الكود كان بيحط قايمة فاضية في السكوت
// فبتظهر «لا توجد فلاتر محفوظة» حتى لو المستخدم عنده فلاتر. المطلوب: حالة فشل صريحة وزرار إعادة.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf('function savedFiltersCtl() {');
const j = SRC.indexOf('const saveF = (share)', i);
const fn = i > 0 && j > i ? SRC.slice(i, j) : '';
ok(fn.length > 200, 'دالة الفلاتر المحفوظة موجودة');
ok(!/catch \{ list\[key2\] = \[\]; \}/.test(fn), 'الفشل مابقاش بيتحول لقايمة فاضية في السكوت');
ok(/savedFErr|sfErr|savedFErr\[/.test(fn) || /خطأ|تعذّر|تعذر/.test(fn), 'فيه حالة خطأ ظاهرة');
ok(/إعادة|حاول مرة أخرى|مرة أخرى/.test(fn), 'فيه زرار إعادة للمحاولة');   // ١ يناير ٢٠٢٧: نص الزرار اتحوّل من «حاول تاني» لـ«حاول مرة أخرى» (تحويل الفصحى — instinct/msa-0101)
console.log('\nui-235: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
