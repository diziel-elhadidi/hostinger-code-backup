'use strict';
// DEF-207 — المسار المخطط والفعلي (UJ-NEW-20): «مفيش أثر في الكود».
// اللي اتبنى: routeplan.js — الخطة (خط بين نقطة التحميل والتفريغ، وهو المرجع المتاح لأن مفيش مسار طرق
// محفوظ ولا خدمة توجيه)، والفعلي (نقاط track_points)، والانحراف (أقصى/متوسط بُعد + عدد النقاط اللي عدّت الحد).
// الرد بيقول planned_kind='straight' صريح، ولو البيانات ناقصة بيرجّع insufficient مش صفر مضلّل.
const path = require('path'); const os = require('os'); const fs = require('fs');
process.env.DATA_DIR = path.join(os.tmpdir(), 'dz-test-def207-' + process.pid);
const RP = require('../routeplan');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (x === undefined ? '' : ' — got ' + JSON.stringify(x))); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

console.log('DEF-207 — المسار المخطط والفعلي');

// ١) المسافة: القاهرة (30.0444, 31.2357) → الإسكندرية (31.2001, 29.9187) ≈ ١٨٠ كم
const CAI = { lat: 30.0444, lng: 31.2357 }, ALX = { lat: 31.2001, lng: 29.9187 };
ok('مسافة القاهرة–الإسكندرية في حدود 175–185 كم', near(RP.km(CAI, ALX), 180, 5), RP.km(CAI, ALX));

// ٢) الخطة: نقطتين + طول مستقيم + نوع الخطة صريح
const pl = RP.plan(CAI, ALX);
ok('الخطة فيها نقطتين', !!pl.from && !!pl.to);
ok('طول الخطة مستقيم ومعلَن', pl.straight_km > 0 && pl.planned_kind === 'straight', pl);
ok('خطة بنقطة ناقصة ⇒ insufficient ومش رقم مضلّل', RP.plan(CAI, null).straight_km === null && RP.plan(CAI, null).insufficient === 'missing_place');

// ٣) الفعلي: مجموع أطوال القطع بين النقاط
const straight = RP.actualKm([CAI, ALX]);
ok('مسار فعلي بنقطتين = المسافة المباشرة', near(straight, RP.km(CAI, ALX), 0.2), straight);
const viaTanta = [{ lat: 30.0444, lng: 31.2357 }, { lat: 30.7865, lng: 31.0004 }, { lat: 31.2001, lng: 29.9187 }];
ok('مسار فعلي بمرور طريق أطول من المستقيم', RP.actualKm(viaTanta) > straight, RP.actualKm(viaTanta));

// ٤) الانحراف: نقطة على الخط = صفر تقريبًا · نقطة بعيدة = مسافة معقولة
const mid = { lat: (CAI.lat + ALX.lat) / 2, lng: (CAI.lng + ALX.lng) / 2 };
ok('نقطة على الخط ⇒ انحراف ≈ ٠', RP.crossTrackKm(mid, CAI, ALX) < 1, RP.crossTrackKm(mid, CAI, ALX));
const far = { lat: mid.lat + 0.5, lng: mid.lng };   // ٠.٥ درجة شمال خط منتصفه (~٥٥ كم)
const dx = RP.crossTrackKm(far, CAI, ALX);
ok('انحراف نقطة بعيدة أقل من بعدها عن المنتصف وأكبر من ٢٠ كم', dx > 20 && dx <= RP.km(mid, far) + 0.01, { dx, to_mid: RP.km(mid, far) });
ok('الانحراف ما بيعديش المسافة للطرف', dx <= RP.km(far, ALX) + 0.01);

// ٥) ملخص الانحراف: الحد والعدّ
const dv = RP.deviation([CAI, mid, far, ALX], CAI, ALX, 10);
ok('أقصى انحراف = انحراف النقطة البعيدة', Math.abs(dv.max_km - Math.round(dx * 10) / 10) < 0.2, { max: dv.max_km, dx });
ok('نقطة واحدة عدّت حد ١٠ كم من ٤', dv.off_points === 1 && dv.share === 25, dv);
ok('حد أعلى ⇒ مفيش نقاط بره', RP.deviation([CAI, mid, far, ALX], CAI, ALX, 200).off_points === 0);
ok('مفيش نقاط ⇒ insufficient مش صفر', RP.deviation([], CAI, ALX, 10).max_km === null && RP.deviation([], CAI, ALX, 10).insufficient === 'no_points');
ok('نقطة واحدة بس ⇒ مش انحراف صفر كدليل', RP.deviation([mid], CAI, ALX, 10).off_points === 0);

// ٦) التوصيل: مسار الموظف بيرجّع route_plan
const srv = fs.readFileSync(path.join(__dirname, '..', 'track.js'), 'utf8');
ok('track.js بيضيف route_plan لمسار التتبع', /route_plan: _rp/.test(srv) && /require\('\.\/routeplan'\)\.summary\(o\.code\)/.test(srv));
ok('الملخص بيقرا من القاعدة (نقلة مش موجودة ⇒ no_operation)', RP.summary('OP-NOPE-9999').insufficient === 'no_operation', RP.summary('OP-NOPE-9999').insufficient);

console.log('\n' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
