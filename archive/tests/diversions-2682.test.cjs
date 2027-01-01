'use strict';
// بند 2682 — التحويل لمسار تاني من تطبيق العميل.
//   الاتجاهين: العميل بيطلب ويرفض/يوافق، وديزل بتسعّر وتنفذ — والتنفيذ مقفول على
//   موافقة العميل على نفس السعر المعروض (قرار محمد ٢٨ ديسمبر: التحويل بيحتاج موافقة
//   العميل على السعر الجديد).
//   node test/diversions-2682.test.cjs
const { DatabaseSync } = require('node:sqlite');
const { create } = require('../../archive/diversions.js');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓ ' + name); }
  else { fail++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); }
};
const throws = (fn, name, status) => {
  try { fn(); fail++; console.log('✗ ' + name + ' — مفيش رفض'); }
  catch (e) {
    if (status && e.status !== status) { fail++; console.log('✗ ' + name + ' — رفض بكود ' + e.status + ' مش ' + status + ': ' + e.message); return; }
    pass++; console.log('✓ ' + name + ' (' + e.message + ')');
  }
};

function boot() {
  const db = new DatabaseSync(':memory:');
  const audited = [];
  const clock = { t: '2026-12-28T09:00:00.000Z' };
  const dv = create({ db, now: () => clock.t, audit: (by, action, entity, id, detail) => audited.push({ by, action, entity, id, detail }) });
  dv.ensure();
  return { db, dv, audited, clock };
}

const base = { op_code: 'OP-1001', from_place: 'الإسكندرية', to_place: 'القاهرة', new_to: 'طنطا', reason: 'المستلم اتغيّر — العميل طلب التفريغ في طنطا' };

// ١) المسار الكامل: طلب ← تسعير ← موافقة العميل ← تنفيذ
{
  const { dv, audited } = boot();
  const r = dv.request('C1', base, 'client1');
  ok(r.status === 'مطلوب' && r.new_to === 'طنطا', 'العميل بيطلب التحويل والنقلة معروفة', r.status);
  ok(r.new_price === null && r.delta === null, 'مفيش سعر قبل ما ديزل تسعّر');

  const p = dv.price('C1', r.id, { old_price: 8000, new_price: 9200 }, 'ops1');
  ok(p.status === 'معروض' && p.new_price === 9200 && p.delta === 1200, 'ديزل سعّرت والفرق ١٢٠٠', p.status + '/' + p.delta);

  const a = dv.approve('C1', r.id, 'client1');
  ok(a.status === 'مقبول' && a.approved_price === 9200, 'العميل وافق على السعر الجديد', a.status + '/' + a.approved_price);

  const ap = dv.apply('C1', r.id, 'ops1');
  ok(ap.diversion.status === 'منفذ', 'ديزل نفذت التحويل بعد الموافقة', ap.diversion.status);
  ok(ap.trip_changes.to_place === 'طنطا', 'التغيير المطلوب على النقلة واضح', ap.trip_changes.to_place);
  ok(audited.map((x) => x.action).join(',') === 'diversion_request,diversion_price,diversion_approve,diversion_apply', 'كل خطوة اتسجلت في التدقيق', audited.map((x) => x.action).join(','));
}

// ٢) مفيش تنفيذ قبل موافقة العميل
{
  const { dv } = boot();
  const r = dv.request('C1', base, 'client1');
  throws(() => dv.apply('C1', r.id, 'ops1'), 'تنفيذ قبل التسعير مرفوض', 409);
  dv.price('C1', r.id, { old_price: 8000, new_price: 9200 }, 'ops1');
  throws(() => dv.apply('C1', r.id, 'ops1'), 'تنفيذ بعد التسعير وقبل موافقة العميل مرفوض', 409);
  ok(dv.price('C1', r.id, { new_price: 9000 }, 'ops1').status === 'معروض', 'تسعير تاني مسموح (بيعيد العرض)');
}

