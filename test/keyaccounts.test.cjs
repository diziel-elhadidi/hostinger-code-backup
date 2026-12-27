'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// test/keyaccounts.test.cjs — WP-34 «كبار العملاء»: التصنيف، مدير الحساب وبديله، الضمانات مقابل السقف،
// مراجعة السقف باعتماد، اتفاقية مستوى الخدمة، خصم الحجم، وأولوية الإسناد.
// بيشتغل على قاعدة فاضية في .testdata-ka جوّه الشجرة — مش على تيست ولا برود.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert');

const DIR = path.join(__dirname, '..', '.testdata-ka');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

// حارس البيئة بيرفض أي مجلد بيانات بره test/prod — وده صح. الاختبار ده بيشتغل على قاعدة فاضية، فبنديله بديل.
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test',
    stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const KA = require('../keyaccounts');
const CG = require('../credit-gate');
const PR = require('../pricing');
const RC = require('../recommend');
require('../hr');   // جدول الإجازات (hr_leaves) — نفس الجدول اللي مدير الحساب بيقرا منه وقت الغياب

const U = {
  admin: { username: 'admin1', role: 'admin', name: 'مدير النظام' },
  sales: { username: 'sales1', role: 'sales', name: 'مبيعات' },
  exec: { username: 'exec1', role: 'executive', name: 'تنفيذي' },
};

let pass = 0, fail = 0;
function ok(cond, label, extra) { if (cond) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } }

async function callRoute(mod, p, method, u, body, query) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const mk = (code, dflt) => (m) => { const e = new Error(m || dflt); e.status = code; throw e; };
  const url = new URL('http://x/api/' + p.join('/') + (query ? ('?' + query) : ''));
  const req = { url: '/api/' + p.join('/'), method, headers: {} };
  try {
    const handled = await mod.route({ req, res, url, p, method, u, send, readBody: async () => body || {}, bad: mk(400, 'bad'), nf: mk(404, 'nf'), forbid: mk(403, 'forbid') });
    return { handled, status: res.status, payload: res.payload, error: null };
  } catch (e) {
    return { handled: true, status: e.status || 500, payload: null, error: e.message };
  }
}

const rowOf = (e, ret) => (typeof ret === 'number')
  ? D.db.prepare('SELECT * FROM "' + e + '" WHERE id=?').get(ret)
  : D.db.prepare('SELECT * FROM "' + e + '" WHERE code=?').get(String(ret));

