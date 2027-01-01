'use strict';
// ============================================================================
// test/def-001-batch2-entity-screens.test.js — DEF-001 الدفعة التانية (٣١ ديسمبر ٢٠٢٦)
// transport_plans · driver_moves · partner_distributions: مغذّيين لمسارات شغالة وبلا شاشة.
// القاعدة: الشاشة من نفس المصدر (meta + pageEntity)، مفيش جدول ولا مصدر موازي.
//   node test/def-001-batch2-entity-screens.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const M = require(path.join(ROOT, 'meta'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const KEYS = ['transport_plans', 'driver_moves', 'partner_distributions'];

for (const k of KEYS) {
  ok(!!(M.entities || {})[k], '١) ' + k + ' معرّف في meta');
  ok((((M.entities || {})[k] || {}).fields || []).length > 3, '١) ' + k + ' له حقول معرّفة');
  ok(new RegExp("k === '" + k + "' && S\\.meta\\.entities\\." + k + "\\) await pageEntity\\(main, '" + k + "'\\)").test(APP), '٢) ' + k + ' على pageEntity');
  ok(APP.indexOf("'" + k + "'") >= 0, '٣) ' + k + ' موجود في القائمة');
}
ok(/'mapplan', 'transport_plans'/.test(APP), '٣) transport_plans في مجموعة التشغيل');
ok(/'drivers', 'driver_moves'/.test(APP), '٣) driver_moves في مجموعة الملاك والأسطول');
ok(/'partnerfund', 'partner_distributions'/.test(APP), '٣) partner_distributions في مجموعة الحوكمة والشركاء');
ok(/NAV\.push\(\['transport_plans', 'خطط النقل'\], \['driver_moves', 'حركات السواق'\], \['partner_distributions', 'توزيعات الشركاء'\]\)/.test(APP), '٣) اللابل العربي للثلاثة');
ok(!/function pageTransportPlans|function pageDriverMoves|function pagePartnerDistributions/.test(APP), '٤) مفيش شاشة مكتوبة بالإيد');
ok(/S\.meta\.entities\[entKey\]/.test(APP) || /S\.meta\.entities\[key\]/.test(APP), '٤) الشاشة العامة بتقرا تعريف meta');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
