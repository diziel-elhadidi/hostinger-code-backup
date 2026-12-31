'use strict';
// ============================================================================
// test/installments-debt-shutdown-and-plans.test.cjs
// ٣١ ديسمبر ٢٠٢٦ — ملف واحد للاتنين (قرار main):
//
// الجزء ٠) **الإقفال شغال:** `debt_plans` مقفول بقرار محمد (222124503: «مفيش ائتمان — شيل الكود
//   اللي بيكتب فيهم»). أي كتابة ⇒ ٤١٠ · `DEBT_PLANS_OFF`، والقراءة شغالة وبترجع فاضي.
//   الفحص ده مقصود إنه يصرخ لو حد فتح المسار بالغلط.
//
// الجزء ١) **التقسيط الجديد:** `installments.js` + إعدادات الطلب (`opinstall`) — خطة · جدول · سداد.
//   القواعد من الطلب، والكتالوج العام قالب افتراضي بس.
//
//   node test/installments-debt-shutdown-and-plans.test.cjs
// ============================================================================
const H = require('./_evharness').boot('installments-debt-shutdown-and-plans');
const D = H.D;
const OP = require('../opinstall');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (a, b, l) => ok(String(a) === String(b), l, { got: a, want: b });

(async () => {
  const fin = H.user('fin1', 'accountant'); const ck = H.sess(fin);
  const adm = H.user('adm1', 'admin'); const ckA = H.sess(adm);   // التفعيل والسداد بصلاحية أعلى
  // ٣١ ديسمبر ٢٠٢٦: التفعيل والسداد عليهم بوابة مالية (finpermit): الحساب لازم TOTP + منحة سارية.
  //   ده شرط المنتج نفسه — الاختبار بيجهّزه بدل ما يتخطاه.
  D.db.prepare("UPDATE users SET totp_enabled=1 WHERE LOWER(username)='adm1'").run();
  D.db.prepare("INSERT INTO fin_permits (username, capability, granted_by, granted_at, active) VALUES ('adm1','installments','owner',?,1)").run(D.now());
  D.bump();

  // ================= الجزء ٠: إقفال خطط الالتزام =================
  console.log('\n== ٠) debt_plans مقفول بقرار');
  const w = await H.call('POST', '/api/debt-plans', { cookie: ck, body: { party: 'CL-1', total: 3000, months: 3 } });
  eq(w.status, 410, 'الكتابة بترجع ٤١٠');
  ok(String(w.body).indexOf('DEBT_PLANS_OFF') >= 0, 'الكود DEBT_PLANS_OFF في الرد');
  const r = await H.call('GET', '/api/debt-plans', { cookie: ck });
  eq(r.status, 200, 'القراءة شغالة (٢٠٠)');
  const rj = (() => { try { return JSON.parse(String(r.body)); } catch (e) { return null; } })();
  ok(rj && (rj.plans || []).length === 0 && (rj.overdue || []).length === 0, 'والقراءة فاضية (مفيش خطط ولا متأخرات)', rj && Object.keys(rj));
  let modErr = null;
  try { require('../debtplans').createPlan({ party: 'CL-1', total: 3000, months: 3 }, fin); } catch (e) { modErr = e; }
  ok(modErr && modErr.code === 'DEBT_PLANS_OFF', 'وحتى على مستوى الموديول: الكتابة مرفوضة', modErr && modErr.code);

  // ================= الجزء ١: التقسيط الجديد =================
  console.log('\n== ١) التقسيط: خطة · جدول · سداد');
  D.setSetting('installments_enabled', true);
  // ٣١ ديسمبر ٢٠٢٦: بوابة «الأربع عيون» على تعديل المبالغ (db.js:1152) بتطلب موافقة تانية لما الفرق
  //   يعدي ٥٪. في الفحص بنوسّع الحدود عشان نقيس مسار التقسيط نفسه — البوابة ليها فحصها المستقل.
  D.setSetting('edit_approval_pct', 100000); D.setSetting('edit_approval_amount', 1000000000); D.bump();
  D.db.prepare("INSERT OR REPLACE INTO installment_offers (code, provider, method, tenor_months, fee_pct, calc_method, late_fee_pct, late_fee_grace, active, created_at, updated_at) VALUES ('OF-TPL','بنك','تقليدي',12,0.10,'gross_up',0.02,5,'نعم',?,?)")
    .run(D.now(), D.now());
  H.ins('parties', { code: 'CL-INS', name: 'عميل تقسيط', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('operations', { code: 'OP-INS', client: 'CL-INS', client_name: 'عميل تقسيط', status: 'تم التسليم', approval: 'معتمد', c_rate: 30000, qty: 1, s_rate: 24000, is_test: 0 });
  D.bump();

  // القواعد من الطلب: ٣ أقساط و٨٪ — مش ١٢ شهر و١٠٪ بتوع القالب
  OP.set('OP-INS', { allowed: 'نعم', count: 3, down_pct: 10, fee_pct: 8 }, { username: 'fin1' });

  const mk = await H.call('POST', '/api/installments/plans', { cookie: ck, body: { customer: 'CL-INS', offer: 'OF-TPL', cash: 30000, operation: 'OP-INS' } });
  eq(mk.status, 200, 'إنشاء الخطة اشتغل');
  const planCode = (() => { try { return JSON.parse(String(mk.body)).code; } catch (e) { return null; } })();
  ok(!!planCode, 'الخطة ليها كود — ' + planCode);
  const plan = D.db.prepare('SELECT * FROM installment_plans WHERE code=?').get(planCode);
  eq(Number(plan.tenor_months), 3, 'عدد الأقساط جه من إعدادات الطلب (٣) مش من القالب (١٢)');
  eq(Math.round(Number(plan.fee_pct) * 100), 8, 'ونسبة التقسيط من الطلب (٨٪)');

  const act = await H.call('POST', '/api/installments/plans/' + planCode + '/activate', { cookie: ckA, body: { deposit: 3000, date: '2027-01-05', due_day: 5 } });
  eq(act.status, 200, 'تفعيل الخطة وتسجيل المقدم');
  const sch = D.db.prepare('SELECT seq, due_date, amount, status FROM installment_schedule WHERE plan=? ORDER BY seq').all(planCode);
  eq(sch.length, 3, 'الجدول فيه ٣ أقساط');
  const sum = Math.round(sch.reduce((s, x) => s + Number(x.amount), 0) * 100) / 100;
  const planRow = D.db.prepare('SELECT financed_amount, financed_total FROM installment_plans WHERE code=?').get(planCode);
  eq(Number(planRow.financed_amount), 27000, 'الممول = ٣٠٬٠٠٠ − مقدم ٣٬٠٠٠');
  eq(sum, Math.round(Number(planRow.financed_total) * 100) / 100, 'مجموع الأقساط = إجمالي التمويل المسجّل على الخطة');
  ok(sum > 27000, 'والإجمالي أكبر من الممول (فيه رسوم) — ' + sum);
  ok(sch.every((x) => x.status === 'مستحق'), 'كل الأقساط مستحقة في الأول');

  const pay = await H.call('POST', '/api/installments/plans/' + planCode + '/pay', { cookie: ckA, body: { seq: 1 } });
  eq(pay.status, 200, 'تسجيل سداد القسط الأول');
  const s1 = D.db.prepare('SELECT status, paid_at FROM installment_schedule WHERE plan=? AND seq=1').get(planCode);
  eq(s1.status, 'مسدد', 'القسط الأول بقى مسدد');
  eq(String(s1.paid_at).slice(0, 10), D.now().slice(0, 10), 'وتاريخ السداد مسجّل بتاريخ النهاردة (مفيش سداد بتاريخ مستقبلي)');

  // طلب مقفول: الخطة مرفوضة
  H.ins('operations', { code: 'OP-INS2', client: 'CL-INS', client_name: 'عميل تقسيط', status: 'تم التسليم', approval: 'معتمد', c_rate: 20000, qty: 1, s_rate: 16000, is_test: 0 });
  D.bump();
  const mk2 = await H.call('POST', '/api/installments/plans', { cookie: ck, body: { customer: 'CL-INS', offer: 'OF-TPL', cash: 20000, operation: 'OP-INS2' } });
  eq(mk2.status, 403, 'طلب التقسيط مقفول عليه ⇒ الخطة مرفوضة (٤٠٣)');

  console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
  console.log('الجزء ٠ (إقفال debt_plans): ٥ فحوص · الجزء ١ (التقسيط: خطة · جدول · سداد): ١٤ فحص');
  H.done(null, { pass: pass, fail: fail });
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