(async () => {
  // ---- بيانات: موظفين + عميلين + عرض ونقلات (كلها في القاعدة الفاضية دي بس) ----
  const mgr = rowOf('employees', D.insert('employees', { name: 'سالم مدير الحساب', role: 'سيلز' }, 't'));
  const bak = rowOf('employees', D.insert('employees', { name: 'هدى البديلة', role: 'سيلز' }, 't'));
  const c1 = rowOf('parties', D.insert('parties', { name: 'شركة الدلتا للنقل', type: 'عميل مباشر', status: 'نشط', credit_limit: 10000, credit_days: 30 }, 't'));
  const c2 = rowOf('parties', D.insert('parties', { name: 'مصنع النيل', type: 'عميل مباشر', status: 'نشط', credit_limit: 0, credit_days: 0 }, 't'));
  const of1 = rowOf('offers', D.insert('offers', { client: c1.code, status: 'تم الاتفاق', price: 5000, trucks_needed: 1, date: '2026-12-01' }, 't'));
  for (let i = 0; i < 4; i++) D.insert('operations', { offer: of1.code, start_date: '2026-12-0' + (1 + i), status: 'تم التسليم', c_rate: 5000, tons: 30, on_time: i ? 'نعم' : 'لا' }, 't');

  // ١) من غير معايير: مفيش تصنيف آلي — واللوحة بتقول كده صريح
  let b = (await callRoute(KA, ['ka', 'board'], 'GET', U.sales)).payload;
  ok(b && b.criteria && b.criteria.set === false, 'قبل تسجيل المعايير: criteria.set = false (مفيش تصنيف مخترع)');
  ok(b && b.summary.unclassified === b.summary.total, 'قبل المعايير: كل العملاء غير مصنفين', JSON.stringify(b && b.summary));
  const met1 = (b.rows.find((r) => r.code === c1.code) || {}).metrics || {};
  ok(met1.trips90 === 4 && met1.ontime_pct === 75 && met1.revenue365 === 20000, 'أرقام العميل من compute: ٤ نقلات · التزام ٧٥٪ · حجم ٢٠٬٠٠٠', JSON.stringify(met1));

  // ٢) معايير التصنيف: المبيعات ممنوعة، والأدمن (معتمد الشروط) مسموح
  let r = await callRoute(KA, ['ka', 'criteria'], 'PUT', U.sales, { criteria: { A: { min_trips: 3 } } });
  ok(r.status === 403, 'المبيعات مش بتسجّل معايير التصنيف (403)', r.error || r.status);
  r = await callRoute(KA, ['ka', 'criteria'], 'PUT', U.admin, { criteria: { A: { min_trips: 3, min_ontime_pct: 70, min_revenue: 10000, max_overdue: 0 }, C: { min_trips: 1 } } });
  ok(r.status === 200 && r.payload && r.payload.set === true, 'الأدمن سجّل معايير A/B/C', r.error || JSON.stringify(r.payload));

  // ٣) التصنيف الآلي
  r = await callRoute(KA, ['ka', 'classify'], 'POST', U.sales, {});
  ok(r.status === 403, 'تشغيل التصنيف الآلي للإدارة (403 للمبيعات)', r.error || r.status);
  r = await callRoute(KA, ['ka', 'classify'], 'POST', U.admin, {});
  const t1 = rowOf('parties', c1.code);
  ok(r.status === 200 && t1.tier === 'A', 'التصنيف الآلي حطّ العميل الكبير على A', 'tier=' + t1.tier + ' ' + (r.error || ''));
  ok(D.db.prepare('SELECT count(*) c FROM ka_tier_log WHERE party=?').get(c1.code).c >= 1, 'كل تصنيف بيتسجل في ka_tier_log');

  // ٤) أولوية الإسناد
  const pr1 = KA.priorityOf(c1.code);
  ok(pr1.tier === 'A' && pr1.rank === 1, 'أولوية الإسناد: عميل A رتبته ١', JSON.stringify(pr1));
  ok(KA.priorityOf(c2.code).rank === 9, 'العميل غير المصنف آخر الأولويات (٩)');

  // ٥) تصنيف يدوي: بسبب إجباري وبيتحفظ ومش بيتغيّر بالآلي
  r = await callRoute(KA, ['ka', 'tier'], 'POST', U.sales, { party: c1.code, tier: 'B', reason: 'قرار مبيعات' });
  ok(r.status === 403, 'التصنيف اليدوي للإدارة (403 للمبيعات)', r.error || r.status);
  r = await callRoute(KA, ['ka', 'tier'], 'POST', U.admin, { party: c1.code, tier: 'B' });
  ok(r.status === 400, 'تصنيف يدوي من غير سبب = ٤٠٠', r.error || r.status);
  r = await callRoute(KA, ['ka', 'tier'], 'POST', U.admin, { party: c1.code, tier: 'B', reason: 'اتفاق سنوي — اعتماد المدير التنفيذي' });
  const t2 = rowOf('parties', c1.code);
  ok(r.status === 200 && t2.tier === 'B' && t2.tier_mode === 'يدوي', 'التصنيف اليدوي B محفوظ على العميل بـ tier_mode=يدوي', 'tier=' + t2.tier + ' mode=' + t2.tier_mode);
  await callRoute(KA, ['ka', 'classify'], 'POST', U.admin, {});
  ok(rowOf('parties', c1.code).tier === 'B', 'التصنيف الآلي مش بيدوس على التصنيف اليدوي');

  // ٦) مدير الحساب + البديل وقت الغياب
  r = await callRoute(KA, ['ka', 'manager'], 'POST', U.sales, { party: c1.code, manager: 'EM-XXX', backup: '', scope: 'الحساب كامل' });
  ok(r.status === 400, 'مدير حساب مش موظف مسجل = ٤٠٠', r.error || r.status);
  r = await callRoute(KA, ['ka', 'manager'], 'POST', U.sales, { party: c1.code, manager: mgr.code, backup: bak.code, scope: 'المبيعات والتحصيل' });
  ok(r.status === 200, 'اتعيّن مدير الحساب وبديله', r.error || '');
  let mg = KA.managerOf(rowOf('parties', c1.code));
  ok(mg.manager === mgr.code && mg.active === mgr.code, 'المدير هو المسؤول في الأيام العادية', JSON.stringify(mg));
  D.db.prepare("INSERT INTO hr_leaves(emp,kind,from_date,to_date,days,status,requested_by,created_at) VALUES(?,?,?,?,?,?,?,?)")
    .run(mgr.code, 'سنوية', '2026-12-01', '2026-12-31', 31, 'موافق عليها', 't', D.now());
  mg = KA.managerOf(rowOf('parties', c1.code));
  ok(mg.on_leave === true && mg.active === bak.code, 'وقت إجازة المدير المعتمدة البديل بيتولى الحساب تلقائيًا', JSON.stringify(mg));

  // ٧) الضمانات مقابل السقف
  let ev = CG.evaluate(c1.code, 9000, { payTerms: 'بعد 30 يوم' });
  // 046 (قرار محمد 2026-12-22): السقف بقى معلومة للمعاينة بس — مفيش منع ومفيش موافقة مدير.
  //   الحساب بيفضل صح (over=true)، واللي اتغير إنه مابيوقفش إصدار فاتورة ولا نقلة.
  // ٠٤٦: بوابة الائتمان مابقاش فيها حكم منع أصلاً — مفيش block ولا ok=false. الحساب للمعلومة بس.
  ok(ev && ev.limit === 10000 && ev.after === 29000 && ev.over === true && typeof ev.block === 'undefined',
    'من غير ضمان: السقف ١٠٬٠٠٠ والالتزام ٢٩٬٠٠٠ — over=true للمعلومة، ومفيش حكم منع في البوابة', JSON.stringify(ev && { over: ev.over, limit: ev.limit, after: ev.after, block: ev.block }));
  r = await callRoute(KA, ['ka', 'credit-review'], 'POST', U.sales, { party: c1.code, new_limit: 10000 });
  ok(r.status === 400, 'طلب مراجعة السقف من غير سبب مكتوب = ٤٠٠', r.error || r.status);
  r = await callRoute(KA, ['ka', 'credit-review'], 'POST', U.sales, { party: c1.code, new_limit: 10000, new_days: 30, guarantee_kind: 'شيك', guarantee_amount: 25000, guarantee_exp: '2027-06-30', guarantee_ref: 'شيك 445', note: 'ضمان شيك ٢٥٬٠٠٠ مقابل السقف' });
  ok(r.status === 200 && r.payload && r.payload.status === 'بانتظار الاعتماد', 'طلب مراجعة السقف بيتسجل «بانتظار الاعتماد»', r.error || JSON.stringify(r.payload));
  const revId = r.payload.id;
  r = await callRoute(KA, ['ka', 'decide'], 'POST', U.sales, { id: revId, approve: true, note: 'محاولة' });
  ok(r.status === 403, 'اعتماد مراجعة السقف للمعتمد بس (403 للمبيعات)', r.error || r.status);
  r = await callRoute(KA, ['ka', 'decide'], 'POST', U.admin, { id: revId, approve: true, note: 'موافق' });
  const afterApprove = rowOf('parties', c1.code);
  ok(r.status === 200 && +afterApprove.guarantee_amount === 25000 && afterApprove.guarantee_kind === 'شيك', 'الاعتماد طبّق الضمان على العميل', JSON.stringify({ k: afterApprove.guarantee_kind, a: afterApprove.guarantee_amount }));
  ev = CG.evaluate(c1.code, 9000, { payTerms: 'بعد 30 يوم' });
  // 046: الضمان مابقاش يوسّع سقف الائتمان — الحد فضل زي ما هو في الداتا، والقيمة مالهاش أثر على الإصدار.
  ok(ev && ev.limit === 10000 && ev.over === true && !('ceiling' in ev) && !('guarantee' in ev),
    'قرار ٠٤٦: مفيش سقف موسّع بالضمان — الحد من بيانات العميل بس (١٠٬٠٠٠) والالتزام بره السقف', JSON.stringify(ev && { limit: ev.limit, over: ev.over, has_ceiling: 'ceiling' in ev }));
  D.db.prepare("UPDATE parties SET guarantee_exp='2026-01-01' WHERE code=?").run(c1.code); D.bump();
  ev = CG.evaluate(c1.code, 9000, { payTerms: 'بعد 30 يوم' });
  // 046: انتهاء الضمان مابيغيّرش أي رقم ومابيمنعش حاجة — الحالة نفسها قبل وبعد.
  ok(ev && ev.limit === 10000 && ev.over === true && !('ceiling' in ev),
    'قرار ٠٤٦: انتهاء الضمان مابيغيّرش أي رقم ومابيرجّعش سقف موسّع', JSON.stringify(ev && { limit: ev.limit, over: ev.over, has_ceiling: 'ceiling' in ev }));
  r = await callRoute(KA, ['ka', 'decide'], 'POST', U.admin, { id: revId, approve: true, note: 'تاني' });
  ok(r.status === 409, 'الطلب المحسوم مش بيتحسم تاني (409)', r.error || r.status);

  // ٨) اتفاقية مستوى الخدمة + المستند
  r = await callRoute(KA, ['ka', 'sla'], 'PUT', U.sales, { sla: { B: { resp_hours: 4 } } });
  ok(r.status === 403, 'مهل الـSLA يعتمدها معتمد الشروط (403 للمبيعات)', r.error || r.status);
  r = await callRoute(KA, ['ka', 'sla'], 'PUT', U.admin, { sla: { A: { resp_hours: 2, exec_days: 1, penalty_pct: 5 }, B: { resp_hours: 4, exec_days: 2, penalty_pct: 3 } } });
  ok(r.status === 200 && r.payload.set === true, 'اتسجلت مهل الرد والتنفيذ والجزاءات لكل تصنيف', r.error || '');
  let doc = (await callRoute(KA, ['ka', 'sla-doc'], 'GET', U.sales, null, 'party=' + encodeURIComponent(c1.code))).payload;
  ok(doc && doc.tier === 'B' && doc.html.includes('مهلة الرد') && doc.blanks.length === 0, 'مستند الاتفاقية بيطبع مهل التصنيف B من غير خانات فاضية', JSON.stringify({ tier: doc && doc.tier, blanks: doc && doc.blanks }));
  D.db.prepare("UPDATE parties SET tier='C', tier_mode='يدوي' WHERE code=?").run(c2.code);
  doc = (await callRoute(KA, ['ka', 'sla-doc'], 'GET', U.sales, null, 'party=' + encodeURIComponent(c2.code))).payload;
  ok(doc && doc.blanks.length === 3 && doc.html.includes('بقرار محمد'), 'تصنيف من غير مهل مسجلة: المستند بيطبع الخانة «بقرار محمد» بدل رقم مخترع', JSON.stringify(doc && doc.blanks));

  // ٩) خصم الحجم التراكمي (الحساب في pricing.js)
  ok(PR.kaDiscount(20000, []).pct === 0, 'من غير شرائح: خصم الحجم صفر (مفيش نسبة مخترعة)');
  const d1 = PR.kaDiscount(20000, [{ from_egp: 0, pct: 2 }, { from_egp: 100000, pct: 5 }]);
  ok(d1.pct === 2, 'حجم ٢٠٬٠٠٠ ج.م وقع على شريحة ٢٪', JSON.stringify(d1));
  ok(PR.kaDiscount(150000, [{ from_egp: 0, pct: 2 }, { from_egp: 100000, pct: 5 }]).pct === 5, 'حجم ١٥٠٬٠٠٠ ج.م وقع على شريحة ٥٪');
  r = await callRoute(KA, ['ka', 'volume'], 'PUT', U.admin, { tiers: [{ from_egp: 0, pct: 2 }, { from_egp: 100000, pct: 5 }] });
  ok(r.status === 200, 'شرائح الحجم اتسجلت من الشاشة', r.error || '');

  // ١٠) أولوية الإسناد في ترشيح الشاحنات (قايمة الطلبات)
  D.db.prepare('INSERT INTO rec_requests(at,asked_by,client,cargo,tons,from_place,to_place,trucks_count,note) VALUES(?,?,?,?,?,?,?,?,?)').run(D.now(), 'sales1', c2.code, 'GEN', 20, '', '', 1, 'طلب عميل صغير');
  D.db.prepare('INSERT INTO rec_requests(at,asked_by,client,cargo,tons,from_place,to_place,trucks_count,note) VALUES(?,?,?,?,?,?,?,?,?)').run(D.now(), 'sales1', c1.code, 'GEN', 20, '', '', 1, 'طلب عميل كبير');
  r = await callRoute(RC, ['recommend'], 'GET', U.sales, null);
  const rows = (r.payload && r.payload.rows) || [];
  ok(rows.length >= 2 && rows[0].client === c1.code && rows[0].ka && rows[0].ka.rank < rows[1].ka.rank, 'طلب العميل الكبير (B) طالع قبل طلب العميل الأصغر (C) في قايمة الترشيح', JSON.stringify(rows.map((x) => ({ c: x.client, r: x.ka && x.ka.rank }))));

  // ١١) لوحة المدراء
  r = await callRoute(KA, ['ka', 'managers'], 'GET', U.exec, null);
  ok(r.status === 200 && (r.payload.rows || []).some((m) => m.manager === bak.code), 'لوحة المدراء بتحسب حسابات البديل وقت غياب المدير', JSON.stringify((r.payload && r.payload.rows || []).map((m) => m.manager)));

  console.log('\n' + (fail ? 'FAILED' : 'PASSED') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
