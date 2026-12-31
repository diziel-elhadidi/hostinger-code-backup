'use strict';
// ============================================================================
// test/COLLECT-WITHOUT-POD-CAP.test.js — COLLECTION-ALLOWED-WITHOUT-POD-BEFORE-CLOSE
//   «التحصيل مسموح بدون POD لحد النسبة المستحقة للمرحلة — والـPOD شرط للقفل النهائي بس»
//
//   القاعدة اللي في الكود (server.js:1204 DELIVERY-GATE-REQUIRES-FULL-SETTLEMENT-BEFORE-POD):
//   التحصيل من العميل على نقلة من غير إثبات تسليم مسموح لحد **إجمالي المستحق** على العميل
//   (سعر النقلة + الإداري)، وأي مبلغ فوق كده محتاج POD. يعني الـPOD مش شرط للتحصيل، شرط للقفل النهائي.
//
//   الخطر اللي الفحص بيحرسه: البوابة تبقى **مفتوحة** (تحصيل أي مبلغ بدون POD) أو **مقفولة كلها**
//   (مفيش تحصيل قبل POD ⇒ دورة مستحيل تخلص لأن الـPOD بعد التسليم والقفل بعد التحصيل).
//   node test/COLLECT-WITHOUT-POD-CAP.test.js
// ============================================================================
// فلتر العلامة بيخفي صفوف is_test من القراءة، فالاعتماد مش بيلاقي القيد اللي لسه اتكتب (404).
//   نفس إصلاح uj-249: الفلتر مقفول في التيست عشان الكتابة والقراءة يشوفوا نفس الصفوف.
process.env.FORCE_TEST_FILTER = '0';
const H = require('./_evharness').boot('podcap');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 260) : '')); } else console.log('✓ ' + l); };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-CAP', name: 'عميل السقف', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'نقدي', credit_days: 0, phone: '01000000901' });
  H.ins('parties', { code: 'SP-CAP', name: 'مورد السقف', type: 'مورد', kind: 'supplier', status: 'نشط', approval: 'معتمد', pay_terms: 'نقدي', credit_days: 0, phone: '01000000902' });
  H.ins('trucks', { code: 'TR-CAP', plate: 'CAP-9', supplier: 'SP-CAP', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-CAP', client: 'CL-CAP', status: 'تم الاتفاق', approval: 'معتمد', date: today, price: 10000, currency: 'EGP', pay_terms: 'نقدي', from_place: 'القاهرة', to_place: 'أسيوط' });
  H.ins('operations', { code: 'OP-CAP', offer: 'OF-CAP', truck: 'TR-CAP', supplier: 'SP-CAP', status: 'تم التسليم', approval: 'معتمد', start_date: today, tons: 5, c_rate: 10000, client_price: 10000, supplier_price: 7000, currency: 'EGP', c_currency: 'EGP', s_currency: 'EGP', calc: 'بالنقلة (مبلغ مقطوع)', unit: 'عربية', qty_plan: 1 });
  try { const ds = JSON.parse(JSON.stringify((H.D.getSettings() || {}).docscore || {})); ds.gates = { trucks: { min: 0 }, drivers: { min: 0 } }; ds.project = { min: 0 }; H.D.setSetting('docscore', ds); H.D.bump(); } catch (e) { }

  // ٠) النقلة فعلاً من غير POD — الشرط اللي الفحص كله قايم عليه
  const pods = D.withTest ? D.withTest(() => D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE ref_code='OP-CAP' AND kind='إثبات تسليم (POD)'").get()) : { c: 0 };
  ok(Number(pods.c) === 0, '٠) مفيش إثبات تسليم مرفوع للنقلة (الفحص بيقيس الحالة بدون POD)', JSON.stringify(pods));

  // السقف اللي الكود بيقيس عليه = إجمالي المستحق على العميل
  const PG = require('../paygate');
  const comp = require('../compute').computeAll();
  const op = comp.maps.ops.get('OP-CAP') || {};
  const cap = Math.round((PG.clientTotalDue(op) + Number.EPSILON) * 100) / 100;
  ok(cap > 0, '٠) السقف المحسوب من المستحق أكبر من صفر', 'cap=' + cap);

  // اعتماد قيد الدفتر محتاج تصريح مالي: totp مفعّل + صف منح ساري (finpermit.check(u,'payments'))
  const uAcc = H.user('qa-podcap', 'accountant', { email_verified: 1, totp_enabled: 1 });
  try { H.ins('fin_permits', { username: uAcc.username || 'qa-podcap', capability: 'all', active: 1, granted_by: 'adm-test', granted_at: today, reason: 'تيست' }); } catch (e) { console.log('WARN fin_permits: ' + e.message); }
  const ck = H.sess(uAcc);
  // الاعتماد لمدير الحسابات — مستخدم تاني (مبدأ «مش اللي سجّل هو اللي يعتمد»)
  const uMgr = H.user('qa-podmgr', 'acc_mgr', { email_verified: 1, totp_enabled: 1 });
  try { H.ins('fin_permits', { username: uMgr.username || 'qa-podmgr', capability: 'all', active: 1, granted_by: 'adm-test', granted_at: today, reason: 'تيست' }); } catch (e) { console.log('WARN fin_permits2: ' + e.message); }
  const ckA = H.sess(uMgr);
  const pay = (net) => H.call('POST', '/api/ledger', { cookie: ck, body: { type: 'تحصيل من عميل', party: 'CL-CAP', operation: 'OP-CAP', net, currency: 'EGP', method: 'نقدي', date: today } });
  const collected = () => { const q = () => D.db.prepare("SELECT COUNT(*) c, SUM(net) s FROM ledger WHERE type='تحصيل من عميل' AND operation='OP-CAP' AND ifnull(void,'')<>'نعم'").get(); const r = D.withTest ? D.withTest(q) : q(); return { n: Number(r.c || 0), sum: Math.round(Number(r.s || 0) * 100) / 100 }; };

  // ١) عربون بدون POD — مسموح
  const r1 = await pay(Math.round(cap * 0.1 * 100) / 100);
  ok(r1.status === 200, '١) عربون ١٠٪ بدون POD ⇒ ٢٠٠ (الـPOD مش شرط للتحصيل)', r1.status + ' ' + String((r1.json && r1.json.error) || '').slice(0, 200));

  // ٢) دفعة بعد التحميل بدون POD — مسموح
  const r2 = await pay(Math.round(cap * 0.5 * 100) / 100);
  ok(r2.status === 200, '٢) دفعة ٥٠٪ بدون POD ⇒ ٢٠٠', r2.status + ' ' + String((r2.json && r2.json.error) || '').slice(0, 200));
  ok(collected().n === 2, '٢) قيدين تحصيل في الدفتر', JSON.stringify(collected()));

  // ٢ب) اعتماد التحصيل المسموح (عربون) بدون POD — القاعدة بتقول الـPOD للقفل النهائي بس،
  //     فلازم قيد التحصيل المسموح يتعمد من غير POD. لو الاعتماد مرفوض، التحصيل المسموح ده مش فلوس.
  const lrow = (D.withTest ? D.withTest(() => D.db.prepare("SELECT code FROM ledger WHERE type='تحصيل من عميل' AND operation='OP-CAP' ORDER BY id ASC LIMIT 1").get()) : null) || {};
  const ap = await H.call('POST', '/api/ledger/' + encodeURIComponent(String(lrow.code || 'X')) + '/approve', { cookie: ckA, body: { verified: true } });
  ok(ap.status === 200, '٢ب) اعتماد تحصيل مسموح (بدون POD) ⇒ ٢٠٠', ap.status + ' ' + String((ap.json && ap.json.error) || ap.body || '').slice(0, 220));

  // ٣) فوق المستحق بدون POD — مرفوض برسالة بتسمّي السبب والسقف
  const r3 = await pay(Math.round((cap - collected().sum) * 100) / 100 + 1);
  ok(r3.status === 400, '٣) مبلغ فوق المستحق بدون POD ⇒ ٤٠٠', r3.status + ' ' + String((r3.json && r3.json.error) || '').slice(0, 200));
  const em = String((r3.json && r3.json.error) || '');
  ok(/POD/.test(em) && /مسموح لحد/.test(em), '٣) الرسالة بتسمّي POD والسقف المسموح', em.slice(0, 160));
  ok(collected().n === 2, '٣) القيد المرفوض ماتسجلش', JSON.stringify(collected()));

  // ٤) لحد المستحق بالظبط — مسموح (الحد نفسه مش مرفوض)
  const r4 = await pay(Math.round((cap - collected().sum) * 100) / 100);
  ok(r4.status === 200, '٤) التحصيل لحد المستحق بالظبط ⇒ ٢٠٠ (السقف مفتوح عند الحد)', r4.status + ' ' + String((r4.json && r4.json.error) || '').slice(0, 200));
  const c4 = collected();
  ok(c4.n === 3 && Math.abs(c4.sum - cap) < 0.02, '٤) المتحصل = المستحق بالظبط', JSON.stringify(c4) + ' cap=' + cap);

  // ٥) جنيه واحد زيادة — مرفوض
  const r5 = await pay(1);
  ok(r5.status === 400, '٥) جنيه واحد فوق المستحق ⇒ ٤٠٠', r5.status);
  ok(collected().n === 3, '٥) ومفيش قيد رابع', JSON.stringify(collected()));

  // ٦) الإقفال لسه محتاج POD (الشرط النهائي) — القيد الكامل متحصل، والقفل من غير POD لازم يرفض
  const CL = await H.call('POST', '/api/operations/OP-CAP/close', { cookie: ck, body: {} });
  ok(CL.status >= 400, '٦) النقلة كاملة التحصيل وبدون POD ⇒ الإقفال مرفوض', CL.status + ' ' + String((CL.json && CL.json.error) || CL.body || '').slice(0, 200));

  H.done(null, { pass: checks - fails, fail: fails });
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); H.done(null, { pass: checks - fails, fail: fails + 1 }); });
