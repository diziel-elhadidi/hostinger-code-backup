'use strict';
// ============================================================================
// BOL-NO-ISSUE-UI-ANYWHERE — البند: «مفيش شاشة بتصدر بوليصة في أي مكان».
//   الدليل: شريط إصدار فوق شاشة العمليات في الواجهة، بينادي POST /api/bol/issue الحقيقي،
//   والراوت موجود في bol.js وموصول بالسيرفر. وسلوك الراوت نفسه مُثبت في uj-load-21-issue (23/0).
//   node test/BOL-NO-ISSUE-UI-ANYWHERE.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const BOL = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// ١) الواجهة: شريط إصدار البوليصة فوق شاشة العمليات
ok(/function bolIssueBar\(/.test(APP), 'في الواجهة دالة شريط إصدار البوليصة (bolIssueBar)');
ok(/main\.prepend\(await bolIssueBar\(/.test(APP), 'الشريط بيتركّب على شاشة العمليات نفسها');
const bar = APP.slice(APP.indexOf('async function bolIssueBar('), APP.indexOf('async function pageOpsBoard('));
ok(bar.indexOf("api('bol/issue'") > 0, 'الشريط بينادي POST /api/bol/issue الحقيقي');
// ٢) الإصدار من صفحة النقلة كمان (مش شريط لوحده)
ok(APP.indexOf("api('bol/gate?op=") > 0 && APP.indexOf("api('bol/issue'") > 0, 'صفحة النقلة بتقرا بوابة الطباعة قبل الإصدار');
// ٣) الراوت على السيرفر
ok(/p\[1\] === 'issue'/.test(BOL), 'راوت الإصدار موجود في bol.js');
ok(/p\[0\] === 'bol' \? EXT_BOL/.test(SRV), 'راوتر bol موصول في السيرفر (p[0]=bol ⇒ EXT_BOL)');
// ٤) البوابة قبل الكتابة (مفيش إصدار من غير فحص شروط)
{
  const blk = BOL.slice(BOL.indexOf("p[1] === 'issue'"), BOL.indexOf("p[1] === 'issue'") + 8000);
  ok(blk.indexOf('gateReasons(snap') > 0 && blk.indexOf('gateReasons(snap') < blk.indexOf('issue({ opCode'), 'شروط الطباعة بتتفحص قبل الإصدار نفسه');
}
ok(/BOL_ISSUE_ROLES\.includes\(u\.role\)/.test(BOL), 'الإصدار محصور بأدوار محددة (مش أي حساب)');

console.log('\nBOL-NO-ISSUE-UI-ANYWHERE: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
