'use strict';
// test/uj-core-03-export.test.js — UJ-CORE-03: زرار «تصدير Excel» على كل شاشة فيها جدول + الملف الشهري.
// العقد: GET /api/export/<entity>?format=xlsx|csv&month=YYYY-MM · GET /api/export/monthly?month=YYYY-MM
// الرابط بيفتح التنزيل (href) — مفيش fetch ومفيش blob.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

ok(/const EXPORT_ENTITIES = \{/.test(APP), 'خريطة الشاشات المسموح تصديرها موجودة');
for (const e of ['operations', 'offers', 'parties', 'invoices', 'ledger', 'expenses', 'trucks', 'drivers', 'claims'])
  ok(new RegExp("\\b" + e + ":\\s*'" + e + "'").test(APP), 'الكيان في الخريطة: ' + e);

ok(/function exportBar\(k\)/.test(APP), 'exportBar موجودة');
ok(/'\/api\/export\/' \+ ent \+ '\?format=xlsx&month='/.test(APP), 'رابط xlsx');
ok(/'\/api\/export\/' \+ ent \+ '\?format=csv&month='/.test(APP), 'رابط csv');
ok(/'\/api\/export\/monthly\?month='/.test(APP), 'رابط الملف الشهري الشامل');
ok(/download: ''/.test(APP), 'الروابط بتحمّل (download)');
ok(/تصدير Excel/.test(APP), 'نص الزرار «تصدير Excel»');

// الشهر المعروض: من فلتر الشاشة، وإلا الشهر الحالي
ok(/function exportMonth\(\)/.test(APP) && /u\.ledger && u\.ledger\.month/.test(APP), 'بياخد الشهر المعروض من فلتر الشاشة');
ok(/\^\[0-9\]\{4\}-\[0-9\]\{2\}\$/.test(APP), 'بنتحقق من صيغة الشهر YYYY-MM');

// مفيش JSON ولا fetch/blob في مسار التصدير
const seg = APP.slice(APP.indexOf('function exportBar(k)'), APP.indexOf('function exportBar(k)') + 1200);
ok(!/fetch\(/.test(seg) && !/blob/i.test(seg) && !/api\('/.test(seg), 'التصدير برابط مباشر — مفيش fetch/blob/JSON في النص');

// الهوك في الراوتر: بيضاف لما الشاشة فيها جدول
ok(/const bar = exportBar\(k\); if \(bar && main\.querySelector && main\.querySelector\('table'\)\) main\.insertBefore\(bar, main\.firstChild\)/.test(APP), 'شريط التصدير بيتضاف فوق الجدول في الراوتر');

console.log('\nuj-core-03: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
