'use strict';
// test/ui-244-bol-bar-ops.test.js — UI-244
// العيب: قايمة «رحلات بدون بوليصة» كانت فيها كل الحالات (حتى الجديدة والملغاة)، والشريط كان للأدمن
// والتنفيذي بس رغم إن الأوبريشن هو اللي بيصدر البوليصة، وكان تالت شريط دايم فوق اللوحة.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const i = SRC.indexOf('async function bolIssueBar(opsIn) {');
const j = SRC.indexOf('function ', SRC.indexOf('} catch (e) { return h(\'div\', {}); }', i));
const fn = i > 0 ? SRC.slice(i, i + 5000) : '';
ok(fn.length > 500, 'شريط البوالص موجود', fn.length);

// الصلاحية
ok(/const canIssue = !!\(S\.meta && S\.meta\.user && \(S\.meta\.user\.is_owner \|\| \['admin', 'executive', 'ops_mgr', 'operations'\]\.includes\(role\)\)\);/.test(fn), 'الأوبريشن والمدير بيصدروا البوليصة');
ok(/if \(!canIssue\) return h\('div', \{\}\);/.test(fn), 'الشريط لسه بيتخفي عن اللي مش مسموح له');

// الفلتر
ok(/const BOL_SKIP = \['جديدة', 'ملغاة'\];/.test(fn), 'الجديدة والملغاة مستثنيين');
ok(/!have\.has\(o\.code\) && !BOL_SKIP\.includes/.test(fn), 'الفلتر بيطبق على القايمة نفسها');

// الشريط مطوي
ok(/return h\('details', \{ class: 'panel'/.test(fn), 'الشريط بقى details مطوي');
ok(/h\('summary'/.test(fn), 'فيه سطر ملخص بيفتحه');
ok(/رحلة محتاجة بوليصة/.test(fn), 'الملخص بيقول كام رحلة محتاجة بوليصة');

// مفيش حاجة اتشالت
ok(/إصدار بوليصة/.test(fn), 'زرار الإصدار لسه موجود');
ok(/bol\/issue/.test(fn) && /bol_override/.test(fn), 'مسار الإصدار والتجاوز المسجّل زي ما هو');
ok(/bol\/list/.test(fn), 'قايمة البوالص لسه بتتجاب');

console.log('\nui-244: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
