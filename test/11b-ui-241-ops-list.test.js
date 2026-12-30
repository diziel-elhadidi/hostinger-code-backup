'use strict';
// test/11b-ui-241-ops-list.test.js — UI-241 (دفعة ١١-ب)
// العيب الأصلي: «بتحمّل كل العمليات في المتصفح وتفلتر محليًا، ومفيش حالة تحميل ولا خطأ، ومفيش ترقيم صفحات».
// الكود الحالي بيقرا من السيرفر بصفحات (uiQS → page/limit/q) والإجمالي من السيرفر، والخطأ بيتسجل على الصفحة،
// وفيه ترقيم. التيست ده بيثبت السلوك الصح باسم البند + إن مؤشر التحميل بيرسم قبل أول نداء.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const iA = SRC.indexOf('async function pageEntity(main, key, openCode, navKey, rowFilter) {');
const body = SRC.slice(iA, SRC.indexOf('async function pageProjects', iA) > 0 ? SRC.indexOf('async function pageProjects', iA) : iA + 40000);
ok(iA > 0, 'pageEntity موجودة');

// ١) القراءة من السيرفر بصفحات مش كل الصفوف
ok(/const d = await api\(key \+ '\?' \+ uiQS\(per0\)\)/.test(body), 'الصفوف بتيجي من السيرفر بـ uiQS (page/limit/q)');
ok(/total: Array\.isArray\(d\) \? rr\.length : \(d\.total \|\| 0\)/.test(body), 'الإجمالي من السيرفر (مش طول الصفحة)');
ok(/uiQS\(100\)/.test(body) || /uiQS\(per0\)/.test(body), 'النداء بيبعت حد للصفحة');

// ٢) حالة خطأ على الصفحة
ok(/pageData = \{ rows: \[\], total: 0, facets: \{\}, archived: 0, err: e \}/.test(body), 'الخطأ بيتسجل على الصفحة (مش «مفيش بيانات»)');
ok(/pageData\.err \? h\('div', \{ class: 'err'/.test(body), 'الصفحة بترسم رسالة الخطأ وزرار إعادة المحاولة');

// ٣) ترقيم الصفحات
ok(/const pages = key === 'tasks' \? 1 : Math\.max\(1, Math\.ceil\(totalN \/ per\)\)/.test(body), 'عدد الصفحات محسوب من الإجمالي');
ok(/class: 'pager'/.test(body) && /ui\.page\+\+/.test(body), 'فيه شريط صفحات بزرار التالي');

// ٤) مؤشر تحميل قبل أول نداء
const iLoad = body.indexOf('بنحمّل البيانات…'), iFetch = body.indexOf('await Promise.all([refsP, loadPage()])');
ok(iLoad > 0, 'فيه مؤشر تحميل');
ok(iLoad > 0 && iFetch > iLoad, 'المؤشر بيرسم قبل تحميل الصفحة');

console.log('\n11b-ui-241: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
