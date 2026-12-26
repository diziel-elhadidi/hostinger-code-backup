'use strict';
// ============================================================================
// DEPOSIT-GATE-NEVER-BLOCKS — بوابة العربون مايفتحهاش ترحيل بيتكرر
//   العيب: payplan.migrate كان بيتنفّذ تاني (حتى بـforce) فبيعلّم كل نقلة شغالة
//   وقتها «معفية من العربون» — يعني البوابة تتسدّ بالسكوت: ١٢٨ من ١٢٨ معفية.
//   القياس (بند حارس — عدد صفوف قبل/بعد):
//     (١) الترحيل الأول بيعلّم النقلات الشغالة وقتها، والبوابة بتمنع نقلة جديدة.
//     (٢) إعادة الترحيل مرفوضة: صفوف الإعفاء **قبل = بعد**، وسطر تدقيق بالرفض.
//     (٣) النقلة الجديدة فضلت ممنوعة بعد محاولة الإعادة.
//     (٤) بعد سداد العربون بتعدي.
//   الإصلاح: f50eba80 · الأب: f50eba80^
//   node test/deposit-gate-never-blocks.named.test.cjs
// ============================================================================
const H = require('./_ujops');
const { D } = H.boot('depgate-named');
let pass = 0, fail = 0;
const CODE = 'DEPOSIT-GATE-NEVER-BLOCKS';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const s = H.seed(D);
const PP = require('../payplan');
PP.ensure();
const gCount = () => { try { return Number(D.db.prepare('SELECT COUNT(*) AS n FROM dz_payplan_grandfather').get().n) || 0; } catch (e) { return -1; } };
const refusals = () => { try { return D.db.prepare("SELECT * FROM audit WHERE action='payplan_backfill_refused'").all(); } catch (e) { return []; } };

// (١) الترحيل الأول
const m1 = PP.migrate({ by: 'test' });
ok('الترحيل الأول اشتغل وعلّم النقلات الشغالة', m1 && m1.skipped === false && Number(m1.grandfathered) >= 1, m1);
const g1 = gCount();
ok('صفوف الإعفاء بعد الترحيل الأول أكبر من صفر', g1 >= 1, 'rows=' + g1);
ok('وضع البوابة الافتراضي = منع', PP.mode() === 'block', PP.mode());

// نقلة جديدة شغالة بعد الترحيل — دي اللي إعادة الترحيل كانت هتعفيها
const op2 = H.code(D.insert('operations', { offer: s.offer, client: s.client, supplier: s.supplier, truck: s.truck, driver: s.driver, status: 'جاري التنفيذ', start_date: '2026-12-26', c_rate: 5000, s_rate: 4000, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' }, 'test'));
ok('النقلة الجديدة مش معفية قبل الإعادة', PP.isGrandfathered(op2) === false, '');
const before = PP.canStart(op2, {});
ok('نقلة جديدة بدون عربون = ممنوعة', before && before.ok === false && before.mode === 'block', before);

// (٢) إعادة الترحيل مرفوضة — العدّاد مايتغيّرش
const m2 = PP.migrate({ by: 'test-again', force: true });
ok('إعادة الترحيل مرفوضة حتى مع force', m2 && m2.skipped === true && m2.refused === true, m2);
const g2 = gCount();
ok('صفوف الإعفاء قبل = بعد (مفيش إعفاء بالسكوت)', g2 === g1, 'before=' + g1 + ' after=' + g2);
ok('سطر تدقيق بالرفض مكتوب', refusals().length >= 1, 'rows=' + refusals().length);

// (٣) البوابة لسه ماسكة
ok('النقلة الجديدة فضلت مش معفية', PP.isGrandfathered(op2) === false, '');
const after2 = PP.canStart(op2, {});
ok('النقلة الجديدة لسه ممنوعة بعد محاولة الإعادة', after2 && after2.ok === false, after2);

// (٤) بعد سداد العربون بتعدي
const dep = PP.planFor(op2).find((x) => x.key === 'deposit');
PP.mark(dep.id, PP.ST.paid, { note: 'اختبار' });
const paid = PP.canStart(op2, {});
ok('بعد سداد العربون بتعدي', paid && paid.ok === true && !paid.grandfathered, paid);

console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
