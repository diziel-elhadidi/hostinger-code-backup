'use strict';
// test/UJ-CLIENT-09.test.js — UJ-CLIENT-09 (بند ٢٠٥)
// العميل لازم يشوف ردّه على السيارة · موافقة المالك على السعر · قبول السائق للرحلة
// كحقول ظاهرة في تعريف «النقلات» وبتوصل في /api/meta (مش مخفية ولا محسوبة على العميل).
// التشغيل: node test/UJ-CLIENT-09.test.js
const path = require('node:path');
const M = require(path.join(__dirname, '..', 'meta'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS UJ-CLIENT-09 · ' + l); } else { fail++; console.log('FAIL UJ-CLIENT-09 · ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const fld = (ent, k) => M.entities[ent].fields.find((f) => f.k === k) || null;
const visible = (ent, k) => { const f = fld(ent, k); return !!f && !f.hidden; };  // نفس فلتر /api/meta في server.js

for (const k of ['client_ok_by', 'owner_ok', 'driver_ok']) {
  ok(visible('operations', k), k + ' ظاهر في تعريف operations وبيوصل في /api/meta');
}
ok(!!(fld('operations', 'owner_ok').badge && fld('operations', 'owner_ok').badge['نعم']), 'owner_ok ليه بادج نعم/لا');
ok(!!(fld('operations', 'driver_ok').badge && fld('operations', 'driver_ok').badge['نعم']), 'driver_ok ليه بادج نعم/لا');
ok(fld('operations', 'client_ok_by').noform === true, 'client_ok_by للعرض بس (noform) — مش بيتكتب من الفورم');
const src = require('node:fs').readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok(/client_ok_by:\s*_onb/.test(src), 'بوابة العميل بتسجّل مين رد (client_ok_by) لما العميل يوافق على العربية');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
