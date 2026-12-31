'use strict';
// DEF-038 (UJ-ORDER-11): طلب مؤمَّن من غير قيمة بضاعة معلنة لازم يترفض برسالة،
// وغير المؤمَّن («بدون تأمين» بإقرار) يعدّي زي ما هو.
const DIR = require('./_drill').mk('def038-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def038');
const RS = require('../reqsteps');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

try {
  H.ins('parties', { code: 'CL-IN', name: 'عميل تأمين', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('offers', { code: 'OF-IN0', date: '2026-12-30', client: 'CL-IN', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 20 });
  H.ins('offers', { code: 'OF-IN1', date: '2026-12-30', client: 'CL-IN', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 20, cargo_value: 250000 });

  // ١) مؤمَّن من الناقل من غير قيمة ⇒ رفض
  const r1 = RS.persistOnOffer('OF-IN0', { by: 'carrier', policy_no: 'POL-77' });
  ok(r1 && r1.ok === false && r1.code === 'INSURED_VALUE_REQUIRED', '١) مؤمَّن بلا قيمة بضاعة ⇒ رفض بكود واضح', JSON.stringify(r1).slice(0, 160));
  ok(H.D.db.prepare("SELECT ins_declared_by FROM offers WHERE code='OF-IN0'").get().ins_declared_by == null, '٢) الإقرار ما اتسجلش على الطلب', 'null');

  // ٣) مؤمَّن من العميل من غير قيمة ⇒ رفض برضه
  const r2 = RS.persistOnOffer('OF-IN0', { by: 'client', policy_no: 'POL-88' });
  ok(r2 && r2.ok === false && r2.code === 'INSURED_VALUE_REQUIRED', '٣) مؤمَّن من العميل بلا قيمة ⇒ رفض', JSON.stringify(r2).slice(0, 140));

  // ٤) نفس الطلب بقيمة معلنة ⇒ يعدّي
  const r3 = RS.persistOnOffer('OF-IN1', { by: 'carrier', policy_no: 'POL-77' });
  ok(r3 && r3.ok === true, '٤) مؤمَّن بقيمة معلنة ⇒ يتسجّل', JSON.stringify(r3).slice(0, 140));
  ok(H.D.db.prepare("SELECT ins_policy_no FROM offers WHERE code='OF-IN1'").get().ins_policy_no === 'POL-77', '٥) رقم الوثيقة متسجّل', 'ok');

  // ٦) «بدون تأمين» بإقرار ⇒ يعدّي من غير قيمة (مفيش بوليصة تتطالب)
  H.ins('offers', { code: 'OF-IN2', date: '2026-12-30', client: 'CL-IN', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 5 });
  const r4 = RS.persistOnOffer('OF-IN2', { by: 'none', ack: true });
  ok(r4 && r4.ok === true, '٦) «بدون تأمين» بإقرار ⇒ يعدّي من غير قيمة', JSON.stringify(r4).slice(0, 140));
} catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
