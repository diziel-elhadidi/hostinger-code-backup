'use strict';
// 2026-12-19: تاب «مهام بشرية» كان بيقول ٣٣ ويعرض صفر — الفلتر كان في المتصفح على ٥٠٠ صف محمّلة.
// الفلتر لازم يتنفّذ على السيرفر قبل الترقيم، وتاب «مولّدة» و«مراجعة» نفس الحكاية.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
let n = 0, bad = 0;
const t = (ok, m) => { n++; if (!ok) { bad++; console.log('✗ ' + m); } else console.log('  ✓ ' + m); };
const iFilter = src.indexOf("_sc0 === 'شغل' ? 'human'");
const iApply = src.indexOf('LS.applyList(rows, def');
t(iFilter > -1, 'السيرفر بيفهم scope=شغل');
t(iApply > -1 && iFilter > -1 && iFilter < iApply, 'الفلتر قبل applyList (يعني قبل الترقيم)');
t(/const _keep = rows\.filter\(\(r\) => \(isAutoCreated\(r\.created_by\)/.test(src), 'الفلتر بيستخدم نفس تصنيف العدّاد (isAutoCreated/isHumanCreated)');
t(!/rows = rows\.filter\(\(r\) => \(isAutoCreated/.test(src), 'rows مش بيتعاد إسناده (كان Assignment to constant variable → صفر صف)');
t(/'مولّدة' \? 'auto'/.test(src) && /'مراجعة' \? 'review'/.test(src), 'مولّدة ومراجعة مابينّين كمان');
t(/if \(key === 'tasks' && ui\.scope\) sp\.set\('scope'/.test(fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8')), 'الواجهة بتبعت scope مع الطلب');
console.log((bad ? '✗ ' : '✓ ') + (n - bad) + '/' + n);
process.exit(bad ? 1 : 0);
