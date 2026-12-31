'use strict';
// test/11b-ui-161-agentapp-loading.test.js — UI-161 (دفعة ١١-ب)
// العيب: agentApp كان بيستنى ٤ طلبات ورا بعض وبعدهم ٤ كمان مع إعادة ٣ مرات قبل أي عرض ⇒ صفحة فاضية ثواني
// من غير مؤشر تحميل. الإصلاح: هيكل تحميل فورًا + الطلبات المستقلة مع بعض (Promise.all) + الإعادة للدفعة بس.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const iA = SRC.indexOf('async function agentApp() {');
const iB = SRC.indexOf('AG_D = d;', iA);
ok(iA > 0 && iB > iA, 'دالة agentApp موجودة');
const body = iA > 0 ? SRC.slice(iA, iB) : '';

ok(/بنحمّل لوحة الوكيل…/.test(body), 'فيه مؤشر تحميل بيرسم قبل أي طلب');
const iLoad = body.indexOf('بنحمّل لوحة الوكيل…'), iHome = body.indexOf("await api('agent/home')");
ok(iLoad > 0 && iHome > iLoad, 'المؤشر بيرسم قبل أول طلب');
ok(/const \[flR, cdocsR, owR, L\] = await Promise\.all\(\[/.test(body), 'الطلبات المستقلة بتمشي مع بعض');
ok(!/await api\('agent\/fleet'\)/.test(body) && !/await api\('agent\/owners'\)/.test(body) && !/await api\('agent\/company-docs'\)/.test(body), 'مفيش await ورا بعض لأسطول/ملاك/مستندات');
ok(/for \(let i = 0; i < 3 && !ok0; i\+\+\)/.test(body), 'الإعادة (٣ مرات) لسه موجودة للدفعة اللي بتفشل');
ok(/linksOk \? null : h\('div', \{ class: 'asst-chk warn ag-wide' \}/.test(SRC), 'تحذير فشل التحميل وزرار «حاول تاني» لسه موجودين');

console.log('\n11b-ui-161: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
