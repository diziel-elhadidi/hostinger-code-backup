'use strict';
// UJ-TAX-CLIENTS — شاشة «الضريبة لكل عميل» على عقد /api/tax/clients (السيرفر جاي من وكيل التسعير).
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const t = (l, f) => { try { f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

t('الشاشة موجودة ومتوصّلة', () => {
  ok(/async function pageTaxClients\(/.test(app), 'الدالة مش موجودة');
  ok(/\['taxclients', 'الضريبة لكل عميل'\]/.test(app), 'الشاشة مش في القايمة');
  ok(/k === 'taxclients'/.test(app), 'مفيش توجيه للشاشة');
  ok(/'taxclients', 'الضريبة لكل عميل',/.test(app), 'البطاقة مش في التقارير');
});
t('بتنادي العقد الصح بالفلاتر الأربعة', () => {
  ok(/api\('tax\/clients'/.test(app), 'مش بتنادي /api/tax/clients');
  for (const k of ["'from'", "'to'", "'cur'", "'party'"]) ok(app.indexOf(k) !== -1, 'الفلتر ' + k + ' مش موجود');
  ok(/format=csv/.test(app), 'زرار CSV مش على نفس المسار');
});
t('الأعمدة السبعة + الفوتر + التفصيل الشهري', () => {
  for (const c of ['الرقم الضريبي', 'مستندات', 'الإجمالي', 'الضريبة', 'الصافي', 'خصم وتحصيل']) ok(app.indexOf(c) !== -1, 'العمود ' + c + ' مش موجود');
  ok(/r\.months/.test(app), 'التفصيل الشهري مش مقروء');
  ok(/t\.withheld/.test(app), 'الفوتر مش بيجمع خصم وتحصيل');
});
t('٤١٣ = بانر بنص السيرفر مش رسالة عامة', () => {
  ok(/cap = e\.data\.error/.test(app), 'مش بياخد نص السيرفر');
  ok(/cap \? h\('div', \{ class: 'card err' \}, tr\(cap\)\)/.test(app), 'البانر مش معروض');
});
t('الحالة الفاضية بالنص المطلوب', () => {
  ok(/مفيش ضريبة مؤكدة على العملاء في الفترة دي/.test(app), 'النص الفاضي غلط');
});
console.log('\nuj-tax-clients: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
