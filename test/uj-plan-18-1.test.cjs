'use strict';
// test/uj-plan-18-1.test.cjs — UJ-PLAN-18.1 «تصريح ناقص أو منتهي» على الخطة.
// فرق موثّق (قرار main ٢٥ ديسمبر — يتسجل بند مفتوح): الرحلة بتطلب تنبيهات ٣٠/١٥/٧/يوم،
// والكود في الخطة بينفّذ ٧ أيام بس. التيست بيقيس اللي الكود بينفّذه فعلًا (٧) — مفيش تعديل كود.
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const kindOf = (r) => r.alerts.filter((x) => x.kind === 'تصريح');

const a = p.create('CL01', Object.assign({}, PLAN, { permit_req: 'مطلوب تصريح نقل', permit_exp: null }), 'c');
const ra = kindOf(p.checkRisks('CL01', a.id, 'c'));
ok(ra.length >= 1, 'تصريح مطلوب بلا تاريخ صلاحية → تنبيه', JSON.stringify(ra.map((x) => x.text)));
ok(ra.some((x) => /مفيش تاريخ صلاحية/.test(x.text || '')), 'التنبيه بيقول «مفيش تاريخ صلاحية مسجل»', JSON.stringify(ra.map((x) => x.text)));
ok(ra.some((x) => x.level === 'تحذير'), 'درجته «تحذير»', JSON.stringify(ra.map((x) => x.level)));

const b = p.create('CL01', Object.assign({}, PLAN, { permit_req: 'مطلوب تصريح ميناء', permit_exp: '2026-12-01' }), 'c');
const rb = kindOf(p.checkRisks('CL01', b.id, 'c'));
ok(rb.some((x) => /منتهي/.test(x.text || '')), 'تصريح فايت → «منتهي من …»', JSON.stringify(rb.map((x) => x.text)));
ok(rb.some((x) => x.level === 'خطر'), 'درجته «خطر» مش تحذير', JSON.stringify(rb.map((x) => x.level)));

const c = p.create('CL01', Object.assign({}, PLAN, { permit_req: 'مطلوب تصريح مصنع', permit_exp: '2026-12-25' }), 'c');
const rc = kindOf(p.checkRisks('CL01', c.id, 'c'));
ok(rc.some((x) => /هينتهي يوم/.test(x.text || '')), 'تصريح فاضل ≤ ٧ أيام → «هينتهي يوم …»', JSON.stringify(rc.map((x) => x.text)));
ok(rc.some((x) => x.level === 'تحذير'), 'درجته «تحذير»', JSON.stringify(rc.map((x) => x.level)));

const d = p.create('CL01', Object.assign({}, PLAN, { permit_req: 'لا تصاريح' }), 'c');
ok(kindOf(p.checkRisks('CL01', d.id, 'c')).length === 0, 'خطة «لا تصاريح» → مفيش تنبيه تصريح');

const cases = [{ n: 'فاضي', exp: null, w: /مفيش تاريخ/ }, { n: 'منتهي', exp: '2026-12-01', w: /منتهي/ }, { n: 'قريب', exp: '2026-12-25', w: /هينتهي/ }];
const got = cases.map((k) => { const plan = p.create('CL01', Object.assign({}, PLAN, { permit_req: 'مطلوب تصريح نقل', permit_exp: k.exp }), 'c'); return { n: k.n, hit: kindOf(p.checkRisks('CL01', plan.id, 'c')).some((x) => k.w.test(x.text || '')) }; });
ok(got.every((g) => g.hit), 'التلات حالات بتطلع مع بعض (فاضي · منتهي · ≤٧ أيام)', JSON.stringify(got));
finish();
