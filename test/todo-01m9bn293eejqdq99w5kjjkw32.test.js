'use strict';
// ============================================================================
// test/todo-01m9bn293eejqdq99w5kjjkw32.test.js (٢٨ ديسمبر ٢٠٢٦ — بند ١٥ من قايمة محمد)
//   «صفحة هبوط: صفحة لكل ميزة داخل صفحة كل مستخدم» — الجزئي كان: صفحة مصفوفة المميزات
//   موجودة للإدارة، لكن مفيش صفحة لكل ميزة ولا لكل دور.
//
//   اللي بيتبني هنا: كتالوج صفحات مميزات (featurecat.js) — كل دور ليه مميزاته هو،
//   وكل ميزة ليها صفحتها بمحتواها وبنودها ورابط الشاشة الحقيقية اللي بتعملها.
//   الفحص سلوكي على المسارات الحقيقية:
//     GET /api/featurecat                     ← الأدوار وعدد مميزات كل دور
//     GET /api/featurecat/<role>              ← مميزات الدور (بس)
//     GET /api/featurecat/<role>/<slug>       ← صفحة ميزة + السابق/التالي
//     دور أو ميزة غير موجودة ⇒ ٤٠٤ · من غير جلسة ⇒ ٤٠٠
//   والفحوص اللي على الشيفرة نفسها معلّمة **بنيوي**.
//   node test/todo-01m9bn293eejqdq99w5kjjkw32.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('featurepages');
const F = require('../featurecat');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  const ck = H.sess(H.user('fc_staff', 'operations', {}));

  // ١) فهرس الأدوار
  const r0 = await H.call('GET', '/api/featurecat', { cookie: ck });
  ok(r0.status === 200, '١) الفهرس بيرد ٢٠٠', r0.status + ' ' + String(r0.body).slice(0, 140));
  const roles = (r0.json || {}).roles || [];
  ok(roles.length >= 5, '١) الأدوار موجودة (٥ على الأقل)', roles.length);
  ok(roles.every((r) => r.key && r.label && r.blurb), '١) كل دور له مفتاح واسم ووصف', 'fields');
  ok(roles.every((r) => Number(r.count) > 0), '١) وكل دور ليه ميزات فعلية', JSON.stringify(roles.map((r) => [r.key, r.count])));
  // ٢٨ ديسمبر (قاعدة محمد عبر main): الوكيل = (المالك ∪ العميل) + الخاصة به — فمجموع الأدوار
  // مش عدد المميزات الكلي: مميزات المالك والعميل بتتحسب مرتين (لأصحابها وللوكيل).
  const ownTotal = F.FEATURES.length;
  const union = F.FEATURES.filter((f) => f.role === 'supplier' || f.role === 'client').length;
  const sum = roles.reduce((a, r) => a + Number(r.count), 0);
  ok(sum === ownTotal + union, '١) مجموع الأدوار = الكتالوج + اتحاد (المالك ∪ العميل) للوكيل', sum + ' vs ' + (ownTotal + union));

  // ٢) صفحة كل دور: مميزاته بس، وكل ميزة كاملة الحقول
  for (const r of roles) {
    const rr = await H.call('GET', '/api/featurecat/' + r.key, { cookie: ck });
    const j = rr.json || {};
    const feats = j.features || [];
    ok(rr.status === 200 && feats.length === Number(r.count), '٢) ' + r.key + ': الصفحة فيها عدد مميزاته', rr.status + ' ' + feats.length);
    ok(feats.every((f) => f.slug && f.title && f.body && Array.isArray(f.bullets) && f.bullets.length && f.href), '٢) ' + r.key + ': كل ميزة لها عنوان ومحتوى وبنود ورابط', 'fields');
    ok(feats.every((f) => !('role' in f)), '٢) ' + r.key + ': الصفحة مش بتسرّب حقل الدور الداخلي', 'role');
    const slugs = feats.map((f) => f.slug);
    ok(new Set(slugs).size === slugs.length, '٢) ' + r.key + ': عناوين الميزات (slug) فريدة', slugs.length);
    ok(feats.every((f) => /^\/(client|supplier|driver|agent|staff)\//.test(f.href)), '٢) ' + r.key + ': كل رابط بيودّي على شاشة حقيقية', JSON.stringify(feats.map((f) => f.href).slice(0, 2)));
  }

  // ٣) العزل بين الأدوار: ميزة المالك مش في صفحة العميل والعكس
  const cli = (await H.call('GET', '/api/featurecat/client', { cookie: ck })).json.features.map((f) => f.slug);
  const sup = (await H.call('GET', '/api/featurecat/supplier', { cookie: ck })).json.features.map((f) => f.slug);
  ok(cli.includes('request-trip'), '٣) العميل عنده «طلب نقل»', cli.join(','));
  ok(!cli.includes('truck-docs'), '٣) ومش عنده «تسجيل الشاحنة» (دي للمالك)', 'client');
  ok(!sup.includes('request-trip'), '٣) والمالك مش عنده «طلب نقل» (دي للعميل)', 'supplier');

  // ٣-ب) قاعدة محمد: الوكيل = (المالك ∪ العميل) + الخاصة به — والفحص على الـAPI مش على الكود
  const agt = (await H.call('GET', '/api/featurecat/agent', { cookie: ck })).json;
  const agtSlugs = (agt.features || []).map((f) => f.slug);
  ok(agtSlugs.length === cli.length + sup.length + F.FEATURES.filter((f) => f.role === 'agent').length, '٣-ب) عدد مميزات الوكيل = عميل + مالك + الخاصة به', agtSlugs.length + ' vs ' + (cli.length + sup.length + 3));
  ok(cli.every((s2) => agtSlugs.includes(s2)), '٣-ب) كل ميزة للعميل موجودة للوكيل', cli.filter((s2) => !agtSlugs.includes(s2)).join(','));
  ok(sup.every((s2) => agtSlugs.includes(s2)), '٣-ب) وكل ميزة للمالك موجودة للوكيل', sup.filter((s2) => !agtSlugs.includes(s2)).join(','));
  const viaOf = (sl) => ((agt.features || []).find((f) => f.slug === sl) || {}).via;
  ok(cli.every((s2) => viaOf(s2) === 'client') && sup.every((s2) => viaOf(s2) === 'supplier'), '٣-ب) وكل ميزة معلّمة بأصلها (عميل/مالك)', JSON.stringify(agt.features.map((f) => [f.slug, f.via]).slice(0, 3)));
  const agtOwn = (agt.features || []).filter((f) => f.own);
  ok(agtOwn.length === F.FEATURES.filter((f) => f.role === 'agent').length, '٣-ب) والميزات الخاصة بالوكيل معلّمة own:true', agtOwn.length);
  ok(agtOwn.every((f) => f.via === 'agent'), '٣-ب) وأصلها «الوكيل» مش عميل ولا مالك', JSON.stringify(agtOwn.map((f) => f.via)));
  const inherited = await H.call('GET', '/api/featurecat/agent/truck-docs', { cookie: ck });
  ok(inherited.status === 200 && inherited.json.feature.via === 'supplier', '٣-ب) صفحة ميزة موروثة للوكيل بتفتح ومعاها أصلها', inherited.status + ' ' + JSON.stringify(inherited.json && inherited.json.feature && inherited.json.feature.via));
  const ownPage = await H.call('GET', '/api/featurecat/agent/commission', { cookie: ck });
  ok(ownPage.status === 200 && ownPage.json.feature.own === true, '٣-ب) وصفحة ميزة خاصة بالوكيل معلّمة own', ownPage.status);

  // ٤) صفحة ميزة واحدة + السابق/التالي
  const r1 = await H.call('GET', '/api/featurecat/client/request-trip', { cookie: ck });
  const j1 = r1.json || {};
  ok(r1.status === 200, '٤) صفحة الميزة ٢٠٠', r1.status + ' ' + String(r1.body).slice(0, 140));
  ok(j1.feature && j1.feature.slug === 'request-trip', '٤) الميزة الصح', j1.feature && j1.feature.slug);
  ok(j1.feature && j1.feature.bullets.length >= 2, '٤) وفيها بنود', j1.feature && j1.feature.bullets.length);
  ok(j1.role && j1.role.key === 'client', '٤) ومعاها دورها', j1.role && j1.role.key);
  const cliList = (await H.call('GET', '/api/featurecat/client', { cookie: ck })).json.features;
  const idx = cliList.findIndex((f) => f.slug === 'request-trip');
  ok(idx === 0 && j1.next && j1.next.slug === cliList[1].slug, '٤) «التالي» بيودّي على الميزة اللي بعدها', JSON.stringify(j1.next));
  ok(j1.prev === null, '٤) أول ميزة ملهاش «السابق»', JSON.stringify(j1.prev));
  const last = cliList[cliList.length - 1].slug;
  const j2 = (await H.call('GET', '/api/featurecat/client/' + last, { cookie: ck })).json;
  ok(j2.next === null && j2.prev && j2.prev.slug === cliList[cliList.length - 2].slug, '٤) آخر ميزة ملهاش «التالي» وليها «السابق»', JSON.stringify([j2.prev, j2.next]));

  // ٥) دور أو ميزة غير موجودة => ٤٠٤ (مش صفحة فاضية)
  const rBadRole = await H.call('GET', '/api/featurecat/nope', { cookie: ck });
  ok(rBadRole.status === 404, '٥) دور غير معروف => ٤٠٤', rBadRole.status);
  const rBadSlug = await H.call('GET', '/api/featurecat/client/nope-999', { cookie: ck });
  ok(rBadSlug.status === 404, '٥) ميزة غير موجودة => ٤٠٤', rBadSlug.status);
  const rNoSess = await H.call('GET', '/api/featurecat', {});
  ok(rNoSess.status >= 400 && rNoSess.status < 500, '٥) من غير جلسة => ٤xx', rNoSess.status);

  // ٦) كل نص عربي في الكتالوج معاه إنجليزي (مش نص أحادي)
  ok(F.ROLES.every((r) => r.label_en && r.blurb_en), '٦) أسماء الأدوار وأوصافها عربي/إنجليزي', 'roles');
  ok(F.FEATURES.every((f) => f.title_en && f.body_en), '٦) كل ميزة ليها عنوان ومحتوى بالإنجليزي', 'features');
  ok(F.FEATURES.every((f) => f.bullets.every((b) => Array.isArray(b) && b[0] && b[1])), '٦) وكل بند عربي/إنجليزي', 'bullets');

  // ٧) **بنيوي**: الشاشة موجودة ومربوطة في التنقل وفي الراوتر
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(APP.indexOf('async function pageFeaturePages(') > -1, '٧) بنيوي: صفحة المميزات موجودة في app.js', 'app.js');
  ok(APP.indexOf("api('featurecat')") > -1, '٧) بنيوي: الصفحة بتقرا من /api/featurecat', 'app.js');
  ok(APP.indexOf("api('featurecat/' + encodeURIComponent(role))") > -1, '٧) بنيوي: وصفحة الدور كمان', 'app.js');
  ok(APP.indexOf("'#/featurepages/' + encodeURIComponent(role) + '/' + encodeURIComponent(f.slug)") > -1, '٧) بنيوي: وكل ميزة ليها رابطها #/featurepages/<role>/<slug>', 'app.js');
  ok(APP.indexOf("k === 'featurepages') await pageFeaturePages(") > -1, '٧) بنيوي: الراوتر بيوصل للصفحة', 'app.js');
  ok(APP.indexOf('function fcatVia(') > -1 && APP.indexOf("'خاصة بالوكيل'") > -1, '٧) بنيوي: شارة أصل الميزة (خاصة بالوكيل / من المالك / من العميل) على الصفحة', 'app.js');
  ok(APP.indexOf("NAV.push(['featurepages'") > -1 && APP.indexOf("['التسويق', ['features', 'featurepages']]") > -1, '٧) بنيوي: الشاشة في القايمة تحت التسويق', 'nav');

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
