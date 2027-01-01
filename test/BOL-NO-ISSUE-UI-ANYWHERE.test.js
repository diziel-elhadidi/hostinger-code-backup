'use strict';
// ============================================================================
// test/BOL-NO-ISSUE-UI-ANYWHERE.test.js — البند: BOL-NO-ISSUE-UI-ANYWHERE
//   الشرط: فيه طريق إصدار بوليصة من الشاشة فعلًا — الواجهة بتنادي POST /api/bol/issue
//   والسيرفر عنده الراوت، والنداء بيبعت كود النقلة. (مش بس راوت موجود من غير زرار)
//   node test/BOL-NO-ISSUE-UI-ANYWHERE.test.js
// ============================================================================
const N = require('./_named')('BOL-NO-ISSUE-UI-ANYWHERE');
const APP = N.read('public/app.js');
const BOL = N.read('bol.js');

// (١) الواجهة بتنادي الراوت
const calls = (APP.match(/api\(\s*['"]bol\/issue['"]/g) || []).length;
N.ok(calls >= 1, 'BOL-NO-ISSUE-UI-ANYWHERE: الواجهة بتنادي bol/issue (عدد النداءات: ' + calls + ')');

// (٢) كل نداء بيبعت op_code (مش نداء فاضي)
const withOp = (APP.match(/api\(\s*['"]bol\/issue['"]\s*,\s*\{[^}]*op_code/g) || []).length;
N.ok(withOp >= 1 && withOp === calls, 'BOL-NO-ISSUE-UI-ANYWHERE: كل نداء إصدار بيبعت op_code', withOp + '/' + calls);

// (٣) السيرفر عنده الراوت فعلًا
N.ok(/p\[1\]\s*===\s*'issue'/.test(BOL), 'BOL-NO-ISSUE-UI-ANYWHERE: راوت الإصدار موجود في bol.js');
N.ok(/BOL_ISSUE_ROLES/.test(BOL), 'BOL-NO-ISSUE-UI-ANYWHERE: الراوت محمي بأدوار الإصدار');

// (٤) منع إيجاب كاذب: النداء مش جوه تعليق
const lines = APP.split('\n').filter((l) => /bol\/issue/.test(l));
const commented = lines.filter((l) => /^\s*(\/\/|\*)/.test(l)).length;
N.ok(commented === 0, 'BOL-NO-ISSUE-UI-ANYWHERE: النداءات كود حقيقي مش تعليقات', String(commented));
N.done();
