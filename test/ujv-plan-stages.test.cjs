// UJ-PLAN-STAGES — بند 2685 (قرار محمد 282376684 · ٢٨ ديسمبر ٢٠٢٦)
// «استلام العهدة · استلام البضاعة · تسليم البضاعة مراحل في خطة النقل، ولكل مرحلة قيمتها، ومعاهم تقدير سعر الناولون وقيمة البضاعة إن وجد»
// قرار main: الخطة (مرجع مبدئي) + الرحلة (الفعلي) · التقدير مصدر واحد = est_price · العهدة والتسليم cash · استلام البضاعة declared
const H = require('./_evharness').boot('ujv-plan-stages');
const D = H.D;
const assert = require('assert');
const T = require('../transportplans').get();
const SG = require('../stages');
H.ins('parties', { code: 'CL-PL', name: 'عميل خطة', type: 'عميل', client_class: 'شركة', status: 'نشط', phone: '+201000000011' });
if (D.bump) D.bump();

// ١) الخطة بتتحفظ بالمراحل التلاتة وقيمهم وترجع زي ما اتكتبت
const plan = T.create('CL-PL', {
  from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck_type: 'تريلا ستارة', frequency: 'مرة واحدة',
  cargo_value: 250000, cargo_value_cur: 'EGP',
  stages: [
    { stage_code: 'goods_received', value_amount: 250000 },
    { stage_code: 'custody', value_amount: 15000 },
    { stage_code: 'goods_delivered', qty: 20, weight_kg: 20000, cond: 'سليمة' }
  ]
}, 'tester');
assert.strictEqual(plan.stages.length, 3, 'الخطة بترجع ٣ مراحل — الفعلي ' + plan.stages.length);
const byCode = {}; for (const s of plan.stages) byCode[s.stage_code] = s;
assert.strictEqual(byCode.goods_received.value_amount, 250000, 'استلام البضاعة = قيمة البضاعة');
assert.strictEqual(byCode.goods_received.value_kind, 'declared', 'استلام البضاعة تعريفية (declared)');
assert.strictEqual(byCode.custody.value_amount, 15000, 'استلام العهدة = مبلغ العهدة');
assert.strictEqual(byCode.custody.value_kind, 'cash', 'العهدة فلوس بتتحرك (cash)');
assert.strictEqual(byCode.goods_delivered.value_amount, null, 'تسليم البضاعة مش مبلغ (قرار 282423439)');
assert.strictEqual(byCode.goods_delivered.value_kind, 'quantity', 'التسليم كمية/وزن/حالة (quantity)');
assert.strictEqual(byCode.goods_delivered.qty, 20, 'كمية المسلَّم على الخطة');
assert.strictEqual(byCode.goods_delivered.weight_kg, 20000, 'وزن المسلَّم على الخطة');
assert.strictEqual(byCode.goods_delivered.cond, 'سليمة', 'حالة المسلَّم على الخطة');
assert.strictEqual(plan.cargo_value, 250000, 'قيمة البضاعة على الخطة');
// القراءة من جديد (مش من الذاكرة)
const again = T.get('CL-PL', plan.id);
assert.strictEqual(again.stages.find((x) => x.stage_code === 'custody').value_amount, 15000, 'القيمة محفوظة ومقروءة من الداتابيز');

// ٢) «إن وجد»: خطة من غير قيمة بضاعة ما تفشلش
const p2 = T.create('CL-PL', { from_place: 'القاهرة', to_place: 'طنطا', tons: 10, frequency: 'مرة واحدة' }, 'tester');
assert.strictEqual(p2.cargo_value, null, 'مفيش قيمة بضاعة = null');
assert.strictEqual(p2.stages.length, 3, 'المراحل التلاتة موجودة بالقيم الفاضية');
assert.strictEqual(p2.stages.every((s) => s.value_amount === null), true, 'كل القيم null');

// ٣) التقدير مصدر واحد: تعديل قيم المراحل ما يغيّرش est_price
const before = p2.est_price;
T.update('CL-PL', p2.id, { from_place: 'القاهرة', to_place: 'طنطا', tons: 10, frequency: 'مرة واحدة', stages: [{ stage_code: 'custody', value_amount: 9999 }] }, 'tester');
const after = T.get('CL-PL', p2.id);
assert.strictEqual(after.est_price, before, 'est_price ما اتغيرش بتعديل قيم المراحل — قبل ' + before + ' بعد ' + after.est_price);
assert.strictEqual(after.stages.find((s) => s.stage_code === 'custody').value_amount, 9999, 'القيمة اتحدثت');

