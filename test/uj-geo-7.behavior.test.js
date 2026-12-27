'use strict';
// ============================================================================
// test/uj-geo-7.behavior.test.js — UJ-GEO-7: بيانات منظمة Product + Vehicle لصفحات أنواع الشاحنات
//   الصفحة /trucks/<slug> موجودة قبل الإصلاح وبعده — اللي بيتغيّر هو المحتوى:
//   بلوك JSON-LD بـ"@type":["Product","Vehicle"] فيه اسم الشاحنة، ومن غير سعر مختلق.
//   الإصلاح: 7b736ff (vehicleLd في seo.js). مابيقيسش قيمة السرعة (بتتذبذب) — بيقيس وجود البيانات.
// ============================================================================
const H = require('./_evharness').boot('geo7');

const lds = (html) => {
  const out = [];
  const re = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  let m; while ((m = re.exec(html))) { try { out.push(JSON.parse(m[1])); } catch (e) { } }
  return out;
};
const isVehicle = (x) => {
  const t = x && x['@type'];
  return Array.isArray(t) ? t.includes('Vehicle') && t.includes('Product') : t === 'Vehicle';
};

(async () => {
  const r = await H.call('GET', '/trucks/curtain-trailer');
  H.ok(r.status === 200, 'UJ-GEO-7: صفحة نوع الشاحنة بترد 200', r.status);
  H.ok(/تريلا ستارة/.test(r.body), 'UJ-GEO-7: الصفحة فيها اسم الشاحنة', (r.body || '').length);

  const all = lds(r.body);
  const v = all.filter(isVehicle);
  H.ok(v.length === 1, 'UJ-GEO-7: بلوك JSON-LD واحد بـProduct+Vehicle للصفحة', all.map((x) => JSON.stringify(x && x['@type'])).join(' | ').slice(0, 200));
  const one = v[0] || {};
  H.ok(String(one.name || '') === 'تريلا ستارة', 'UJ-GEO-7: اسم الشاحنة في البيانات المنظمة', one.name);
  H.ok(/\/trucks\/curtain-trailer$/.test(String(one.url || '')), 'UJ-GEO-7: canonical الصفحة في البيانات المنظمة', one.url);
  H.ok(!one.offers && !one.price, 'UJ-GEO-7: مفيش سعر مختلق في البيانات المنظمة', JSON.stringify(one.offers || one.price || null).slice(0, 80));

  const p2 = await H.call('GET', '/trucks/tipper-trailer');
  const v2 = lds(p2.body).filter(isVehicle);
  H.ok(v2.length === 1 && String(v2[0].name || '') === 'تريلا قلاب', 'UJ-GEO-7: كل صفحة شاحنة ليها بياناتها (قلاب)', v2[0] && v2[0].name);

  H.done('UJ-GEO-7');
})();
