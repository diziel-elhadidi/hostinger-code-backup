'use strict';
// ============================================================================
// test/ui-324-no-fake-live-map.test.js — UI-324 (١ يناير ٢٠٢٧، أمر main)
//
//   العيب قبل الباتش: خريطة الموقع في public/app.js كانت بتعرض خطوط ثابتة مكتوبة
//   في الكود (منها دولية: بنغازي · الخرطوم · جدة · تبوك)، وبتستخدمها كبديل لما
//   الخطوط الحقيقية تقل عن ٣. والشريط الجانبي كان بيكتب عن كل لفة شاحنة
//   «اتسلّمت · إثبات التسليم اترفع» — ادعاء تسليم من غير أي بيانات.
//
//   اللي الفحص ده بيثبته:
//     (١) رد /api/public/stats الفاضي ⇒ صفر خطوط (مفيش بديل مخترع).
//     (٢) الخطوط بتيجي من الرد الحقيقي بس؛ خط طرفه مش معروف بيتشال.
//     (٣) عدد الرحلات على الخط بييجي من البيانات (cnt) — والصفر مقبول.
//     (٤) public/app.js مافيهوش خطوط ثابتة ولا جملة التسليم المختلقة.
//     (٥) lmTrips بتقرا من LIVEMAPTRIPS وindex.html بيحمّل الملف قبل app.js.
//     (٦) /api/public/stats لسه بيرجّع routes (المصدر الحقيقي شغال).
//
//   node test/ui-324-no-fake-live-map.test.js
// ============================================================================
process.env.CREDIT_GATE_MODE = 'off';
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('ui324map');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

const LT = require('../public/livemap-trips');
const CITIES = { 'القاهرة': [31.24, 30.04], 'أسيوط': [31.18, 27.18], 'الإسكندرية': [29.92, 31.2] };
const KM = () => 400;

(async () => {
  // ---- ١) رد فاضي = صفر خطوط ----
  ok(Array.isArray(LT.realTrips({ routes: [] }, CITIES, KM)) && LT.realTrips({ routes: [] }, CITIES, KM).length === 0,
    '١) stats فاضي ⇒ صفر خطوط', LT.realTrips({ routes: [] }, CITIES, KM));
  ok(LT.realTrips(null, CITIES, KM).length === 0, '١) رد مش موجود ⇒ صفر خطوط');
  ok(LT.realTrips({ routes: [] }, {}, KM).length === 0, '١) مفيش مدن ⇒ صفر خطوط');

  // ---- ٢) الخط الحقيقي بيترسم بعدده ----
  const r2 = LT.realTrips({ routes: [{ a: 'القاهرة', b: 'أسيوط', c: 7 }] }, CITIES, KM);
  ok(r2.length === 1 && r2[0][0] === 'القاهرة' && r2[0][1] === 'أسيوط', '٢) الخط الحقيقي اتاخد', r2);
  ok(r2[0][3] === 7, '٢) عدد الرحلات من البيانات (٧)', r2[0] && r2[0][3]);

  // ---- ٣) خط طرفه مش معروف = بيتشال (مفيش خط مخترع) ----
  const r3 = LT.realTrips({ routes: [{ a: 'القاهرة', b: 'طرابلس', c: 3 }, { a: 'القاهرة', b: 'أسيوط', c: 1 }] }, CITIES, KM);
  ok(r3.length === 1 && r3[0][1] === 'أسيوط', '٣) الخط الغريب اتشال', r3);

  // ---- ٤) صفر رحلات على الخط = مقبول ومفيش نص تسليم ----
  const r4 = LT.realTrips({ routes: [{ a: 'القاهرة', b: 'أسيوط', c: 0 }] }, CITIES, KM);
  ok(r4.length === 1 && r4[0][3] === 0, '٤) صفر رحلات مقبول', r4);

  // ---- ٥) الملفات: مفيش بيانات مزيفة ولا ادعاء تسليم ----
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(!app.includes('بنغازي'), '٥) مفيش مدينة دولية في خطوط الموقع');
  ok(!/TRIPS:\s*\[\[/.test(app), '٥) مفيش مصفوفة خطوط مكتوبة');
  ok(!app.includes('اتسلّمت · إثبات التسليم اترفع'), '٥) جملة «اتسلّمت · إثبات التسليم اترفع» اتشالت');
  ok(/LIVEMAPTRIPS/.test(app), '٥) lmTrips بتقرا من LIVEMAPTRIPS');
  const idx = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const iMap = idx.indexOf('/livemap-trips.js'), iApp = idx.indexOf('/app.js?v=');
  ok(iMap > 0 && iApp > 0 && iMap < iApp, '٥) index.html بيحمّل livemap-trips.js قبل app.js', { iMap, iApp });

  // ---- ٦) المصدر الحقيقي شغال ----
  const s = await H.call('GET', '/api/public/stats', {});
  ok(s.status === 200, '٦) /api/public/stats بيرجّع 200', { status: s.status });
  let body = null; try { body = JSON.parse(s.body); } catch (e) { body = null; }
  ok(!!body && Array.isArray(body.routes), '٦) الرد فيه routes مصفوفة', body && Object.keys(body));

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('EXC ' + (e && e.stack || e)); process.exit(1); });
