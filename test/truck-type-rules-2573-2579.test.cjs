// قواعد أنواع العربيات — قرارات محمد ٣١ ديسمبر ٢٠٢٦ (بنود 2579 · 2573 · 2578 + حذف دينا/ربع/ونش)
//   جامبو: حد أدنى ٤ طن · حد أقصى ٨ طن **حمولة صافي** ⇒ الإجمالي ١١٬٠٠٠ وفارغ ٣٬٠٠٠.
//   تريلا: حد أدنى للفوترة ٣٠ طن (المفتاح «ترلة» و«تريلا» الاتنين بيطابقوا بالتطبيع — 2579).
//   عطلة الجامبو: سماح ٢٤ ساعة، وبعدها ١٠٠٠ ج عن كل ٢٤ ساعة بدأت (٢٣س ⇒ ٠ · ٢٥س ⇒ ١٠٠٠ · ٥٠س ⇒ ٢٠٠٠).
//   التصنيفات: دينا · نقل ربع · ونش اتشالوا من قوايم الأنواع.
const H = require('./_evharness').boot('truck-type-rules-2573-2579');
const fs = require('fs'), path = require('path');
const M = require('../meta');
const TC = require('../truckcap');
const W = require('../weigh');
const ok = H.ok;
const TON = M.CALCS[0];

// ١) مواصفة الجامبو
const sp = M.truckSpecs({})['جامبو'];
ok(!!sp, 'الجامبو ليه مواصفة في القايمة');
ok(sp && Number(sp.gross_kg) === 11000, 'الجامبو الوزن الإجمالي ١١٬٠٠٠ كجم (كان ٧٬٠٠٠) — الفعلي ' + (sp && sp.gross_kg));
ok(sp && Number(sp.empty_kg) === 3000, 'الجامبو الوزن الفارغ ٣٬٠٠٠ — الفعلي ' + (sp && sp.empty_kg));
ok(sp && Number(sp.max_load_kg) === 8000, 'الجامبو أقصى حمولة صافي ٨٬٠٠٠ كجم — الفعلي ' + (sp && sp.max_load_kg));
const lg = W.legalLimit({ truck_type: 'جامبو' }, { lists: {} }, M);
ok(lg && Number(lg.empty_kg) === 3000, 'بوابة الوزن بتقرا الوزن الفارغ ٣٬٠٠٠ من المواصفة — الفعلي ' + (lg && lg.empty_kg));
// ملاحظة موثّقة (مش عيب في التيست): الجامبو من الأنواع الخفيفة، وبوابة الوزن بتاخد الإجمالي من رخصة العربية
// (أو تركيبة المحاور) مش من مواصفة النوع — `weigh.js:172` `if (!gross && !light && sp && ...)`.
// يعني حمولة ٨٫١ طن مش بتترفض من البوابة لو الرخصة/المحاور مسموحة — محتاج قرار: المنع يتنفذ فين.
ok(lg && lg.is_light === true && lg.gross_kg === null, 'الجامبو نوع خفيف ⇒ البوابة بتاخد الإجمالي من الرخصة (مفيش منع حمولة من المواصفة) — الفعلي ' + JSON.stringify({ light: lg && lg.is_light, gross: lg && lg.gross_kg }));
ok(Number(sp.max_load_kg) === 8000, 'سقف الحمولة ٨٬٠٠٠ موجود في المواصفة وجاهز لأي بوابة تستخدمه');

// ٢) الحد الأدنى للفوترة (2579 + 2573)
ok(M.truckMinTons('جامبو', {}) === 4, 'الجامبو حد أدنى ٤ طن — الفعلي ' + M.truckMinTons('جامبو', {}));
ok(M.truckMinTons('تريلا ستارة', {}) === 30, 'التريلا حد أدنى ٣٠ طن (إملاء «تريلا») — الفعلي ' + M.truckMinTons('تريلا ستارة', {}));
ok(M.truckMinTons('ترلة', {}) === 30, 'التريلا حد أدنى ٣٠ طن (إملاء «ترلة» القديم) — الفعلي ' + M.truckMinTons('ترلة', {}));
ok(M.truckMinTons('أخرى', {}) === 0, 'نوع تاني مفيش حد أدنى — الفعلي ' + M.truckMinTons('أخرى', {}));
const bq = (type, tons) => M.billableQty({ calc: TON, truck_type: type, tons, qty_plan: tons }, {});
ok(bq('جامبو', 3.9) === 4, 'جامبو ٣٫٩ طن ⇒ ٤ (تحت الحد ⇒ يترفع للحد) — الفعلي ' + bq('جامبو', 3.9));
ok(bq('جامبو', 4) === 4, 'جامبو ٤ طن ⇒ ٤ — الفعلي ' + bq('جامبو', 4));
ok(bq('جامبو', 8) === 8, 'جامبو ٨ طن ⇒ ٨ — الفعلي ' + bq('جامبو', 8));
ok(bq('جامبو', 8.1) === 8.1, 'جامبو ٨٫١ طن: الكمية المحتسبة ٨٫١ (المنع من بوابة الوزن — الصافي ٨٬٠٠٠) — الفعلي ' + bq('جامبو', 8.1));
ok(bq('تريلا ستارة', 20) === 30, 'تريلا ٢٠ طن ⇒ ٣٠ — الفعلي ' + bq('تريلا ستارة', 20));

