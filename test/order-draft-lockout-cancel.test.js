'use strict';
// ITEM: ORDER-DRAFT-LOCKOUT
// test/order-draft-lockout-cancel.test.js — المسودة تتلغي في أي وقت.
// العيب الأصلي: POST /api/portal/requests/:code/cancel على مسودة بيرد
// «حالة الطلب غير معروفة — الطلب موقوف للمراجعة» والمسودة بتفضل مسودة،
// لأن 'draft' مكانش في CANCELABLE_KEYS وكان في شرط نافذة السماح الزمنية.
const fs = require('node:fs'), path = require('node:path');
const G = require('../gates');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const d1 = G.clientCanCancel({ status: 'مسودة' }, []);
ok(d1.ok === true, 'المسودة قابلة للإلغاء (status=مسودة)', d1);
const d2 = G.clientCanCancel({ status: 'draft' }, []);
ok(d2.ok === true, 'المسودة قابلة للإلغاء (status=draft)', d2);
const late = G.clientCanCancel({ status: 'تم الاتفاق' }, []);
ok(late.ok === false && late.cancel_requested === true, '«تم الاتفاق» لسه بيروح طلب إلغاء للتشغيل (مش اتغير)', late);

const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok(/resolveStatusKey\(x\.status\)\.key === 'draft'\) return \{ ok: true, left_ms: 0/.test(SRC),
  'cancelRule بتتخطى نافذة السماح للمسودة');

console.log('\norder-draft-lockout-cancel: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
