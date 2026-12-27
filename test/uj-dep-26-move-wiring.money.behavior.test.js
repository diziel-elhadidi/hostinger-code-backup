'use strict';
// ============================================================================
// test/uj-dep-26-move-wiring.money.behavior.test.js
// UJ-DEP-26-MOVE-WIRING — دليل سلوكي من الراوت (مش عدّ نداءات في الملف ولا فحص نص)
//
// العيب: في stages.js سطرين اتلزقوا في بعض بعد دمج — بوابة الدفع قبل «تم التحميل» (٨)
// في مسار السواق (POST /api/driver/stage) بقت جوه تعليق، فالسواق بيعلّم «تم التحميل»
// من غير ما يتحقق مستحق مرحلة الوصول.
//
// الإصلاح (bee060bc): بوابة الدفع (٨) رجعت حيّة في مسار السواق.
//
// التيست بيكلم الراوت الحقيقي بجلسة سواق:
//   (أ) نقلة بعربون مستحق ومفيش تحصيل معتمد ⇒ ٤٠٠ برسالة بوابة الدفع، والمرحلة ٨ مش مسجلة
//   (ب) ضابط: بعد تحصيل معتمد يغطي المستحق ⇒ ٢٠٠ والمرحلة ٨ اتسجلت
// ============================================================================
const H = require('./_evharness').boot('ujdep26-money');
const D = H.D;
const now = D.now();

// بوابة التحميل في وضع المنع (block) — القرار الافتراضي ٢٥ ديسمبر
D.setSetting('load_pay_gate_mode', 'block');
try { D.setSetting('bol_driver_joint_sig_gate', false); } catch (e) { }

H.ins('parties', { code: 'CL-D1', type: 'عميل مباشر', name: 'عميل ديبوزيت', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
H.ins('offers', { code: 'OF-D1', date: '2026-12-01', client: 'CL-D1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 20000, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
H.ins('drivers', { code: 'DR-D1', name: 'سواق ديبوزيت', phone: '01000000011', status: 'نشط', approval: 'معتمد', created_at: now });
H.ins('trucks', { code: 'TR-D1', head_plate: 'TEST-D1', type: 'تريلا', status: 'متاحة', approval: 'معتمد', created_at: now });
H.ins('operations', {
  code: 'OP-D1', offer: 'OF-D1', client: 'CL-D1', driver: 'DR-D1', truck: 'TR-D1',
  status: 'جاري التنفيذ', start_date: '2026-12-02', tons: 20, c_rate: 20000, c_cur: 'جنيه',
  calc: 'بالنقلة (مبلغ مقطوع)', approval: 'معتمد', created_at: now, is_test: 0,
});
// المرحلة ٧ (وصل للتحميل) مسجلة — لازم تسبق ٨
H.ins('op_stage_events', { op: 'OP-D1', stage: 7, event_at: now, recorded_at: now, by_user: 'ops1', by_role: 'operations', void: 0 });

const drv = H.user('drv_d1', 'driver', { party: 'DR-D1', phone_verified: 1 });
const cookie = H.sess(drv);
const stage8 = () => D.db.prepare('SELECT COUNT(*) n FROM op_stage_events WHERE op=? AND stage=8 AND COALESCE(void,0)=0').get('OP-D1').n;
// فيكستشر متأكد (تحذير ٢٧ ديسمبر): كل الصفوف SQL مباشر على D.db وبنعدّها قبل القياس
const fxCount = (t, w) => D.db.prepare('SELECT COUNT(*) n FROM ' + t + (w ? ' WHERE ' + w : '')).get().n;
H.ok(fxCount('operations', "code='OP-D1'") === 1, 'فيكستشر: النقلة موجودة', fxCount('operations'));
H.ok(fxCount('op_stage_events', "op='OP-D1' AND stage=7") === 1, 'فيكستشر: المرحلة ٧ مسجلة', fxCount('op_stage_events'));
H.ok(fxCount('drivers', "code='DR-D1'") === 1 && fxCount('trucks', "code='TR-D1'") === 1, 'فيكستشر: السواق والعربية موجودين', fxCount('drivers') + '/' + fxCount('trucks'));
H.ok(fxCount('users', "username='drv_d1' AND role='driver'") === 1, 'فيكستشر: حساب السواق موجود', fxCount('users'));

(async () => {
  const a = await H.call('POST', '/api/driver/stage', { cookie, body: { stage: 8 } });
  const msg = a.json ? String(a.json.error || a.json.message || '') : String(a.body || '');
  H.ok(a.status === 400, '(أ) «تم التحميل» من غير تحصيل معتمد بترفض ٤٠٠', a.status + ' · ' + msg.slice(0, 200));
  H.ok(/مفيش تحميل قبل الدفع/.test(msg), '(أ) الرفض من بوابة الدفع (نص رسالتها)', msg.slice(0, 200));
  H.ok(stage8() === 0, '(أ) المرحلة ٨ مش مسجلة', String(stage8()));

  // ضابط: تحصيل معتمد يغطي المستحق
  H.ins('ledger', {
    type: 'تحصيل من عميل', party: 'CL-D1', operation: 'OP-D1', net: 20000, currency: 'جنيه',
    review: 'معتمد', date: '2026-12-02', created_at: now,
  });
  const b = await H.call('POST', '/api/driver/stage', { cookie, body: { stage: 8 } });
  const msg2 = b.json ? String(b.json.error || b.json.message || '') : String(b.body || '');
  H.ok(b.status === 200, '(ب) ضابط: بعد التحصيل المعتمد المرحلة بتسجل ٢٠٠', b.status + ' · ' + msg2.slice(0, 200));
  H.ok(stage8() === 1, '(ب) المرحلة ٨ اتسجلت فعلًا', String(stage8()));

  H.done();
})();
