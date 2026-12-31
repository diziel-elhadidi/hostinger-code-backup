'use strict';
// test/uj-close-05-settle-ok-wired.test.js — UJ-CLOSE-05 (موافقة العميل على الإقفال)
// القبول: العميل يقدر يوافق على التسوية من واجهته. المسار موجود في portal.js،
// والواجهة لازم تناديه — غير كده الموافقة مستحيلة والتسوية واقفة.
// التشغيل: node test/uj-close-05-settle-ok-wired.test.js
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

const portal = read('portal.js');
const appJs = read('public/app.js');

ok(/settle-ok/.test(portal), 'المسار shipments/:code/settle-ok موجود في portal.js', (portal.match(/settle-ok/g) || []).length + ' موضع');
ok(/settle-ok/.test(appJs), 'واجهة العميل بتنادي settle-ok', (appJs.match(/settle-ok/g) || []).length + ' موضع في public/app.js');
ok(/settle-ok[\s\S]{0,120}?ok:\s*(true|ok)/.test(appJs) || /body:\s*ok\s*\?/.test(appJs),
  'الواجهة بتبعت قرار الموافقة (ok:true/false) مش نداء فاضي', (appJs.match(/settle-ok[^\n]{0,120}/) || [''])[0].slice(0, 160));

console.log(`UJ-CLOSE-05 — ${pass} ✓ / ${fail} ✗`);
process.exit(fail ? 1 : 0);
