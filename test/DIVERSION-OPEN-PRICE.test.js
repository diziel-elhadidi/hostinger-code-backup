'use strict';
// DIVERSION-OPEN-PRICE (٣٠ ديسمبر ٢٠٢٦ — محمد): التحويلات بقت قايمة على الرحلة، كل تحويلة بسعرها وموافقتها لوحدها.
//   المطلوب: كل عنصر فيه id · from · to · price · price_cur · status · السعر = c_amount بالظبط (مش حساب جديد)،
//   null قبل التسعير، والموافقة على تحويلة ما بتغطيش التانية، وs_amount (نصيب المالك) مايتغيّرش.
const N = require('./_named')('DIVERSION-OPEN-PRICE');
const D = N.boot();
const TD = N.req('tripdiversion');

const ins = (row) => Number(D.db.prepare("INSERT INTO op_diversions(op,old_to,new_to,km_added,c_amount,s_amount,c_cur,s_cur,status,requested_by,requested_role,requested_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
  .run(row.op, row.old_to || 'القاهرة', row.new_to, row.km_added == null ? null : row.km_added,
    row.c_amount == null ? null : row.c_amount, row.s_amount == null ? null : row.s_amount,
    row.c_cur || 'EGP', row.s_cur || 'EGP', row.status, 'qa', 'operations', D.now()).lastInsertRowid);

// تحويلتين على نفس الرحلة: واحدة متسعّرة وواحدة لسه
const id1 = ins({ op: 'OP-DV-9', new_to: 'أسيوط', status: 'بانتظار الاعتماد', c_amount: 9200, s_amount: 5000, km_added: 60 });
const id2 = ins({ op: 'OP-DV-9', new_to: 'سوهاج', status: 'بانتظار التسعير', km_added: 120 });

// ١) القايمة فيها التحويلتين، وكل عنصر فيه الحقول المطلوبة
const list = TD.openList('OP-DV-9').map(TD.view);
N.ok(Array.isArray(list) && list.length === 2, '١) التحويلات قايمة (٢ تحويلات على نفس الرحلة)', String(list.length));
const keys = ['id', 'from', 'to', 'price', 'price_cur', 'status'];
N.ok(list.every(x => keys.every(k => k in x)), '٢) كل عنصر فيه id · from · to · price · price_cur · status', keys.filter(k => !(k in (list[0] || {}))).join(','));

// ٣) كل تحويلة بسعرها: المتسعّرة ٩٢٠٠ واللي لسه null
const a = list.find(x => x.id === id1), b = list.find(x => x.id === id2);
N.ok(a && a.price === 9200 && a.price === a.c_amount, '٣) التحويلة المتسعّرة price = c_amount (٩٢٠٠)', a && a.price);
N.ok(b && b.price === null, '٤) التحويلة اللي لسه ما اتسعّرتش price = null', b && b.price);
N.ok(a && a.price_cur === 'EGP' && a.to === 'أسيوط' && a.from === 'القاهرة', '٥) price_cur والعملة والوجهتين (from/to)', a && [a.from, a.to, a.price_cur].join('/'));

// ٦) الموافقة على واحدة ما بتغطيش التانية
TD.confirm(id1, 'ops', { u: { role: 'admin', username: 'qa' } });
const r1 = TD.byId(id1), r2 = TD.byId(id2);
N.ok(r1 && r1.ok_ops && !r2.ok_ops, '٦) موافقة التشغيل على تحويلة واحدة — التانية لسه من غير موافقة', (r1 && r1.ok_ops ? 'ok' : '') + '|' + (r2 && r2.ok_ops ? 'ok' : ''));
N.ok(TD.openList('OP-DV-9').length === 2, '٧) الموافقة على واحدة ما بتقفلش التانية (لسه ٢ مفتوحين)', String(TD.openList('OP-DV-9').length));

// ٨) نصيب المالك ما اتلمسش
N.ok(r1.s_amount === 5000, '٨) s_amount زي ما هو (٥٠٠٠)', String(r1.s_amount));

// ٩) ربط البوابة: diversion_open قايمة + التأكيد بالـid
const PS = require('fs').readFileSync(require('path').join(__dirname, '..', 'portal.js'), 'utf8');
N.ok(/s\.diversion_open = s\.diversions_open/.test(PS), '٩) البوابة بتبعت diversion_open كقايمة', 'portal.js');
N.ok(/const _wantId = \+\(b\.id \|\| b\.diversion_id \|\| 0\)/.test(PS), '١٠) راوت التأكيد بياخد id التحويلة مش آخر واحدة مفتوحة', 'portal.js');

// ١١) أكتر من تحويلة مفتوحة مسموح: مفيش ٤٠٩ من request()
let guardErr = null;
try { TD.request({ op: 'OP-DV-9', to_place: 'أسوان', u: { role: 'operations', username: 'qa' } }); } catch (e) { guardErr = e; }
N.ok(!guardErr || guardErr.status !== 409, '١١) طلب تحويلة تانية والنقلة فيها واحدة مفتوحة — مفيش ٤٠٩', guardErr ? String(guardErr.status) + ':' + guardErr.message : 'اتقبلت');
N.ok(!/فيه طلب تحويلة مفتوح على النقلة دي/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'tripdiversion.js'), 'utf8')), '١٢) حارس الـ٤٠٩ اتشال من الكود', 'tripdiversion.js');

// ١٣) الاتنين بيظهروا في diversions_open، وموافقة على واحدة ما بتقفلش التانية
const openBoth = TD.openList('OP-DV-9').map(TD.view);
N.ok(openBoth.length === 2 && openBoth.some(x => x.id === id1) && openBoth.some(x => x.id === id2), '١٣) التحويلتين المفتوحتين ظاهرين في diversions_open', openBoth.map(x => x.id).join(','));
N.ok(TD.byId(id2).ok_ops == null || TD.byId(id2).ok_ops === '', '١٤) موافقة العميل/التشغيل على الأولى ما لمستش التانية', String(TD.byId(id2).ok_ops));
// ١٥) التطبيق بيبعت diversion_id — السيرفر بيقبل id أو diversion_id
N.ok(/b\.id \|\| b\.diversion_id/.test(PS), '١٥) راوت التأكيد بيقبل id وdiversion_id', 'portal.js');
N.ok(/أكتر من تحويلة مفتوحة — حدّد التحويلة/.test(PS), '١٦) أكتر من تحويلة مفتوحة ومافيش id → ٤٠٠ بطلب التحديد', 'portal.js');
N.ok(/if \(_wantId && \(!_open \|\| _open\.op !== o\.code\)\) throw nf/.test(PS), '١٧) التحويلة لازم تكون على نفس الرحلة', 'portal.js');
N.done();
