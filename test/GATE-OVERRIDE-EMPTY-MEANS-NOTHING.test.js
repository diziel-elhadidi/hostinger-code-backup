'use strict';
// ============================================================================
// GATE-OVERRIDE-EMPTY-MEANS-NOTHING — القايمة الفاضية مش منحة
//
// الخلفية (١ يناير ٢٠٢٧): `warngate.allowList()` كانت بترجّع أسماء المالك الأربعة لما القايمة
// فاضية — يعني أي مسؤول يفضّي `gate_override_allow` **بالقصد** عشان يقفل الاستثناءات،
// الكود كان بيرجّع المالك مسموح تلقائيًا. «القفل» ماكانش بيقفل.
// وقرار ٢٧٧: «مفيش منحة ⇒ مفيش استثناء، لا أدمن ولا مالك».
//
// السلوك المطلوب والمثبت هنا:
//   (أ) المفتاح **مش موجود** ⇒ زرعة واحدة بتنزّل ['elhadidi'] (عشان مفيش لحظة قفل للمالك).
//   (ب) القايمة **فيها** الاسم ⇒ مسموح.  وغير المذكور ⇒ مرفوض.
//   (ج) القايمة **[]** بالقصد ⇒ **مفيش حد**، والمالك نفسه مرفوض.
// ============================================================================
const H = require('./_evharness').boot('gateemptynothing');

(async () => {
  const D = H.D;
  const WG = require('../warngate');
  const GO = require('../gateoverride');

  // (أ) المفتاح مش موجود ⇒ الزرعة بتشتغل مرة واحدة
  //     (بنشيل المفتاح من الإعدادات وبنعيد تحميل الموديول عشان الزرعة تتحسب من أولها —
  //      أي نداء سابق على allowList في نفس العملية بيسيب العلامة شغالة.)
  D.db.prepare('DELETE FROM settings WHERE k=?').run(WG.ALLOW_KEY);
  delete require.cache[require.resolve('../warngate')];
  const WG2 = require('../warngate');
  const list = WG2.allowList();
  const after = D.getSettings()[WG2.ALLOW_KEY];
  const seeded = JSON.parse(typeof after === 'string' ? after : JSON.stringify(after || []));
  H.ok('GATE-OVERRIDE-EMPTY-MEANS-NOTHING · المفتاح الغايب اتعمّر بزرعة واحدة',
    Array.isArray(seeded) && seeded.indexOf('elhadidi') >= 0, 'after=' + JSON.stringify(after));
  H.ok('GATE-OVERRIDE-EMPTY-MEANS-NOTHING · والمالك بقى مذكور بالاسم', GO.has({ username: 'elhadidi' }) === true);
  H.ok('GATE-OVERRIDE-EMPTY-MEANS-NOTHING · وحساب عادي مش مذكور ⇒ مرفوض', GO.has({ username: 'someone.else' }) === false);
  H.ok('GATE-OVERRIDE-EMPTY-MEANS-NOTHING · والقايمة مش فاضية', list.length > 0, JSON.stringify(list));

  // (ب) القايمة فيها اسم واحد ⇒ هو بس
  D.setSetting(WG.ALLOW_KEY, ['elhadidi']);
  H.ok('GATE-OVERRIDE-EMPTY-MEANS-NOTHING · قايمة فيها اسم ⇒ المذكور مسموح', GO.has({ username: 'elhadidi' }) === true);
  H.ok('GATE-OVERRIDE-EMPTY-MEANS-NOTHING · وغير المذكور مرفوض', GO.has({ username: 'admin1' }) === false);

  // (ج) القايمة [] بالقصد ⇒ مفيش حد — ده العيب اللي اتصلح
  D.setSetting(WG.ALLOW_KEY, []);
  H.ok('GATE-OVERRIDE-EMPTY-MEANS-NOTHING · [] ⇒ المالك مرفوض (كان مسموح)', GO.has({ username: 'elhadidi' }) === false);
  H.ok('GATE-OVERRIDE-EMPTY-MEANS-NOTHING · [] ⇒ الأدمن مرفوض', GO.has({ username: 'admin1' }) === false);
  H.ok('GATE-OVERRIDE-EMPTY-MEANS-NOTHING · [] ⇒ allowList بترجّع فاضي', WG.allowList().length === 0, JSON.stringify(WG.allowList()));
  H.ok('GATE-OVERRIDE-EMPTY-MEANS-NOTHING · وoverrideAllowed بترجّع false للمالك', WG.overrideAllowed({ username: 'elhadidi' }) === false);

  // (د) الزرعة idempotent: القايمة الموجودة بأي قيمة مابتتلمسش
  D.setSetting(WG.ALLOW_KEY, ['someone.else']);
  WG.seedAllowOnce();
  const kept = D.getSettings()[WG.ALLOW_KEY];
  const keptArr = JSON.parse(typeof kept === 'string' ? kept : JSON.stringify(kept || []));
  H.ok('GATE-OVERRIDE-EMPTY-MEANS-NOTHING · القايمة الموجودة مابتتكتبش فوقها', keptArr.length === 1 && keptArr[0] === 'someone.else', JSON.stringify(keptArr));

  H.done();
})().catch((e) => { console.log('FAIL ' + ((e && e.stack) || e)); process.exit(1); });
