'use strict';
// UJ-CLOSE-05-1 — 2026-12-22 · اللي العميل بيشوفه وقت الإقفال — بنود وفرق ومستندات
// قبل كده كان بيشوف «تم التسليم» وبس. دلوقتي فيه شاشة موافقة إقفال كاملة.
// التيست بيقرا المصدر نفسه: بيفشل على الكود القديم وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const portal = read('portal.js'), app = read('public/app.js');

// ١) السيرفر بيبعت للعميل بنود الإقفال + الفرق + المستندات + الحالة
const i = portal.indexOf('UJ-CLOSE-05 + UJ-CLOSE-05-1');
// ٢٢ ديسمبر ٢٠٢٦ (أمر main): البلوك كبر بعد UJ-CLOSE-05-1-FACTS (pod/owner/is_due/state_code)،
// فالنافذة الثابتة ١٨٠٠ حرف بقت بتقطع قبل diff/docs/state. النافذة أدوات قياس مش مواصفة — كبّرناها.
const blk = i < 0 ? '' : portal.slice(i, i + 4200);
ok(blk.length > 400, 'portal: بلوك موافقة الإقفال موجود في تفاصيل النقلة');
['need:', 'items:', 'diff:', 'docs:', 'state:'].forEach((k) => ok(blk.indexOf(k) > 0, 'close payload فيه ' + k.replace(':', '')));
ok(blk.indexOf("'مقفولة بموافقة العميل'") > 0, 'close: حالة «مقفولة بموافقة العميل»');
ok(blk.indexOf('client_price') > 0 && blk.indexOf('delta') > 0, 'close: الفرق محسوب من المتفق والمستحق النهائي');

// ٢) الواجهة بترسم الشاشة دي بدل ما تسيب «تم التسليم» لوحده
ok(app.indexOf('function closeBox(s)') > 0, 'app: closeBox موجودة');
ok(app.indexOf('closeBox(s) : null') > 0, 'app: closeBox مركّبة في شاشة الرحلة');
ok(app.indexOf("h('h4', {}, 'إقفال الرحلة'") > 0, 'app: عنوان «إقفال الرحلة»');
ok(app.indexOf("'المستندات'") > 0 && app.indexOf("'الفرق'") > 0, 'app: المستندات والفرق معروضين');

console.log(fail ? ('FAILED ' + fail) : 'PASS');
process.exit(fail ? 1 : 0);
