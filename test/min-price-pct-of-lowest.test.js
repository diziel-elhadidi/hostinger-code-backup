'use strict';
// ============================================================================
// MIN-PRICE-PCT — الحد الأدنى للسعر نسبة من أقل سعر مسجّل للوجهة، مش رقم ثابت.
//   مصدر القرار: محمد ٢٨ ديسمبر ٧:٤٧م — «الحد الأدنى للسعر: نسبة، مش رقم ثابت — ٨٥٪ من أقل
//   سعر مسجّل للوجهة. خليه إعداد قابل للتغيير، وميحطش رقم غير من كلامه.»
//   المقيس: ٨٥٪ افتراضيًا · الإعداد بيغيّرها · صف price_floors الصريح بيسبقها ·
//   مفيش سعر مسجّل ⇒ مفيش حد أدنى (مش صفر يمنع كل حاجة).
//   node test/min-price-pct-of-lowest.test.js
// ============================================================================
const H = require('./_evharness').boot('minpricepct');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'MIN-PRICE-PCT: ' + l, x);
const D = H.D, ins = H.ins;
const PP = require('../pricepolicy');

const mkOffer = (code, to, price, status) => ins('offers', { code: code, date: '2026-12-10', client: 'CL-MP', from_place: 'القاهرة', to_place: to, status: status || 'تم الاتفاق', tons: 20, trucks_needed: 1, price: price, unit_price: null, currency: 'جنيه', s_currency: 'جنيه', is_test: 0 });
ins('parties', { code: 'CL-MP', type: 'عميل مباشر', name: 'عميل الحد', status: 'نشط', approval: 'معتمد', credit_limit: 0, credit_days: 0 });
mkOffer('OF-MP1', 'أسوان', 10000);
mkOffer('OF-MP2', 'أسوان', 9000);
mkOffer('OF-MP3', 'أسوان', 5000, 'مرفوض');   // مرفوض مش أساس
D.bump();

// ١) الأساس = أقل سعر **متفق عليه** للوجهة (٩٠٠٠ مش ٥٠٠٠)
H.ok(PP.lowestRecordedFor({ to_place: 'أسوان' }) === 9000, 'أقل سعر مسجّل للوجهة = ٩٠٠٠ (المرفوض مش أساس)', PP.lowestRecordedFor({ to_place: 'أسوان' }));

// ٢) النسبة الافتراضية ٨٥٪
H.ok(PP.minPct() === 85, 'النسبة الافتراضية ٨٥٪ (رقم محمد)', PP.minPct());
const mn = PP.minFor({ to_place: 'أسوان' });
H.ok(mn && mn.min_price === 7650 && mn.source === 'pct_of_lowest', 'الحد الأدنى = ٨٥٪ × ٩٠٠٠ = ٧٦٥٠', mn);

// ٣) البوابة بترفض تحت الحد وتقبل فوقه
const low = PP.gate({ to_place: 'أسوان', price: 7000 });
H.ok(low.ok === false && low.code === 'BELOW_MIN', 'سعر ٧٠٠٠ أقل من ٧٦٥٠ ⇒ مرفوض BELOW_MIN', low.code);
const hi = PP.gate({ to_place: 'أسوان', price: 8000 });
H.ok(hi.code !== 'BELOW_MIN', 'سعر ٨٠٠٠ فوق الحد ⇒ بيعدي من فحص الحد', hi.code);

// ٤) الإعداد بيغيّر النسبة
D.setSetting('min_price_pct', 90);
const mn90 = PP.minFor({ to_place: 'أسوان' });
H.ok(mn90 && mn90.min_price === 8100, 'بعد تغيير الإعداد لـ٩٠٪: الحد ٨١٠٠', mn90);
H.ok(PP.gate({ to_place: 'أسوان', price: 8000 }).code === 'BELOW_MIN', '٨٠٠٠ أقل من ٨١٠٠ ⇒ مرفوض بعد التغيير');

// ٥) مفيش سعر مسجّل ⇒ مفيش حد أدنى (مش صفر)
H.ok(PP.minFor({ to_place: 'مرسى مطروح' }) === null, 'وجهة مالهاش سعر مسجّل ⇒ مفيش حد أدنى', PP.minFor({ to_place: 'مرسى مطروح' }));

// ٦) صف price_floors الصريح بيسبق النسبة
try { PP.upsertFloor({ to_place: 'أسوان', min_price: 9500, unit: 'نقلة', by: 'mgr1' }); } catch (e) {}
const mnRow = PP.minFor({ to_place: 'أسوان' });
H.ok(mnRow && mnRow.source === 'floor_row' && mnRow.min_price === 9500, 'صف الحد الصريح بيسبق نسبة ٩٠٪', mnRow && { s: mnRow.source, p: mnRow.min_price });

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
