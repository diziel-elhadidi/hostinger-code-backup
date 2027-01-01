'use strict';
// ============================================================================
// test/INTERNATIONAL-FIELDS-PRESENT.test.js — ١ يناير ٢٠٢٧
//   طلب دولي كامل اترفض: «You must complete: Country, Customs port» — والحقلين
//   مش موجودين في أي خطوة. السبب: intlBox بيتبني في secTruck (خطوة ٣، مكان اختيار
//   «دولي») وبعدين سطر stepType.append(secAppt, intlBox) **بينقله** لخطوة ١.
//   والمعالج بيركّب الخطوة النشطة بس ⇒ اختيار «دولي» في خطوة ٣ والحقول مش في الصفحة.
//   التشغيل: node test/INTERNATIONAL-FIELDS-PRESENT.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 240) : ''))); };

const box = (src.match(/const intlBox = h\('div'[\s\S]*?\);/) || [''])[0];
t('١) intlBox موجود', !!box);
t('٢) فيه الدولة باسم السيرفر', /fld\('country'/.test(box));
t('٣) فيه المنفذ الجمركي باسم السيرفر', /fld\('customs_port'/.test(box));
t('٤) فيه الحامل الجمركي', /fld\('customs_bearer'/.test(box));

t('٥) intlBox مركّب في secTruck (مكان اختيار «دولي»)', /const secTruck = h\('div', \{\}, secPlace, intlBox,/.test(src));
t('٦) مش بيتنقل لخطوة ١', !/stepType\.append\([^)]*intlBox/.test(src));
t('٧) secTruck أبناؤه بينتقلوا لخطوة ٣', /\[\.\.\.secTruck\.children\]\.forEach\(\(n\) => stepGoods\.append\(n\)\)/.test(src));
t('٨) الظهور مربوط بتغيير نوع النقل', /const syncIntl = \(\) => \{ intlBox\.style\.display = \/دولي\|دولى\|international\/i\.test/.test(src));
t('٩) الإظهار بيتنادى عند التغيير', /tt\.addEventListener\('change', syncIntl\)/.test(src) && /tt\.addEventListener\('input', syncIntl\)/.test(src));
t('١٠) التحقق بيطلب الدولة والمنفذ للدولي', /miss\.push\('الدولة'\)/.test(src) && /miss\.push\('المنفذ الجمركي'\)/.test(src));
t('١١) مفيش اسم حقل مخترع (نفس أسماء السيرفر)', /'country'/.test(src) && /'customs_port'/.test(src) && /'customs_bearer'/.test(src));

console.log('\nINTERNATIONAL-FIELDS-PRESENT: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
