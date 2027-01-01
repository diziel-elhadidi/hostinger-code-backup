// TRUCK-JARAR-DEST — الجرار ممنوع على السودان ودول الخليج (قرار محمد ١ يناير ٢٠٢٧)
// «تسعير الجرار زي التريلا بس فيه اماكن بتمنعه منها السودان والخليج»
// التيست بيقيس السلوك (قرار منع/سماح) مش شكل الكود.
const assert = require('assert');
const R = require('../truckroutes');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const KHARTOUM = { to_lat: 15.5007, to_lng: 32.5599 };   // السودان
const RIYADH = { to_lat: 24.7136, to_lng: 46.6753 };      // السعودية
const TRIPOLI = { to_lat: 32.8872, to_lng: 13.1913 };     // ليبيا
const MATRUH = { to_lat: 31.3543, to_lng: 27.2373 };      // مرسى مطروح
const CAIRO = { to_lat: 30.0444, to_lng: 31.2357 };       // القاهرة

const JARAR = 'جرار';
const TRAILER = 'تريلا';

// ١) جرار + السودان ⇒ منع
{ const r = R.checkDest(JARAR, KHARTOUM);
  ok(r.blocked === true && r.iso === 'SD', '١) جرار + السودان ⇒ منع', r); }

// ٢) جرار + السعودية ⇒ منع
{ const r = R.checkDest(JARAR, RIYADH);
  ok(r.blocked === true && r.iso === 'SA', '٢) جرار + السعودية ⇒ منع', r); }

// ٣) جرار + ليبيا ⇒ مسموح
{ const r = R.checkDest(JARAR, TRIPOLI);
  ok(r.ok === true && r.blocked === false && r.iso === 'LY', '٣) جرار + ليبيا ⇒ مسموح', r); }

// ٤) جرار + مرسى مطروح ⇒ مسموح
{ const r = R.checkDest(JARAR, MATRUH);
  ok(r.ok === true && r.blocked === false && r.iso === 'EG', '٤) جرار + مرسى مطروح ⇒ مسموح', r); }

// ٥) تريلا + السودان ⇒ مسموح (التريلا مالهاش قيد على أي وجهة)
{ const r = R.checkDest(TRAILER, KHARTOUM);
  ok(r.ok === true && r.blocked === false, '٥) تريلا + السودان ⇒ مسموح', r); }

// ٦) باقي دول الخليج الستة كلهم ممنوعين على الجرار (المجموع ٧ مع السعودية)
//    ملاحظة مقيسة: geo-guard بيرجّع null على المدن الساحلية (أبوظبي جزيرة، الكويت على الخليج)
//    ⇒ الإحداثيات لوحدها مش كفاية هناك، والنص الحر هو اللي بيمسكها. على الإنشاء ده مش ثغرة
//    لأن العميل بياخد الإحداثيات إجباري + الدولة إجباري للنقل الدولي (portal.js:2700).
for (const [name, pt, txt] of [
  ['الإمارات', { to_lat: 24.4539, to_lng: 54.3773 }, 'الإمارات'],
  ['الكويت', { to_lat: 29.3759, to_lng: 47.9774 }, 'الكويت'],
  ['قطر', { to_lat: 25.2854, to_lng: 51.5310 }, 'قطر'],
  ['البحرين', { to_lat: 26.2285, to_lng: 50.5860 }, 'البحرين'],
  ['عُمان', { to_lat: 23.5880, to_lng: 58.3829 }, 'عُمان']]) {
  const r = R.checkDest(JARAR, Object.assign({ country: txt }, pt));
  ok(r.blocked === true, '٦) جرار + ' + name + ' ⇒ منع', r);
}

// ٦ب) نفس الدول بالنص بس (من غير إحداثيات) ⇒ المنع لسه شغال
for (const txt of ['الإمارات', 'الكويت', 'قطر', 'البحرين', 'عُمان', 'السعودية']) {
  const r = R.checkDest(JARAR, { country: txt });
  ok(r.blocked === true, '٦ب) جرار + «' + txt + '» نص بس ⇒ منع', r);
}

// ٧) جنوب السودان مسموح (افتراضي معلَّم — محمد قال «السودان»)
{ const r = R.checkDest(JARAR, { to_lat: 4.8594, to_lng: 31.5713 });   // جوبا
  ok(r.blocked === false, '٧) جرار + جنوب السودان ⇒ مسموح (افتراضي)', r); }

// ٨) الإحداثيات الأول: نص «مصر» بس النقطة في السودان ⇒ المنع بيمشي على الإحداثيات
{ const r = R.checkDest(JARAR, Object.assign({ country: 'مصر' }, KHARTOUM));
  ok(r.blocked === true && r.src === 'geo', '٨) الإحداثيات بتغلب النص الحر', r); }

// ٩) مفيش إحداثيات + نص عربي صح ⇒ المنع بيمشي على النص
{ const r = R.checkDest(JARAR, { country: 'السودان' });
  ok(r.blocked === true && r.src === 'text', '٩) نص «السودان» من غير إحداثيات ⇒ منع', r); }

// ١٠) «سودان» من غير «ال» ⇒ لسه منع (المطابقة مش بالحرف)
{ const r = R.checkDest(JARAR, { country: 'سودان' });
  ok(r.blocked === true, '١٠) «سودان» من غير «ال» ⇒ منع', r); }

// ١١) وجهة مجهولة ⇒ مفيش منع، بس السبب مسجّل (مش عدّى كأنه اتفحص)
{ const r = R.checkDest(JARAR, {});
  ok(r.blocked === false && r.skipped === 'unknown_dest', '١١) وجهة مجهولة ⇒ مسموح مع سبب مسجّل', r); }

// ١٢) النوع مش جرار ⇒ مفيش قيد أصلًا
{ const r = R.checkDest('جامبو', KHARTOUM);
  ok(r.blocked === false && r.skipped === 'no_restriction', '١٢) نوع تاني ⇒ مفيش قيد', r); }

// ١٣) البوابة بترمي 400 برسالة عربية واضحة فيها «تريلا»
{ let err = null;
  try { R.assertTruckAllowedOnDest(JARAR, KHARTOUM, (m) => { const e = new Error(m); e.status = 400; return e; }); }
  catch (e) { err = e; }
  ok(!!err && err.status === 400 && /تريلا/.test(err.message), '١٣) البوابة ترمي 400 برسالة واضحة', err && err.message); }

// ١٤) البوابة بتعدّي الحالة المسموحة من غير ما ترمي
{ let threw = false;
  try { R.assertTruckAllowedOnDest(JARAR, MATRUH); } catch (e) { threw = true; }
  ok(!threw, '١٤) البوابة بتعدّي جرار + مطروح'); }

// ١٥) توثيق القيد المقيس: geo-guard بيفشل على المدن الساحلية — بيتطبع للمعلومة مش كفشل
{ const uae = R.destCountry({ to_lat: 24.4539, to_lng: 54.3773 });
  const kw = R.destCountry({ to_lat: 29.3759, to_lng: 47.9774 });
  console.log('⋯ ١٥) geo على أبوظبي = ' + JSON.stringify(uae) + ' · الكويت = ' + JSON.stringify(kw) + ' (ساحلية ⇒ النص بيمسكها)'); }

console.log(fail ? ('TRUCK-JARAR-DEST: ' + fail + ' فحص فاشل') : 'TRUCK-JARAR-DEST PASS');
process.exit(fail ? 1 : 0);
