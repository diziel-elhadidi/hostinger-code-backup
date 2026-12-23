'use strict';
// test/uj-vr-04-phone-verify-wired.test.js — UJ-VR-04 (توثيق الموبايل بكود)
// القبول: سواق جديد يقدر يطلب كود ويأكد رقمه من واجهته (قبل كده كان بياخد 403 «حسابك موقوف» دائم).
// المسارات على السيرفر: phone-verify/request · phone-verify/confirm · phone-verify/me.
// التشغيل: node test/uj-vr-04-phone-verify-wired.test.js
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

const server = read('server.js');
const appJs = read('public/app.js');
const bundles = [];
for (const d of ['public/driver', 'public/partner', 'public/client', 'app-private/app/driver', 'app-private/app/partner', 'app-private/app/client']) {
  const f = path.join(ROOT, d, 'main.dart.js');
  if (fs.existsSync(f)) bundles.push(f);
}
let bundleHits = 0;
for (const b of bundles) { try { if (fs.readFileSync(b, 'utf8').includes('phone-verify')) bundleHits++; } catch (e) { } }

ok(/phone-verify/.test(server), 'مسارات phone-verify موجودة على السيرفر', (server.match(/phone-verify/g) || []).length + ' موضع');
ok(/phone-verify\/request/.test(appJs), 'واجهة الويب بتطلب كود', (appJs.match(/phone-verify\/request/g) || []).length + ' موضع');
ok(/phone-verify\/confirm/.test(appJs), 'واجهة الويب بتأكد الكود', (appJs.match(/phone-verify\/confirm/g) || []).length + ' موضع');
ok((appJs.match(/phone-verify/g) || []).length > 0 || bundleHits > 0,
  'فيه واجهة (ويب أو تطبيق) بتنادي phone-verify', 'app.js=' + (appJs.match(/phone-verify/g) || []).length + ' · bundles=' + bundleHits + '/' + bundles.length);

console.log(`UJ-VR-04 — ${pass} ✓ / ${fail} ✗`);
process.exit(fail ? 1 : 0);
