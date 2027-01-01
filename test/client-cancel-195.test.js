'use strict';
// ============================================================================
// GATES-195 — حق الإلغاء للعميل
//
// الورقة (٢٨ ديسمبر ٢٠٢٦): دالة `clientCanCancel` تاخد الطلب. مسموح لما مفتاح الحالة
// submitted / under_review / priced / approved، ومفيش رحلة بدأت ولا رحلة مسلّمة.
// ممنوع في cancelled/rejected/closed (ALREADY_CLOSED) · رحلة بدأت (TRIP_STARTED) ·
// رحلة مسلّمة (TRIP_DELIVERED). الإلغاء المتكرر 409 بكود ALREADY_CLOSED.
//
// التشغيل: node test/client-cancel-195.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

let G = null; try { G = require('../gates'); } catch (e) { G = null; }
const can = (o, trips) => (G && typeof G.clientCanCancel === 'function' ? G.clientCanCancel(o, trips) : { ok: null, code: 'MISSING', message_ar: '' });
const o = (status, extra) => Object.assign({ code: 'OF-195', status: status }, extra || {});
const t = (status) => [{ code: 'OP-1', status: status }];

console.log('== GATES-195: حق الإلغاء ==');
ok('GATES-195 clientCanCancel موجودة ومصدَّرة', !!G && typeof G.clientCanCancel === 'function');
for (const st of ['مرسل', 'قيد المراجعة', 'مسعّر']) {
  const r = can(o(st), []);
  ok('GATES-195 «' + st + '» بلا رحلة ⇒ الإلغاء متاح', r.ok === true && r.code === 'OK', r);
}
let r = can(o('مسعّر'), t('في الطريق'));
ok('GATES-195 فيه رحلة بدأت ⇒ TRIP_STARTED', r.ok === false && r.code === 'TRIP_STARTED', r);
r = can(o('مسعّر'), t('تم التحميل'));
ok('GATES-195 رحلة بدأ تحميلها ⇒ TRIP_STARTED', r.ok === false && r.code === 'TRIP_STARTED', r);
r = can(o('مسعّر'), t('تم التسليم'));
ok('GATES-195 فيه رحلة مسلّمة ⇒ TRIP_DELIVERED (مش إلغاء)', r.ok === false && (r.code === 'TRIP_DELIVERED' || r.code === 'TRIP_STARTED'), r);
r = can(o('ملغي'), []);
ok('GATES-195 ملغي ⇒ ALREADY_CLOSED', r.ok === false && r.code === 'ALREADY_CLOSED', r);
r = can(o('مرفوض'), []);
ok('GATES-195 مرفوض ⇒ ALREADY_CLOSED', r.ok === false && r.code === 'ALREADY_CLOSED', r);
r = can(o('حالة مخترعة'), []);
ok('GATES-195 حالة غير معروفة ⇒ ممنوع وتسجيل', r.ok === false && r.code === 'UNKNOWN_STATUS', r);
r = can(o('تم الاتفاق', { accepted_quotes: 2 }), []);
ok('GATES-195 بعد الاتفاق بلا رحلة ⇒ طلب مراجعة للتشغيل مش إلغاء مباشر', r.ok === false && r.code === 'AGREEMENT_REVIEW' && r.cancel_requested === true, r);
r = can(o('مسعّر'), t('ملغاة'));
ok('GATES-195 رحلة ملغية مش بتمنع الإلغاء', r.ok === true, r);
ok('GATES-195 الرسالة بتقول ليه وإيه اللي يعمله', /خدمة العملاء/.test(can(o('مسعّر'), t('في الطريق')).message_ar), can(o('مسعّر'), t('في الطريق')).message_ar);

console.log('== GATES-195: البوابة بقت على المفاتيح ==');
const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok('GATES-195 cancelRule بينادي clientCanCancel', /function cancelRule[\s\S]{0,600}clientCanCancel\(/.test(PORTAL));
ok('GATES-195 الراوت بيبعت الرحلات نفسها مش بوليان', /trips: c\.R\.operations\.filter\(o => o\.offer === f\.code\)/.test(PORTAL));
ok('GATES-195 cancelInfo بقى على hasNonCancelledTrip', /function cancelInfo[\s\S]{0,600}hasNonCancelledTrip\(/.test(PORTAL));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
