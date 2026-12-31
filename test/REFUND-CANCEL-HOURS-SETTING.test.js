'use strict';
// ============================================================================
// test/REFUND-CANCEL-HOURS-SETTING.test.js — ٣١ ديسمبر ٢٠٢٦ (أمر main)
//   «٢٤ ساعة» كانت مكتوبة في payplan.js والنظام بينفّذها والعميل بيقراها ⇒ بقت إعداد
//   (settings.refund_cancel_hours، افتراضي ٢٤ من meta.DEFAULT_SETTINGS).
//   الفحص سلوكي: بنغيّر الإعداد وبنشوف قرار الإلغاء نفسه بيتغيّر.
//   node test/REFUND-CANCEL-HOURS-SETTING.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('refundhours');
const ok = H.ok;
const D = require(path.join(ROOT, 'db'));
const PP = require(path.join(ROOT, 'payplan'));

const ins = (sql, ...a) => D.db.prepare(sql).run(...a);

(async () => {
  // نقلة بعربون مدفوع — نفس الشكل اللي payplan بيعتمد عليه
  ins("INSERT INTO operations(code,truck,status,c_rate,qty_plan) VALUES('OP-RH','TR-RH','جاري التنفيذ',10000,1)");
  ins("INSERT INTO offers(code,client,status) VALUES('OF-RH','CL-RH','مقبول')");
  D.db.prepare("UPDATE operations SET offer='OF-RH' WHERE code='OP-RH'").run();
  const plan = PP.planFor('OP-RH');
  ok(Array.isArray(plan) && plan.length > 0, '١) جدول السداد اتكوّن للنقلة', JSON.stringify(plan && plan.map((r) => r.key)));
  const dep = plan.find((r) => r.key === 'deposit');
  ok(!!dep, '٢) فيه صف عربون');
  PP.mark(dep.id, 'مدفوعة', { method: 'كاش', note: 'تحصيل عربون — تيست' });

  // ٣) الافتراضي ٢٤: إلغاء بعد ٣٠ ساعة ⇒ كاش
  const c1 = PP.cancel('OP-RH', { by: 'client', hours_to_load: 30 });
  ok(c1.ok && /كاش/.test(String(c1.why)) && !/رصيد/.test(String(c1.why)), '٣) ٣٠ ساعة قبل التحميل ⇒ رد كاش', c1.why);

  // ٤) نغيّر الإعداد لـ٤٨ ونعيد: ٣٠ ساعة بقت «أقل من الحد» ⇒ رصيد
  const own = H.user('own3', 'admin');
  try { H.ins('owner_accounts', { username: 'own3' }); } catch (e) { }
  const ck = H.sess(own);
  const put = await H.call('PUT', '/api/settings', { cookie: ck, body: { refund_cancel_hours: 48 } });
  ok(put.status === 200, '٤) الإعداد اتحفظ (٤٨ ساعة)', put.status + ' ' + String(put.body).slice(0, 120));
  ok(+((D.getSettings() || {}).refund_cancel_hours) === 48, '٥) القيمة الشغالة ٤٨', (D.getSettings() || {}).refund_cancel_hours);

  ins("INSERT INTO operations(code,truck,status,c_rate,qty_plan) VALUES('OP-RH2','TR-RH','جاري التنفيذ',10000,1)");
  ins("INSERT INTO offers(code,client,status) VALUES('OF-RH2','CL-RH','مقبول')");
  D.db.prepare("UPDATE operations SET offer='OF-RH2' WHERE code='OP-RH2'").run();
  const plan2 = PP.planFor('OP-RH2');
  const dep2 = plan2.find((r) => r.key === 'deposit');
  PP.mark(dep2.id, 'مدفوعة', { method: 'كاش' });
  const c2 = PP.cancel('OP-RH2', { by: 'client', hours_to_load: 30 });
  ok(c2.ok && /رصيد/.test(String(c2.why)), '٦) نفس الـ٣٠ ساعة بقت «رصيد» بعد ما الحد بقى ٤٨', c2.why);
  ok(/48/.test(String(c2.why)), '٧) السبب بيقول الحد الشغال (٤٨)', c2.why);

  // ٨) رفض قيمة غلط
  const bad1 = await H.call('PUT', '/api/settings', { cookie: ck, body: { refund_cancel_hours: -5 } });
  ok(bad1.status === 400, '٨) قيمة سالبة مرفوضة', bad1.status);

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
