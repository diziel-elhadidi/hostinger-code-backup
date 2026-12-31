'use strict';
// ============================================================================
// test/op-installments-1231.test.cjs
// ٣١ ديسمبر ٢٠٢٦ — قرار محمد ٤:١٤م: «احنا اللي هنفتح التقسيط للعميل ونكتب القواعد
//   في الاعدادات بتاعة الطلب».
//
//   • الإعدادات على **الطلب** (أعمدة على operations) — مش جدول جديد.
//   • الفتح والتعديل من الإدارة/المالية بس؛ العميل مالوش دور ولا مسار.
//   • كل تغيير بيتسجل في التدقيق: مين · امتى · القيم قبل وبعد.
//   • الخطة بتقرا من الطلب، والكتالوج العام قالب افتراضي بس.
//
//   node test/op-installments-1231.test.cjs
// ============================================================================
const H = require('./_evharness').boot('op-installments-1231');
const D = H.D;
const OP = require('../opinstall');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (a, b, l) => ok(String(a) === String(b), l, { got: a, want: b });

(async () => {
  // ---------- ١) الأعمدة والأساس ----------
  OP.ensure();
  const cols = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
  for (const c of ['inst_allowed', 'inst_count', 'inst_down_pct', 'inst_fee_pct', 'inst_dates', 'inst_set_by', 'inst_set_at']) {
    ok(cols.indexOf(c) >= 0, 'عمود ' + c + ' موجود على operations');
  }

  H.ins('parties', { code: 'CL-OPI', name: 'عميل تقسيط', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('operations', { code: 'OP-OPI', client: 'CL-OPI', client_name: 'عميل تقسيط', status: 'تم التسليم', approval: 'معتمد', c_rate: 61500, qty: 1, s_rate: 49500, is_test: 0 });
  D.bump();

  // ---------- ٢) الافتراضي: مقفول ----------
  const c0 = OP.cfgOf('OP-OPI');
  ok(c0.found === true, 'النقلة موجودة في إعدادات التقسيط');
  ok(c0.allowed === false, 'التقسيط مقفول افتراضيًا — مفيش فتح تلقائي');

  // ---------- ٣) الفتح من الإدارة + التدقيق ----------
  const r = OP.set('OP-OPI', { allowed: 'نعم', count: 4, down_pct: 25, fee_pct: 8, dates: ['2027-01-15', '2027-02-15', '2027-03-15', '2027-04-15'] }, { username: 'fin1' });
  eq(r.after.allowed, 'نعم', 'اتفتح على الطلب');
  eq(r.after.count, 4, 'عدد الأقساط ٤');
  eq(r.after.down_pct, 0.25, 'المقدم ٢٥٪ (اتحول من نسبة مئوية)');
  eq(r.after.fee_pct, 0.08, 'رسوم التقسيط ٨٪');
  const c1 = OP.cfgOf('OP-OPI');
  ok(c1.allowed === true && c1.count === 4 && c1.dates.length === 4, 'القراءة بترجّع نفس القواعد', c1);
  eq(c1.setBy, 'fin1', 'مين غيّر مسجّل على الطلب');
  ok(!!c1.setAt, 'وامتى مسجّل على الطلب');

  const aud = D.db.prepare("SELECT * FROM audit WHERE action='set_installments' AND code='OP-OPI' ORDER BY id DESC LIMIT 1").get();
  ok(!!aud, 'التغيير اتسجل في التدقيق');
  const det = (() => { try { return JSON.parse(aud.detail || '{}'); } catch (e) { return {}; } })();
  eq(det.before && det.before.allowed, 'لا', 'التدقيق فيه القيمة القديمة');
  eq(det.after && det.after.count, 4, 'والتدقيق فيه القيمة الجديدة');

  // ---------- ٤) تحقق صريح ----------
  let e1 = null; try { OP.set('OP-OPI', { allowed: 'نعم', count: 0 }, { username: 'fin1' }); } catch (e) { e1 = e; }
  ok(e1 && e1.status === 400, 'عدد أقساط صفر ⇒ رفض', e1 && e1.message);
  let e2 = null; try { OP.set('OP-OPI', { allowed: 'نعم', count: 4, dates: ['2027-01-15'] }, { username: 'fin1' }); } catch (e) { e2 = e; }
  ok(e2 && e2.status === 400, 'مواعيد أقل من عدد الأقساط ⇒ رفض', e2 && e2.message);
  let e3 = null; try { OP.set('OP-NOPE', { allowed: 'نعم' }, { username: 'fin1' }); } catch (e) { e3 = e; }
  ok(e3 && e3.status === 404, 'نقلة مش موجودة ⇒ 404', e3 && e3.message);

  // ---------- ٥) المسار: موظف بس ----------
  const fin = H.user('fin1', 'accountant'); const ckFin = H.sess(fin);
  const g1 = await H.call('GET', '/api/op-installments/OP-OPI', { cookie: ckFin });
  ok(g1.status === 200, 'المالية تقرا إعدادات التقسيط', g1.status);
  const sales = H.user('sales1', 'sales_mgr'); const ckS = H.sess(sales);
  const p1 = await H.call('PUT', '/api/op-installments/OP-OPI', { cookie: ckS, body: { allowed: 'نعم', count: 3 } });
  ok(p1.status === 403, 'غير المالية/الإدارة مايقدرش يفتح التقسيط', p1.status + ' ' + String(p1.body).slice(0, 120));
  const p2 = await H.call('PUT', '/api/op-installments/OP-OPI', { cookie: ckFin, body: { allowed: 'نعم', count: 6, down_pct: 0.3, fee_pct: 0.1 } });
  ok(p2.status === 200, 'المالية تفتح التقسيط وتكتب القواعد', p2.status + ' ' + String(p2.body).slice(0, 120));
  const c2 = OP.cfgOf('OP-OPI');
  ok(c2.count === 6 && c2.downPct === 0.3, 'القواعد اتحدّثت على الطلب', c2);

  // ---------- ٦) الخطة بتقرا من الطلب ----------
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'installments.js'), 'utf8');
  ok(/opinstall/.test(src), 'مسار إنشاء الخطة بيقرا إعدادات الطلب (opinstall)');
  ok(/opc\.allowed/.test(src) && /التقسيط مقفول على الطلب/.test(src), 'الطلب المقفول ⇒ الخطة مرفوضة برسالة واضحة');

  console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
  H.done(null, { pass: pass, fail: fail });
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