// ٣) لو السعر اتغير بعد الموافقة، الموافقة بتتشال
{
  const { dv } = boot();
  const r = dv.request('C1', base, 'client1');
  dv.price('C1', r.id, { old_price: 8000, new_price: 9200 }, 'ops1');
  dv.approve('C1', r.id, 'client1');
  const re = dv.price('C1', r.id, { old_price: 8000, new_price: 10000 }, 'ops1');
  ok(re.status === 'معروض' && re.approved_price === null, 'السعر الجديد بيرجّع الطلب معروض وبيشيل الموافقة', re.status);
  ok(re.approval_stale === false, 'مفيش موافقة قديمة معلقة على السعر الجديد');
  throws(() => dv.apply('C1', r.id, 'ops1'), 'التنفيذ على سعر اتغير بعد الموافقة مرفوض', 409);
  dv.approve('C1', r.id, 'client1');
  ok(dv.apply('C1', r.id, 'ops1').diversion.status === 'منفذ', 'بعد موافقة جديدة التنفيذ بيمشي');
}

// ٤) موافقة العميل على سعر مش معروض مرفوضة
{
  const { dv } = boot();
  const r = dv.request('C1', base, 'client1');
  throws(() => dv.approve('C1', r.id, 'client1'), 'موافقة على سعر قبل التسعير مرفوضة', 409);
  dv.price('C1', r.id, { old_price: 8000, new_price: 9200 }, 'ops1');
  dv.approve('C1', r.id, 'client1');
  throws(() => dv.approve('C1', r.id, 'client1'), 'موافقة تانية على نفس الطلب مرفوضة', 409);
}

// ٥) الرفض
{
  const { dv } = boot();
  const r = dv.request('C1', base, 'client1');
  dv.price('C1', r.id, { old_price: 8000, new_price: 12000 }, 'ops1');
  throws(() => dv.reject('C1', r.id, 'لا', 'client1'), 'رفض بسبب قصير مرفوض', 400);
  const rej = dv.reject('C1', r.id, 'السعر غالي', 'client1');
  ok(rej.status === 'مرفوض' && rej.rejected_reason === 'السعر غالي', 'العميل رفض بسبب محفوظ', rej.status);
  throws(() => dv.apply('C1', r.id, 'ops1'), 'تنفيذ طلب مرفوض مرفوض', 409);
  throws(() => dv.price('C1', r.id, { new_price: 9000 }, 'ops1'), 'تسعير طلب مرفوض مرفوض', 409);
}

// ٦) طلب مفتوح واحد لكل نقلة
{
  const { dv } = boot();
  dv.request('C1', base, 'client1');
  throws(() => dv.request('C1', Object.assign({}, base, { new_to: 'المنصورة' }), 'client1'), 'طلب تحويل تاني على نفس النقلة وهو مفتوح مرفوض', 409);
}

// ٧) تحقق المدخلات
{
  const { dv } = boot();
  throws(() => dv.request('C1', Object.assign({}, base, { op_code: '' }), 'c'), 'تحويل من غير رقم نقلة مرفوض', 400);
  throws(() => dv.request('C1', Object.assign({}, base, { new_to: '' }), 'c'), 'تحويل من غير مكان جديد مرفوض', 400);
  throws(() => dv.request('C1', Object.assign({}, base, { new_to: 'القاهرة' }), 'c'), 'نفس المكان الحالي مرفوض', 400);
  throws(() => dv.request('C1', Object.assign({}, base, { reason: 'عايز' }), 'c'), 'سبب قصير مرفوض', 400);
  const r = dv.request('C1', base, 'client1');
  throws(() => dv.price('C1', r.id, { new_price: -5 }, 'ops1'), 'سعر سالب مرفوض', 400);
}

// ٨) العزل بين الأطراف
{
  const { dv } = boot();
  const r = dv.request('C1', base, 'client1');
  throws(() => dv.approve('C2', r.id, 'c2'), 'طرف تاني مايوافقش على طلب مش بتاعه', 404);
  throws(() => dv.apply('C2', r.id, 'ops1'), 'طرف تاني ماينفذش طلب مش بتاعه', 404);
  ok(dv.list('C2').length === 0, 'قايمة الطرف التاني فاضية');
  ok(dv.list('C1').length === 1, 'قايمة صاحب الطلب فيها طلبه');
  ok(dv.list('C1', { status: 'مطلوب' }).length === 1, 'الفلتر بالحالة شغال');
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
