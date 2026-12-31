'use strict';
// ============================================================================
// test/sales-quote-two-paths.test.js — بند SALES-QUOTE-TWO-PATHS «السيلز: مسارين للتسعير»
//   المسار (ب): تمرير الطلب للوكلاء/الملاك كطلب عرض سعر واختيار من عروضهم.
//   بيثبت على موديول salesrfq.js الحقيقي (راوت /api/rfq) ويرد على الأسئلة المفتوحة في البند:
//   التوزيع (الكل/مختارين) · ظهور العروض (للسيلز والتشغيل بس) · مدة الصلاحية · إشعار وصول الطلب.
// التشغيل: node test/sales-quote-two-paths.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const throws = (fn, re, l) => { let e = null; try { fn(); } catch (x) { e = x; } ok(!!e && (!re || re.test(e.message)), l, e && e.message); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rfq-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
const audits = [];
let clock = '2026-12-31T17:00:00Z';
const RQ = require('../salesrfq').setDb({ db, now: () => clock, audit: (u, a, e, c, d) => audits.push({ u, a, d }) });

// ١) التوزيع: الكل أو مجموعة مختارة
throws(() => RQ.create({}, { username: 'sales1' }), /الطلب \(offer\) مطلوب/, 'من غير طلب بيترفض');
throws(() => RQ.create({ offer: 'ORD-1' }, { username: 'sales1' }), /حدد التوزيع/, 'من غير تحديد توزيع بيترفض');
const r1 = RQ.create({ offer: 'ORD-1', all: true, due_at: '2027-01-05' }, { username: 'sales1' });
eq(r1.scope, 'all', 'التوزيع على الكل');
ok(r1.events.some(e => e.kind === 'توزيع'), 'وحدث التوزيع متسجل (إشعار وصول الطلب)', r1.events.map(e => e.kind));
const r2 = RQ.create({ offer: 'ORD-2', targets: ['AG-1', 'OW-2'] }, { username: 'sales1' });
eq(r2.scope, 'selected', 'التوزيع على مجموعة مختارة');
eq(r2.targets, 'AG-1,OW-2', 'والقايمة متسجلة');

// ٢) العروض: من المستهدفين بس في الطلب المختار
const q1 = RQ.addQuote(r1.id, { supplier: 'OW-9', price: 12000, valid_until: '2027-02-01' }, { username: 'ow9' });
eq(q1.quotes.length, 1, 'عرض وصل على الطلب الموزّع على الكل');
throws(() => RQ.addQuote(r2.id, { supplier: 'OW-9', price: 9000 }, { username: 'ow9' }), /مش من ضمن المستهدفين/, 'جهة مش مستهدفة ماينفعش تسعّر');
throws(() => RQ.addQuote(r2.id, { supplier: 'AG-1', price: 0 }, { username: 'ag1' }), /أكبر من صفر/, 'سعر صفر بيترفض');
const q2 = RQ.addQuote(r2.id, { supplier: 'AG-1', price: 9500, valid_until: '2027-01-20' }, { username: 'ag1' });
eq(q2.quotes.length, 1, 'العرض المستهدف اتقبل');

// ٣) مدة الصلاحية: عرض منتهي مايتختارش
const q3 = RQ.addQuote(r1.id, { supplier: 'OW-7', price: 11000, valid_until: '2027-01-02' }, { username: 'ow7' });
const expiredId = q3.quotes.find(q => q.supplier === 'OW-7').id;
clock = '2027-01-15T09:00:00Z';
throws(() => RQ.pick(r1.id, expiredId, { username: 'sales1' }), /انتهت صلاحيته/, 'اختيار عرض منتهي الصلاحية بيترفض');

// ٤) الاختيار: واحد بس والباقي مرفوض
const bestId = RQ.get(r1.id).quotes.find(q => q.supplier === 'OW-9').id;
const picked = RQ.pick(r1.id, bestId, { username: 'sales1' }, 'أرخص عرض سليم');
eq(picked.status, 'مختار', 'الطلب بقى «مختار»');
eq(picked.picked_quote, bestId, 'والعرض المختار متسجل');
eq(picked.pick_reason, 'أرخص عرض سليم', 'وسبب الاختيار متسجل');
const chosen = picked.quotes.find(q => q.id === bestId);
eq(chosen.status, 'مختار', 'العرض المختار حالته «مختار»');
ok(picked.quotes.filter(q => q.id !== bestId).every(q => q.status !== 'مقدّم'), 'باقي العروض اتقفلت', picked.quotes.map(q => q.status));
ok(audits.some(a => a.a === 'rfq_picked'), 'وفي تدقيق rfq_picked');
throws(() => RQ.pick(r1.id, bestId, { username: 'sales1' }), /مقفول/, 'مفيش اختيار تاني بعد ما اتحسم');
throws(() => RQ.addQuote(r1.id, { supplier: 'OW-9', price: 10000 }, { username: 'ow9' }), /مقفول/, 'ومفيش عروض جديدة بعد الحسم');

// ٥) القايمة وأفضل عرض
const lst = RQ.list({ status: 'مفتوح' });
eq(lst.count, 1, 'القايمة فيها الطلب المفتوح بس');
ok(lst.rows[0].quotes_count >= 1 && !!lst.rows[0].best, 'وبيوضّح عدد العروض وأرخص عرض', lst.rows[0].best && lst.rows[0].best.price);

// ٦) الراوت: الظهور للسيلز والتشغيل، والعميل ممنوع
function ctx(role, method, p, body) {
  const out = { status: 0, body: null };
  return {
    out, req: { url: '/api/rfq', headers: {} }, res: {}, p, method, u: { role, username: role + '1' },
    send: (res, code, b) => { out.status = code; out.body = b; }, readBody: async () => body || {},
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, nf: () => { const e = new Error('nf'); e.status = 404; throw e; }, bad: (m) => { const e = new Error(m); e.status = 400; throw e; }
  };
}
(async () => {
  const c1 = ctx('sales', 'POST', ['rfq'], { offer: 'ORD-3', all: true });
  ok(await RQ.route(c1) === true && c1.out.body.scope === 'all', 'السيلز بيفتح طلب عرض سعر من الراوت', c1.out.body && c1.out.body.scope);
  const c2 = ctx('operations', 'GET', ['rfq']);
  ok(await RQ.route(c2) === true && c2.out.body.count >= 1, 'التشغيل بيشوف الطلبات', c2.out.body && c2.out.body.count);
  const c3 = ctx('portal', 'GET', ['rfq']);
  let denied = null; try { await RQ.route(c3); } catch (e) { denied = e; }
  ok(!!denied && denied.status === 403, 'حساب العميل مايشوفش عروض الموردين (٤٠٣)', denied && denied.message);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
