'use strict';
// DIVERSION-OPEN-PRICE (٣٠ ديسمبر ٢٠٢٦): تطبيق العميل بقى بيقرا سعر التحويلة الجديد من diversion_open.
//   المطلوب: نفس الرقم المحسوب على السيرفر (c_amount) من غير أي حساب جديد، وnull قبل التسعير،
//   ونصيب المالك (s_amount) مايتغيّرش.
const N = require('./_named')('DIVERSION-OPEN-PRICE');
const D = N.boot();
const TD = N.req('tripdiversion');

const ins = (row) => Number(D.db.prepare("INSERT INTO op_diversions(op,old_to,new_to,km_added,c_amount,s_amount,c_cur,s_cur,status,requested_by,requested_role,requested_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
  .run(row.op, row.old_to || 'القاهرة', row.new_to || 'أسيوط', row.km_added == null ? null : row.km_added,
    row.c_amount == null ? null : row.c_amount, row.s_amount == null ? null : row.s_amount,
    row.c_cur || 'EGP', row.s_cur || 'EGP', row.status, 'qa', 'operations', D.now()).lastInsertRowid);

// ١) قبل التسعير: price = null
const id1 = ins({ op: 'OP-DV-1', status: 'بانتظار التسعير' });
const v1 = TD.view(TD.openOf('OP-DV-1'));
N.ok(v1 && v1.price === null, '١) قبل التسعير diversion_open.price = null (العميل يرجع لرسالة «السعر بيتحدد»)', v1 && v1.price);

// ٢) بعد التسعير: price = c_amount نفسه
const id2 = ins({ op: 'OP-DV-2', status: 'بانتظار الاعتماد', c_amount: 9200, s_amount: 5000, c_cur: 'EGP' });
const v2 = TD.view(TD.openOf('OP-DV-2'));
N.ok(v2 && v2.price === 9200 && v2.price === v2.c_amount, '٢) بعد التسعير price = c_amount (٩٢٠٠) — نفس رقم السيرفر مش حساب جديد', v2 && { price: v2.price, c_amount: v2.c_amount });
N.ok(v2 && v2.price_cur === 'EGP', '٣) price_cur = عملة العميل من التحويلة', v2 && v2.price_cur);

// ٤) نصيب المالك ما اتلمسش
N.ok(v2 && v2.s_amount === 5000, '٤) s_amount (نصيب المالك) زي ما هو — ٥٠٠٠ من غير أي تغيير', v2 && v2.s_amount);

// ٥) اللي بيتبعت للعميل فعلًا هو نفس الـview (portal بينادي TD.view)
N.ok(typeof TD.openOf('OP-DV-2') === 'object' && TD.view(TD.openOf('OP-DV-2')).price === 9200, '٥) مسار البوابة (openOf → view) بيرجّع نفس السعر', 'ok');
N.done();
