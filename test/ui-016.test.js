'use strict';
// test/ui-016.test.js — UI-016
// العيب: زرار «بلّغ عن عطل أو حادث» كان بينادي driver/incident والمشرو ع مش موجود ⇒ 404 والسواق فاكر البلاغ اتبعت.
const fs = require('node:fs'), path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const DRV = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

ok(!/api\('driver\/incident'/.test(APP), 'الواجهة مبقتش تنادي driver/incident');
const i = APP.indexOf("'بلّغ عن عطل أو حادث'");
const handler = APP.slice(Math.max(0, i - 1200), i);
ok(/api\('driver\/sos'/.test(handler), 'الزرار بينادي driver/sos');
ok(/reason: why/.test(handler), 'نص البلاغ بيتبعت للسيرفر');
ok(/drvGeo\(\)/.test(handler), 'الموقع بيتبعت مع البلاغ');
ok(/p\[1\] === 'sos' && method === 'POST'/.test(DRV), 'driver/sos موجود على السيرفر');
ok(/حادث مفتوح/.test(DRV), 'driver/sos بيفتح حادث ويبلّغ التشغيل (زي ما البند طلب)');

console.log('\nui-016: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
