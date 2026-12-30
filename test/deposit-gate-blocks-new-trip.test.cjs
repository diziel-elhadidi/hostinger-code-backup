'use strict';
// test/deposit-gate-blocks-new-trip.test.cjs — DEPOSIT-GATE-NEVER-BLOCKS (٢٥ ديسمبر ٢٠٢٦).
// الشكوى: «بوابة العربون معفية ١٢٨ من ١٢٨ نقلة». الفحص: البوابة بتمنع النقلات الجديدة فعلًا،
// والإعفاء محصور في النقلات اللي كانت شغالة وقت الترحيل (قرار محمد ٢١ ديسمبر) — مش إعفاء عام.
const H = require('./_ujops');
const { D } = H.boot('depgate');
const t = H.harness();
const s = H.seed(D);
const PP = require('../payplan');
PP.ensure();
const m1 = PP.migrate({ by: 'test' });   // الترحيل الأول: بيعلّم النقلات الشغالة في اللحظة دي
t.ok(m1 && m1.skipped === false && m1.grandfathered >= 1, 'الترحيل الأول اشتغل وعلّم النقلات الشغالة', JSON.stringify(m1));

t.ok(PP.mode() === 'block', 'وضع بوابة العربون الافتراضي = منع', PP.mode());
t.ok(PP.isGrandfathered(s.op) === true, 'النقلة اللي كانت شغالة وقت الترحيل معفية (السبب الحقيقي لـ١٢٨/١٢٨)', '');
const g = PP.canStart(s.op, {});
t.ok(g.ok === true && g.grandfathered === true, 'النقلة المعفية بتعدي من غير عربون', JSON.stringify(g));

// نقلة جديدة بعد الترحيل: عربونها مش مدفوع ⇒ ممنوعة
const op2 = H.code(D.insert('operations', { offer: s.offer, client: s.client, supplier: s.supplier, truck: s.truck, driver: s.driver, status: 'جديد', start_date: '2026-12-26', c_rate: 5000, s_rate: 4000, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' }, 'test'));
t.ok(PP.isGrandfathered(op2) === false, 'النقلة الجديدة مش معفية', '');
const r1 = PP.canStart(op2, {});
t.ok(r1.ok === false && r1.mode === 'block', 'نقلة جديدة تمامًا بعد الترحيل وبدون عربون = ممنوعة', JSON.stringify(r1));
// إعادة الترحيل (حتى بـforce) مرفوضة — وإلا كانت هتعفي النقلة الجديدة دي وتسدّ البوابة
const m2 = PP.migrate({ by: 'test-again', force: true });
t.ok(m2 && m2.skipped === true && m2.refused === true, 'إعادة الترحيل مرفوضة حتى مع force (مفيش إعفاء جديد بالسكوت)', JSON.stringify(m2));
t.ok(PP.isGrandfathered(op2) === false, 'النقلة الجديدة فضلت مش معفية بعد محاولة إعادة الترحيل', '');

// بعد تسجيل العربون ⇒ بتعدي
const dep = PP.planFor(op2).find((x) => x.key === 'deposit');
PP.mark(dep.id, PP.ST.paid, { note: 'اختبار' });
const r2 = PP.canStart(op2, {});
t.ok(r2.ok === true && !r2.grandfathered, 'بعد سداد العربون النقلة بتعدي', JSON.stringify(r2));
t.done();
