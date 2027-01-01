'use strict';
// ============================================================================
// GATES-184 — التعديل مسموح قبل الاعتماد بس
//
// الورقة (٢٨ ديسمبر ٢٠٢٦): `clientCanEditOrder` — مسموح لمسودة / مُرسَل / قيد المراجعة،
// وممنوع من الاعتماد وما بعده (١٨٥)، وممنوع لو فيه رحلة (١٩٤/١٨٣) أو الرحلة بدأت (١٩٧).
// «مُسعَّر بانتظار الموافقة» معلّقة على قرار محمد (سؤال ١) ⇒ البوابة ترفضها بكود PENDING_PRICED.
//
// التشغيل: node test/order-edit-184.test.js
// ============================================================================
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };
let G = null; try { G = require('../gates'); } catch (e) { G = null; }
const edit = (o, trips) => (G && typeof G.clientCanEditOrder === 'function' ? G.clientCanEditOrder(o, trips) : { ok: null, code: 'MISSING', message_ar: '' });

console.log('== GATES-184: سلم التعديل ==');
ok('GATES-184 clientCanEditOrder موجودة ومصدَّرة', !!G && typeof G.clientCanEditOrder === 'function');
for (const st of ['مسودة', 'مرسل', 'قيد المراجعة']) {
  const r = edit({ status: st }, []);
  ok('GATES-184 «' + st + '» ⇒ التعديل متاح', r.ok === true && r.code === 'OK', r);
}
let r = edit({ status: 'مسعّر' }, []);
ok('GATES-184 مُسعَّر ⇒ PENDING_PRICED (مستني قرار محمد)', r.ok === false && r.code === 'PENDING_PRICED', r);
r = edit({ status: 'معتمد' }, []);
ok('GATES-184 معتمد ⇒ مقفول (١٨٥)', r.ok === false && r.code === 'ORDER_APPROVED_LOCKED', r);
r = edit({ status: 'ملغي' }, []);
ok('GATES-184 ملغي ⇒ مفيش تعديل', r.ok === false, r);
r = edit({ status: 'مرفوض' }, []);
ok('GATES-184 مرفوض ⇒ مفيش تعديل', r.ok === false, r);
r = edit({ status: 'حالة مخترعة' }, []);
ok('GATES-184 حالة غير معروفة ⇒ ممنوع وتسجيل', r.ok === false && r.code === 'UNKNOWN_STATUS', r);
r = edit({ status: 'مسودة' }, [{ status: 'جاري التنفيذ' }]);
ok('GATES-184 مسودة لكن فيه رحلة ⇒ مقفول', r.ok === false && r.code === 'ORDER_LOCKED_BY_TRIP', r);
r = edit({ status: 'مسودة' }, [{ status: 'ملغاة' }]);
ok('GATES-184 الرحلة الوحيدة ملغية ⇒ يعدّي', r.ok === true, r);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
