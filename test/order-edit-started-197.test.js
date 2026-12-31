'use strict';
// ============================================================================
// GATES-197 — منع التعديل بعد بداية الرحلة
//
// الورقة (٢٨ ديسمبر ٢٠٢٦): `hasStartedTrip` — بدأت يعني عدّت مرحلة البداية (بدأ التحميل أو التحرك).
// تقفل التعديل على كل الأدوار، حتى الحقول الآمنة. رحلة مسندة لم تبدأ = ١٩٤/١٨٣ يقرروا.
//
// التشغيل: node test/order-edit-started-197.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };
let G = null; try { G = require('../gates'); } catch (e) { G = null; }
const started = (trips) => (G && typeof G.hasStartedTrip === 'function' ? G.hasStartedTrip(trips) : null);
const edit = (o, trips) => (G && typeof G.clientCanEditOrder === 'function' ? G.clientCanEditOrder(o, trips) : { ok: null, code: 'MISSING', message_ar: '' });
const t = (status) => [{ code: 'OP-1', status: status }];

console.log('== GATES-197: بداية الرحلة ==');
ok('GATES-197 hasStartedTrip موجودة ومصدَّرة', !!G && typeof G.hasStartedTrip === 'function');
ok('GATES-197 مفيش رحلات ⇒ مش بدأت', started([]) === false);
ok('GATES-197 مسندة ولم تبدأ ⇒ مش بدأت', started(t('جاري التنفيذ')) === false);
ok('GATES-197 بدأ التحميل ⇒ بدأت', started(t('تم التحميل')) === true);
ok('GATES-197 في الطريق ⇒ بدأت', started(t('في الطريق')) === true);
ok('GATES-197 مسلّمة ⇒ بدأت', started(t('تم التسليم')) === true);
ok('GATES-197 ملغية ⇒ مش بدأت', started(t('ملغاة')) === false);
ok('GATES-197 حالة غير معروفة ⇒ بدأت (فشل مغلق)', started(t('حالة مخترعة')) === true);
let r = edit({ status: 'مسودة' }, t('في الطريق'));
ok('GATES-197 التعديل مقفول بعد البداية بكود TRIP_STARTED', r.ok === false && r.code === 'TRIP_STARTED', r);
ok('GATES-197 الرسالة بتقول ليه وإيه اللي يعمله', /الرحلة بدأت/.test(r.message_ar) && /خدمة العملاء/.test(r.message_ar), r.message_ar);
const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok('GATES-197 الراوت بيقفل حتى الحقول الآمنة بعد البداية', /_ED\.code === 'TRIP_STARTED' \|\| _ED\.code === 'ORDER_LOCKED_BY_TRIP'\) throw bad\(_ED\.message_ar\);/.test(PORTAL));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
