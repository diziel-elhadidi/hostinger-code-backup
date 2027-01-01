'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// ============================================================================
// إثبات سلوك — UJ-CS-06 (بند ١٩٥) تقييمات العملاء (#/ratings)
//
// البند معناه: درجة القوة والالتزام بتتحسب من حركة النظام الفعلية (الشغل والسداد
// والمشاكل)، وبتظهر بسبب كل عامل. مش «الشاشة بتفتح».
// الاختبار بيقارن: الدرجة = متوسط مرجّح بالعوامل اللي رجعت فعلاً (حساب مستقل)،
// وعميل من غير أي حركة لازم يطلع «من غير تقييم» مش صفر.
// ============================================================================
const H = require('./_evharness').boot('rating');
const { ok, ins, call } = H;

const p2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const TODAY = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());
const MONTH = TODAY.slice(0, 7);
const addD = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

// عميل نشط: نقلتين مسلَّمتين في آخر ٩٠ يوم
ins('parties', { code: 'EV-C1', name: 'عميل نشط', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
// عميل جديد من غير أي حركة
ins('parties', { code: 'EV-C2', name: 'عميل جديد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('parties', { code: 'EV-S1', name: 'مورد', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T1', head_plate: 'EV-T1', status: 'في عملية', tons: 40, base_place: 'القاهرة', work_areas: 'القاهرة', type: 'قلاب', supplier: 'EV-S1', approval: 'معتمد', is_test: 0 });
ins('offers', { code: 'EV-OF1', date: addD(-20), client: 'EV-C1', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
ins('offers', { code: 'EV-OF2', date: addD(-10), client: 'EV-C1', from_place: 'القاهرة', to_place: 'أسوان', tons: 20, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
ins('operations', { code: 'EV-OP1', offer: 'EV-OF1', truck: 'EV-T1', status: 'تم التسليم', start_date: addD(-18), delivery_date: addD(-17), on_time: 'نعم', c_rate: 1000, s_rate: 800, qty_plan: 20, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد', is_test: 0, settled: 'لا' });
ins('operations', { code: 'EV-OP2', offer: 'EV-OF2', truck: 'EV-T1', status: 'تم التسليم', start_date: addD(-8), delivery_date: addD(-7), on_time: 'نعم', c_rate: 1000, s_rate: 800, qty_plan: 20, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد', is_test: 0, settled: 'لا' });

const admin = H.user('ev-admin', 'admin');
const C = H.sess(admin);

(async () => {
  H.T.item = 'UJ-CS-06 (١٩٥)';

  const r = await call('GET', '/api/rating?kind=clients', { cookie: C });
  ok('GET /api/rating?kind=clients بيرد ٢٠٠', r.status === 200, r.status + ' ' + r.body.slice(0, 200));
  const rows = (r.json && r.json.rows) || [];
  const c1 = rows.find((x) => x.code === 'EV-C1');
  ok('العميل النشط ظاهر في التقييم', !!c1, JSON.stringify(rows.map((x) => x.code)));
  ok('العميل اللي عليه حركة اتقيّم (rated)', c1 && c1.rated === true, c1 && JSON.stringify({ rated: c1.rated, score: c1.score }));
  ok('الدرجة بين ٠ و١٠٠', c1 && c1.score >= 0 && c1.score <= 100, c1 && c1.score);
  ok('الدرجة ليها تصنيف (قوي/جيد/متوسط/ضعيف)', c1 && ['قوي', 'جيد', 'متوسط', 'ضعيف'].includes(c1.label), c1 && c1.label);
  const fac = (c1 && c1.factors) || [];
  ok('العوامل ظاهرة بسببها', fac.length >= 2 && fac.every((f) => f.l && f.why), JSON.stringify(fac.map((f) => f.l)));
  const vol = fac.find((f) => f.l === 'حجم الشغل');
  ok('عامل «حجم الشغل» بيقول ٢ نقلة في آخر ٩٠ يوم', vol && String(vol.why).includes('2 نقلة في آخر 90 يوم'), vol && vol.why);
  // حساب مستقل: الدرجة = متوسط العوامل المرجّحة اللي رجعت
  const tw = fac.reduce((a, f) => a + (+f.w || 0), 0);
  const calc = tw ? Math.round(fac.reduce((a, f) => a + (+f.v) * (+f.w), 0) / tw) : null;
  ok('الدرجة = المتوسط المرجّح للعوامل (حساب مستقل)', c1 && calc === c1.score, JSON.stringify({ calc, score: c1 && c1.score }));

  const c2 = rows.find((x) => x.code === 'EV-C2');
  ok('عميل من غير أي حركة: مش متقيّم (مش صفر)', c2 && c2.rated === false && c2.score === null, c2 && JSON.stringify({ rated: c2.rated, score: c2.score }));
  ok('الملخص بيعدّ المتقيّمين', r.json && r.json.summary && r.json.summary.rated === 1, r.json && JSON.stringify(r.json.summary));

  H.done('rating');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
