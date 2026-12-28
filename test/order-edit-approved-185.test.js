'use strict';
// ============================================================================
// GATES-185 — القفل يبدأ من الاعتماد
//
// الورقة (٢٨ ديسمبر ٢٠٢٦): `isApprovedOrLater` — الاعتماد وما بعده (approved · assigned ·
// in_progress · delivered · closed)، وأي نص قديم معناه الاعتماد يتحوّل لمفتاح approved.
// البوابة بترفض بكود ORDER_APPROVED_LOCKED.
//
// التشغيل: node test/order-edit-approved-185.test.js
// ============================================================================
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };
let G = null; try { G = require('../gates'); } catch (e) { G = null; }
const al = (o) => (G && typeof G.isApprovedOrLater === 'function' ? G.isApprovedOrLater(o) : { approved: null });
const edit = (o, trips) => (G && typeof G.clientCanEditOrder === 'function' ? G.clientCanEditOrder(o, trips) : { ok: null, code: 'MISSING', message_ar: '' });

console.log('== GATES-185: الاعتماد وما بعده ==');
ok('GATES-185 isApprovedOrLater موجودة ومصدَّرة', !!G && typeof G.isApprovedOrLater === 'function');
for (const st of ['approved', 'assigned', 'in_progress', 'delivered', 'closed']) ok('GATES-185 المفتاح «' + st + '» = معتمد أو بعده', al({ status: st }).approved === true);
for (const st of ['draft', 'submitted', 'under_review', 'priced']) ok('GATES-185 المفتاح «' + st + '» مش معتمد', al({ status: st }).approved === false);
ok('GATES-185 نص قديم «تم الاعتماد» بيتحوّل لمفتاح approved', al({ status: 'تم الاعتماد' }).approved === true && al({ status: 'تم الاعتماد' }).key === 'approved');
ok('GATES-185 «معتمد» في خانة الاعتماد = معتمد', al({ status: 'مسودة', approval: 'معتمد' }).approved === true);
let r = edit({ status: 'معتمد' }, []);
ok('GATES-185 معتمد ⇒ ORDER_APPROVED_LOCKED', r.ok === false && r.code === 'ORDER_APPROVED_LOCKED', r);
r = edit({ status: 'مسودة', approval: 'معتمد' }, []);
ok('GATES-185 معتمد بخانة الاعتماد ⇒ مقفول', r.ok === false && r.code === 'ORDER_APPROVED_LOCKED', r);
r = edit({ status: 'مسودة' }, []);
ok('GATES-185 مسودة ⇒ التعديل متاح', r.ok === true, r);
ok('GATES-185 الرسالة بتقول ليه وإيه اللي يعمله', /معتمد/.test(edit({ status: 'معتمد' }).message_ar) && /خدمة العملاء/.test(edit({ status: 'معتمد' }).message_ar));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