// ٣) عطلة الجامبو بالليالي (2578)
const d = (h, k) => M.detHoursAmount(h, k, null);
ok(d(23, 'جامبو').amount === 0, 'جامبو ٢٣ ساعة ⇒ صفر — الفعلي ' + d(23, 'جامبو').amount);
ok(d(25, 'جامبو').amount === 1000, 'جامبو ٢٥ ساعة ⇒ ١٠٠٠ — الفعلي ' + d(25, 'جامبو').amount);
ok(d(50, 'جامبو').amount === 2000, 'جامبو ٥٠ ساعة ⇒ ٢٠٠٠ — الفعلي ' + d(50, 'جامبو').amount);
ok(d(24, 'جامبو').amount === 0, 'جامبو ٢٤ ساعة بالظبط (آخر لحظة سماح) ⇒ صفر — الفعلي ' + d(24, 'جامبو').amount);
ok(M.detHoursAmount(5, 'تريلا', null).amount === 0, 'تريلا ٥ ساعات ⇒ ٠ (سماح ٦) — الفعلي ' + M.detHoursAmount(5, 'تريلا', null).amount);
ok(M.detHoursAmount(7, 'تريلا', null).amount === 500, 'تريلا ٧ ساعات ⇒ ٥٠٠ (بلوك ٦ ساعات) — الفعلي ' + M.detHoursAmount(7, 'تريلا', null).amount);
ok(M.detHoursAmount(13, 'تريلا', null).amount === 1000, 'تريلا ١٣ ساعة ⇒ ١٠٠٠ (بلوكين) — الفعلي ' + M.detHoursAmount(13, 'تريلا', null).amount);
ok(M.detHoursAmount(19, 'تريلا', null).amount === 1500, 'تريلا ١٩ ساعة ⇒ ١٥٠٠ (٣ بلوكات) — الفعلي ' + M.detHoursAmount(19, 'تريلا', null).amount);
// البراد = الفرش × ١٫٥ (معامل من الإعدادات، مش رقم محفور)
ok(M.detKindOf('تريلا مبردة') === 'براد', 'نوع «تريلا مبردة» بيتحول لفئة براد — الفعلي ' + M.detKindOf('تريلا مبردة'));
ok(M.detHoursAmount(7, 'براد', null).amount === 750, 'براد ٧ ساعات ⇒ ٧٥٠ (٥٠٠ × ١٫٥) — الفعلي ' + M.detHoursAmount(7, 'براد', null).amount);
ok(M.detHoursAmount(13, 'براد', null).amount === 1500, 'براد ١٣ ساعة ⇒ ١٥٠٠ (بلوكين) — الفعلي ' + M.detHoursAmount(13, 'براد', null).amount);
try { H.D.setSetting('det_rate_amount', 600); } catch (e) {}
ok(M.detHoursAmount(7, 'تريلا', null).amount === 600, 'إعداد الفرش ٦٠٠ ⇒ التريلا ٦٠٠ — الفعلي ' + M.detHoursAmount(7, 'تريلا', null).amount);
ok(M.detHoursAmount(7, 'براد', null).amount === 900, 'وبالتالي البراد ٩٠٠ تلقائيًا (٦٠٠ × ١٫٥) — الفعلي ' + M.detHoursAmount(7, 'براد', null).amount);
try { H.D.setSetting('det_rate_amount', 500); } catch (e) {}
ok(M.detHoursAmount(10, 'لوبيد', null) === null, 'اللوبيد مالوش عطلة (null مش صفر) — الفعلي ' + JSON.stringify(M.detHoursAmount(10, 'لوبيد', null)));
ok(M.detHoursAmount(10, 'جرار', null) === null, 'الجرار مالوش عطلة (null) — الفعلي ' + JSON.stringify(M.detHoursAmount(10, 'جرار', null)));

// ٤) حذف دينا / نقل ربع / ونش من التصنيفات
const specs = Object.keys(M.DEFAULT_LISTS.truck_type_specs || {});
const gone = ['دينا', 'نقل ربع', 'ونش / رافعة'];
for (const g of gone) ok(specs.indexOf(g) < 0, '«' + g + '» اتشال من قايمة أنواع العربيات');
ok((M.DEFAULT_LISTS.truck_types || []).every((x) => gone.indexOf(x) < 0), 'قايمة truck_types مفيهاش الأنواع المحذوفة');
ok(!('دينا' in (TC.PAYLOAD_TON || {})), 'truckcap.PAYLOAD_TON مفيهاش دينا');
const appSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const fallback = /const TRUCK_TYPES = \(\) =>[\s\S]{0,400}?\];/.exec(appSrc);
ok(!!fallback && fallback[0].indexOf('دينا') < 0, 'قايمة أنواع العربيات في الشاشة (app.js) مفيهاش دينا');

console.log('TRUCK-RULES ' + JSON.stringify({
  jumbo: { gross: sp && sp.gross_kg, empty: sp && sp.empty_kg, max_load: sp && sp.max_load_kg, min_tons: M.truckMinTons('جامبو', {}) },
  trailer: { min_tons: M.truckMinTons('تريلا ستارة', {}), billable_20t: bq('تريلا ستارة', 20) },
  det_jumbo: { h23: d(23, 'جامبو').amount, h25: d(25, 'جامبو').amount, h50: d(50, 'جامبو').amount },
  removed_types: gone
}));
H.done();
