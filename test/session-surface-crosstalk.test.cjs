'use strict';
// SESSION-SURFACE-CROSSTALK — خلط جلسات بين الستاف والبوابة في نفس المتصفح.
// العيب: server.js:199 كان بيدّي csid (البوابة) الأولوية على sid (الستاف) دايمًا،
//   فبعد دخول سواق في نفس المتصفح، طلبات الموظف كانت بتاخد جلسة السواق (/api/meta بيرجّع حساب السواق · شاشات ٤٠٣).
// القاعدة الجديدة: السطح من المسار — مسار بوابة ⇒ جلسة بوابة · مسار ستاف ⇒ جلسة ستاف · ومفيش قفل لو التانية بس موجودة.
const SP = require('../sessionpick');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const EXT = ['applicant', 'portal', 'driver', 'agent'];
const isExt = (u) => EXT.includes(String(u && u.role));
const staff = { role: 'operations', username: 'staff1', token: 'S' };
const drv = { role: 'driver', username: 'drv1', token: 'D' };
const cli = { role: 'portal', username: 'cli1', token: 'C' };

// ١) سطح الستاف
ok(SP.surfaceOf('/api/meta') === 'staff', 'meta = سطح ستاف');
ok(SP.surfaceOf('/api/operations?x=1') === 'staff', 'operations = سطح ستاف');
ok(SP.surfaceOf('/api/portal/home') === 'portal', 'portal = سطح بوابة');
ok(SP.surfaceOf('/api/driver/status') === 'portal', 'driver = سطح بوابة');
ok(SP.surfaceOf('/api/party-docs') === 'portal', 'party-docs = سطح بوابة');

// ٢) العيب: الاتنين في نفس المتصفح ⇒ كل مسار ياخد دوره
ok(SP.pick(staff, drv, '/api/meta', isExt) === staff, 'طلب ستاف بعد دخول سواق ⇒ جلسة الستاف (كان بيرجّع السواق)');
ok(SP.pick(staff, drv, '/api/portal/home', isExt) === drv, 'طلب بوابة ⇒ جلسة السواق');
ok(SP.pick(staff, cli, '/api/documents', isExt) === staff, 'ستاف + عميل: مسار المستودع ⇒ الستاف');
ok(SP.pick(staff, cli, '/api/me/onboarding', isExt) === cli, 'ستاف + عميل: مسار التسجيل ⇒ العميل');

// ٣) مفيش قفل: لو جلسة واحدة بس موجودة بترجع للاتنين (سلوك ما قبل الإصلاح)
ok(SP.pick(staff, null, '/api/portal/home', isExt) === staff, 'ستاف بس على مسار بوابة ⇒ الستاف (مش قفل)');
ok(SP.pick(null, drv, '/api/meta', isExt) === drv, 'سواق بس على مسار ستاف ⇒ السواق (وبعده الحارس يرد ٤٠٣)');
ok(SP.pick(null, null, '/api/meta', isExt) === null, 'مفيش جلسات ⇒ null');

// ٤) الاتجاهين مفيش تسريب هوية: كل اتجاه بيرجّع صاحبه
ok(SP.pick(staff, drv, '/api/meta', isExt).username === 'staff1', 'مفيش تسريب هوية السواق لطلب الستاف');
ok(SP.pick(staff, drv, '/api/driver/status', isExt).username === 'drv1', 'مفيش تسريب هوية الستاف لطلب السواق');

// ٥) دور ستاف على كوكي البوابة (حالة حد خلط) — السطح بيحكم
ok(SP.pick(staff, { role: 'admin', username: 'adm' }, '/api/meta', isExt) === staff, 'admin على csid مايغلبش ستاف على مسار ستاف');

console.log((fail ? 'FAIL ' : 'ALL PASS — ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