// ٤) التحويل لنقلة: القيم بتتنقل والرحلة بتسجّل المصدر
H.ins('offers', { code: 'OF-PL', client: 'CL-PL', client_name: 'عميل خطة', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 60381, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP', plan_id: plan.id });
H.ins('operations', { code: 'OP-PL', offer: 'OF-PL', client: 'CL-PL', status: 'جاري التنفيذ', approval: 'معتمد', c_rate: 60381, qty: 1, calc: 'مقطوع', c_vat: 'نعم', declared_value: 250000 });
if (D.bump) D.bump();
SG.rec('OP-PL', 8, { user: 'tester', role: 'admin', qty: 20, weight_kg: 20000, cond: 'سليمة' });   // استلام البضاعة
SG.rec('OP-PL', 9, { user: 'tester', role: 'admin' });   // استلام العهدة
const ev = SG.view('OP-PL');
const s8 = ev.find((x) => x.stage === 8), s9 = ev.find((x) => x.stage === 9);
assert.ok(s8 && s9, 'الحدثين اتسجلوا');
assert.strictEqual(s8.value_amount, 250000, 'استلام البضاعة = قيمة البضاعة على النقلة — الفعلي ' + s8.value_amount);
assert.strictEqual(s8.value_source, 'auto:declared', 'المصدر: قيمة البضاعة على النقلة — الفعلي ' + s8.value_source);
assert.strictEqual(s8.value_kind, 'declared', 'استلام البضاعة تعريفية');
assert.strictEqual(s9.value_amount, 15000, 'استلام العهدة أخد قيمة الخطة — الفعلي ' + s9.value_amount);
assert.strictEqual(s9.value_source, 'plan#' + plan.id, 'مصدر العهدة: الخطة (مفيش سجل عهدة على النقلة) — الفعلي ' + s9.value_source);
assert.strictEqual(s9.value_kind, 'cash', 'العهدة cash');

// ٥) صفحة المشاركة العامة: قيمة العهدة ما تظهرش
const sh = T.share('CL-PL', plan.id, 'tester');
const pub = T.byToken(sh.token || sh.share_token);
const pubTxt = JSON.stringify(pub);
assert.strictEqual(/custody|15000|value_amount/.test(pubTxt), false, 'الصفحة العامة ما فيهاش قيم المراحل — الفعلي ' + pubTxt.slice(0, 120));
assert.ok(pub && pub.est_price !== undefined, 'الصفحة العامة بتعرض التقدير');

// ٦) خطة قديمة (من غير الأعمدة الجديدة) ما تكسرش: الأعمدة اتضافت بالترحيل والقراءة شغالة
const cols = D.db.prepare("SELECT name FROM pragma_table_info('transport_plans')").all().map((r) => r.name);
assert.ok(cols.includes('cargo_value') && cols.includes('cargo_value_cur'), 'أعمدة قيمة البضاعة موجودة');
const stCols = D.db.prepare("SELECT name FROM pragma_table_info('op_stage_events')").all().map((r) => r.name);
assert.ok(['value_amount', 'value_cur', 'value_kind', 'value_source'].every((c) => stCols.includes(c)), 'أعمدة قيمة المرحلة موجودة');
D.db.prepare("INSERT INTO transport_plans(party_code,from_place,to_place,frequency,status,created_at,updated_at) VALUES('CL-PL','أ','ب','مرة واحدة','مسودة','2026-12-01','2026-12-01')").run();
const oldId = D.db.prepare("SELECT id FROM transport_plans WHERE created_at='2026-12-01'").get().id;
const oldPlan = T.get('CL-PL', oldId);
assert.strictEqual(oldPlan.cargo_value, null, 'خطة قديمة = قيمة بضاعة null');
assert.strictEqual(oldPlan.stages.length, 3, 'خطة قديمة بترجع المراحل فاضية');
// ٧) تسليم البضاعة: كمية/وزن/حالة — والفرق عن المستلَم بيتحسب ويظهر، وسبب الفرق إلزامي
SG.rec('OP-PL', 13, { user: 'tester', role: 'admin', qty: 19, weight_kg: 19500, cond: 'ناقصة', diff_note: 'نقص ١ طن عند التفريغ' });
const ev13 = SG.view('OP-PL').find((x) => x.stage === 13);
assert.strictEqual(ev13.value_amount, null, 'التسليم مسجّلش مبلغ');
assert.strictEqual(ev13.value_kind, 'quantity', 'نوع قيمة التسليم quantity');
assert.strictEqual(ev13.qty, 19, 'كمية المسلَّم');
assert.strictEqual(ev13.cond, 'ناقصة', 'حالة المسلَّم');
const d = SG.diffVsReceived('OP-PL', { qty: 19, weight_kg: 19500, cond: 'ناقصة' });
assert.strictEqual(d.diff.qty, -1, 'فرق الكمية = −١');
assert.strictEqual(d.diff.weight_kg, -500, 'فرق الوزن = −٥٠٠');
assert.strictEqual(d.diff.cond_changed, true, 'الحالة اتغيرت');
// حالة غلط (مش في القايمة) بترفض
let condErr = null; try { SG.rec('OP-PL', 13, { user: 'tester', role: 'admin', cond: 'مكسورة' }); } catch (e) { condErr = e; }
assert.ok(condErr && /مش في القايمة/.test(condErr.message), 'حالة بره القايمة بترفض — ' + (condErr && condErr.message));
console.log('UJ-PLAN-STAGES PASS', JSON.stringify({ stages: 3, cargo_value: 250000, custody: 15000, est_price_unchanged: true, source: 'plan#' + plan.id, delivered_qty: ev13.qty, diff_qty: d.diff.qty, diff_weight: d.diff.weight_kg, cond_changed: d.diff.cond_changed }));
H.done();
