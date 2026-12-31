'use strict';
// DEF-379: حالات «قيد التسعير / جاري التسعير / مرسل للعميل» معروفة في statuskeys وفي بوابة العميل —
// مش UNKNOWN_STATUS. وغير المعروف بيفضل fail-closed.
const SK = require('../statuskeys');
const G = require('../gates');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

const r = (s) => SK.resolveStatusKey(s);
ok(r('قيد التسعير').key === 'pricing' && r('قيد التسعير').known === true, '١) «قيد التسعير» ⇒ pricing ومعروفة', JSON.stringify(r('قيد التسعير')));
ok(r('جاري التسعير').key === 'pricing', '٢) «جاري التسعير» ⇒ pricing', JSON.stringify(r('جاري التسعير')));
ok(r('مرسل للعميل').key === 'sent_to_client' && r('مرسل للعميل').known === true, '٣) «مرسل للعميل» ⇒ sent_to_client', JSON.stringify(r('مرسل للعميل')));
ok(r('مسودة').key === 'draft', '٤) «مسودة» ⇒ draft', JSON.stringify(r('مسودة')));
ok(r('جديد').key === 'submitted', '٥) «جديد» ⇒ submitted', JSON.stringify(r('جديد')));

const c1 = G.clientCanCancel({ status: 'قيد التسعير' }, []);
ok(c1.ok === true && c1.code === 'OK', '٦) إلغاء طلب «قيد التسعير» مسموح مش UNKNOWN_STATUS', JSON.stringify(c1));
const c2 = G.clientCanCancel({ status: 'مرسل للعميل' }, []);
ok(c2.ok === true && c2.code === 'OK', '٧) إلغاء طلب «مرسل للعميل» مسموح', JSON.stringify(c2));
const c3 = G.clientCanCancel({ status: 'حالة-غريبة-٩٩٩' }, []);
ok(c3.ok === false && c3.code === 'UNKNOWN_STATUS', '٨) الحالة المجهولة لسه fail-closed', JSON.stringify(c3));
const c4 = G.clientCanCancel({ status: 'مقفلة مالياً' }, []);
ok(c4.ok === false && c4.code === 'ALREADY_CLOSED', '٩) المقفول ما يتلغيش', JSON.stringify(c4));
const c5 = G.clientCanCancel({ status: 'قيد التسعير' }, [{ status: 'في الطريق' }]);
ok(c5.ok === false && c5.code === 'TRIP_STARTED', '١٠) بعد بدء التنفيذ ما يتلغيش', JSON.stringify(c5));

console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
