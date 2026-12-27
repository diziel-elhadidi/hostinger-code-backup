'use strict';
// ============================================================================
// test/load-pay-gate-switch.behavior.test.js — LOAD-PAY-GATE-SWITCH
//   بوابة «مفيش تحميل قبل الدفع»: الافتراضي على القاعدة النضيفة لازم يكون **block** (منع)،
//   ومفتاحها `load_pay_gate_mode` موجود في إعدادات النظام. قبل الإصلاح `0dcc351c`:
//   `DEF_MODE='warn'` ومفيش مفتاح ⇒ البضاعة بتتحمل قبل التحصيل والبوابة بتسجل بس.
//   الفحص: القرار اللي البوابة بترجّعه (ok / mode) على نقلة عليها ٥٠٠٠ من ١٠٣٠٠.
//   التيست مش من قلم وكيل الإصلاح.
// ============================================================================
const H = require('./_evharness').boot('lpg');
const D = H.D;
const K = require('../compute');
const PG = require('../paygate');
const FX = require('./fixtures/full-money-trip').setup(H);

// ---- حالة عربية واحدة: عرض ١٠٬٠٠٠ + إداري ٣٪ = ١٠٬٣٠٠ ----
function oneTruck(tag) {
  const now = D.now(), day = '2026-12-20';
  const c = { client: 'CL1-' + tag, supplier: 'SP1-' + tag, truck: 'TR1-' + tag, driver: 'DR1-' + tag, offer: 'OF1-' + tag, op: 'OP1-' + tag };
  H.ins('parties', { code: c.client, type: 'عميل مباشر', name: 'عميل ' + tag, status: 'نشط', approval: 'معتمد', credit_days: 0, credit_limit: 1000000, created_at: now });
  H.ins('parties', { code: c.supplier, type: 'مورد', name: 'مورد ' + tag, status: 'نشط', approval: 'معتمد', credit_days: 0, created_at: now });
  H.ins('trucks', { code: c.truck, head_plate: 'ط ' + tag, type: 'قلاب', status: 'نشط', supplier: c.supplier, created_at: now });
  H.ins('drivers', { code: c.driver, name: 'سواق ' + tag, status: 'نشط', created_at: now });
  H.ins('offers', { code: c.offer, client: c.client, status: 'تم الاتفاق', approval: 'معتمد', price: 10000, unit: 'عربية', basis: 'للنقلة', trucks_needed: 1, market: 'نعم', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', date: day, created_at: now });
  const u = H.user('u_psb_' + tag, 'acc_mgr', { is_test: 0 });
  require('../priceapprove').approve(c.offer, D.db.prepare('SELECT * FROM users WHERE id=?').get(u), 'فيكستشر');
  H.ins('operations', { code: c.op, offer: c.offer, truck: c.truck, driver: c.driver, supplier_snap: c.supplier, c_rate: 10000, s_rate: 7500, c_cur: 'EGP', s_cur: 'EGP', unit: 'عربية', commission_pct: 0, status: 'مقفلة مالياً', approval: 'معتمد', settled: 'نعم', start_date: day, created_at: now });
  H.ins('attachments', { entity: 'operations', ref_code: c.op, kind: 'إثبات تسليم (POD)', name: 'pod.jpg', stored: 'x', size: 1, created_at: now });
  D.bump();
  return c;
}


const one = oneTruck('A');
const comp = K.computeAll();

H.ok(PG.mode() === 'block', '١) ★ وضع البوابة الافتراضي = block (منع)', PG.mode());
const r = PG.check(one.op, comp);
H.ok(!!r && r.mode === 'block', '٢) ★ قرار البوابة بيقول block', r && r.mode);
H.ok(!!r && r.ok === false, '٣) ★ التحميل مرفوض قبل التحصيل (ok=false)', r && r.ok);
H.ok(!!r && +r.required > 0 && +r.collected === 0, '٤) المطلوب محسوب والمتحصل ٠', r && [r.required, r.collected]);
H.ok(!!r && +r.missing === +r.required, '٥) الناقص = المطلوب (مفيش تحصيل)', r && [r.missing, r.required]);

// تحويل صريح لـwarn من الإعدادات: القرار يتغيّر (يعني المفتاح شغال ومش مثبت على block)
D.setSetting('load_pay_gate_mode', 'warn'); D.bump();
const r2 = PG.check(one.op, comp);
H.ok(PG.mode() === 'warn' && !!r2 && r2.mode === 'warn', '٦) المفتاح بيغيّر الوضع لـwarn', [PG.mode(), r2 && r2.mode]);
H.ok(!!r2 && r2.mode === 'warn' && r2.ok === false, '٧) في warn القرار لسه «ناقص» والمود بيقول warn (الحارس هو اللي بيحوّله لتحذير)', r2 && [r2.ok, r2.mode]);

// رجوع للافتراضي
D.setSetting('load_pay_gate_mode', ''); D.bump();
H.ok(PG.mode() === 'block', '٨) بعد مسح المفتاح يرجع block', PG.mode());

FX.cleanupAll();
H.done('LOAD-PAY-GATE-SWITCH');
