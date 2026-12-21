'use strict';
// test/uj-380-moneyroles.test.js — بند ٣٨٠: دور «مراجع» — يقرأ كل الماليات، وممنوع من الكتابة.
//   node test/uj-380-moneyroles.test.js
require('./_harness').prepare('moneyroles380');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const MR = require('../moneyroles');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const rev = { username: 'rev-test', role: 'reviewer', name: 'مراجع' };

// --- ١) القراءة مسموحة على الستة كيانات مالية ---
for (const e of MR.MONEY_ENTITIES) ok(MR.reviewerSee(e, rev) === true, 'المراجع يقرأ ' + e);
ok(MR.MONEY_ENTITIES.length >= 6, 'الستة كيانات المالية معرّفة', MR.MONEY_ENTITIES);

// --- ٢) الكتابة ممنوعة في السيرفر ---
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/reviewer_money_write_denied/.test(SRV), 'server.js بيسجل ويمنع كتابة المراجع على الماليات');
ok(/if \(_revMoney && method !== 'GET'\)/.test(SRV), 'المنع على غير GET بس (القراءة تعدي)');
ok(/throw forbid\('حساب المراجع المستقل: قراءة الماليات مسموحة، والكتابة ممنوعة'\)/.test(SRV), 'رسالة المنع واضحة');
ok(!/حساب المراجع المستقل ليس لديه وصول إلى الكيانات المالية/.test(SRV), 'منع القراءة القديم اتشال');
ok(/if \(!def\.read\.includes\(u\.role\) && !_revMoney\)/.test(SRV), 'المراجع بيعدي فحص قراءة الكيان');
ok(/if \(method !== 'GET' && !\(def\.create \|\| \[\]\)\.includes\(u\.role\)/.test(SRV), 'قوايم create/update لسه هي اللي بتمنع الكتابة (مفيش استثناء للمراجع)');

// --- ٣) الكيانات غير المالية زي ما هي ---
ok(MR.reviewerSee('trucks', rev) === true, 'المراجع بيقرأ الكيانات العادية');
ok(MR.blocksReviewer('ledger') === true && MR.blocksReviewer('trucks') === false, 'blocksReviewer بتفرّق بين المالي والعادي');

console.log(fails ? '\nFAILED uj-380-moneyroles — ' + fails + '/' + checks : '\nOK uj-380-moneyroles — ' + checks + '/' + checks + ' فحص: المراجع يقرأ كل الماليات وممنوع من الكتابة');
process.exit(fails ? 1 : 0);
