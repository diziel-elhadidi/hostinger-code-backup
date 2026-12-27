'use strict';
// ============================================================================
// test/paygate-individual-only.money.behavior.test.js
// PAYGATE-INDIVIDUAL-ONLY — قياس العيب على الكود الحالي (مفتوح — متقاس)
//
// القاعدة المطلوبة (نص البند): «الفردي بس اللي يقف على الديبوزيت. الشركة والوكيل بيعدّوا
// بحقل جديد «قبول المالك شروط الدفع» — مش owner_ok».
// تيست fail-first: شركة تعدّي · وكيل يعدّي · فردي بلا ديبوزيت يقف.
//
// القياس: بوابة التحرك للتحميل (مرحلة ٥) من راوت المكتب POST /api/op-stages
// في وضع move_pay_gate_mode=block، بنقلة عليها عربون مستحق ومفيش تحصيل معتمد.
//   (أ) عميل «شركة» ⇒ ٢٠٠ (معفى — موجود فعلًا في paygate.js)
//   (ب) عميل «وكيل» ⇒ ٢٠٠ (المطلوب) — على الكود الحالي بترفض ٤٠٠ MOVE_PAY_GATE ⇒ العيب قائم
//   (ج) عميل «فرد» ⇒ ٤٠٠ (السلوك الصح — لازم يفضل)
// ============================================================================
const H = require('./_evharness').boot('paygate-individual');
const D = H.D;
const now = D.now();

D.setSetting('move_pay_gate_mode', 'block');

const mk = (suffix, cls) => {
  H.ins('parties', { code: 'CL-P' + suffix, type: 'عميل مباشر', client_class: cls, name: 'عميل ' + cls, status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
  H.ins('offers', { code: 'OF-P' + suffix, date: '2026-12-01', client: 'CL-P' + suffix, from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 20000, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
  H.ins('trucks', { code: 'TR-P' + suffix, head_plate: 'PG-' + suffix, type: 'تريلا', status: 'متاحة', approval: 'معتمد', created_at: now });
  H.ins('drivers', { code: 'DR-P' + suffix, name: 'سواق ' + suffix, phone: '0100000020' + suffix.charCodeAt(0) % 10, status: 'نشط', approval: 'معتمد', created_at: now });
  H.ins('operations', {
    code: 'OP-P' + suffix, offer: 'OF-P' + suffix, client: 'CL-P' + suffix, c_class: cls,
    truck: 'TR-P' + suffix, driver: 'DR-P' + suffix, client_ok: 'موافق',
    status: 'جاري التنفيذ', start_date: '2026-12-02', tons: 20, c_rate: 20000, c_cur: 'جنيه',
    calc: 'بالنقلة (مبلغ مقطوع)', approval: 'معتمد', created_at: now, is_test: 0,
  });
  // المرحلة ٤ (الإسناد) مسجلة — لازم تسبق ٥
  H.ins('op_stage_events', { op: 'OP-P' + suffix, stage: 4, event_at: now, recorded_at: now, by_user: 'ops1', by_role: 'operations', void: 0 });
};
mk('C', 'شركة');
mk('A', 'وكيل');
mk('P', 'فرد');

// فيكستشر متأكد (تحذير ٢٧ ديسمبر): كل الصفوف SQL مباشر على D.db وبنعدّها قبل القياس
const fxCount = (t, w) => D.db.prepare('SELECT COUNT(*) n FROM ' + t + (w ? ' WHERE ' + w : '')).get().n;
H.ok(fxCount('operations') === 3, 'فيكستشر: ٣ نقلات موجودة', fxCount('operations'));
H.ok(fxCount('op_stage_events', 'stage=4') === 3, 'فيكستشر: المرحلة ٤ مسجلة للثلاثة', fxCount('op_stage_events'));
H.ok(fxCount('trucks') === 3 && fxCount('drivers') === 3, 'فيكستشر: العربيات والسواقين موجودين', fxCount('trucks') + '/' + fxCount('drivers'));
H.ok(fxCount('operations', "code='OP-PA' AND c_class='وكيل'") === 1, 'فيكستشر: نقلة الوكيل فئتها «وكيل»', fxCount('operations', "code='OP-PA'"));

const ops = H.user('pg_ops', 'operations', { phone_verified: 1 });
const cookie = H.sess(ops);
const move = (code) => H.call('POST', '/api/op-stages', { cookie, body: { code, stage: 5 } });

(async () => {
  const c = await move('OP-PC');
  H.ok(c.status === 200, '(أ) عميل «شركة» بيعدّي بوابة التحرك', c.status + ' · ' + String(c.body).slice(0, 200));

  const a = await move('OP-PA');
  H.ok(a.status === 200, '(ب) عميل «وكيل» بيعدّي بوابة التحرك (قاعدة البند)', a.status + ' · ' + String(a.body).slice(0, 200));

  H.ok(a.status === 400 && /الديبوزيت متحصل/.test(String(a.body || '')), '(ب) الوكيل واقف على «الديبوزيت متحصل» — العيب قائم', String(a.body).slice(0, 200));

  const p = await move('OP-PP');
  H.ok(p.status === 400, '(ج) عميل «فرد» بيقف على الديبوزيت', p.status + ' · ' + String(p.body).slice(0, 200));
  H.ok(p.status === 400 && /الديبوزيت متحصل/.test(String(p.body || '')), '(ج) سبب وقوف الفردي هو الديبوزيت', String(p.body).slice(0, 160));

  H.done();
})();
