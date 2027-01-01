'use strict';
// ============================================================================
// test/PLACE-NAME-I18N.test.js — اسم المكان على اللغة
// (قرار main ١ يناير ٢٠٢٧: بعد ما الإشعارات بقت بتترجم، الاسم العربي جوه إشعار إنجليزي
//  هو أوضح عيب. القاعدة: إنجليزي ⇒ name_en، عربي ⇒ name، وname_en فاضي ⇒ الاسم العربي مش فاضي.)
// القواعد اللي بنقيسها:
//   ١) مسار الرحلة الإنجليزي فيه الاسم الإنجليزي، والعربي فيه العربي — مفيش خلط
//   ٢) name_en فاضي ⇒ الإنجليزي بيرجع الاسم العربي (مش فاضي ومش كود)
//   ٣) القيمة العربية المخزّنة/المقارَنة (to_place) مابتتغيرش — الإنجليزي جنبها للعرض
//   ٤) شات النقلة بيرجع الاسم على لغة المستخدم + التوأم الإنجليزي
// التشغيل: node test/PLACE-NAME-I18N.test.js   (قاعدة معزولة تحت البيت — مش قاعدة برود)
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-place-i18n');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const N = require('../names');
const T = require('../notifytext');
const AR = /[\u0600-\u06FF]/;

// أماكن اختبار: واحد عنده اسم إنجليزي وواحد لأ
D.db.prepare('INSERT INTO places(code,name,name_en) VALUES(?,?,?)').run('PL-T1', 'ابو رواش', 'Abu Rawash');
D.db.prepare('INSERT INTO places(code,name,name_en) VALUES(?,?,?)').run('PL-T2', 'العاشر من رمضان', null);
D.db.prepare('INSERT INTO places(code,name,name_en) VALUES(?,?,?)').run('PL-T3', 'السادس من اكتوبر', 'Sixth of October');

// ---- ١) اختيار الاسم نفسه ----
ok(N.placePick({ name: 'ابو رواش', name_en: 'Abu Rawash' }, 'en') === 'Abu Rawash', '١) إنجليزي ⇒ name_en');
ok(N.placePick({ name: 'ابو رواش', name_en: 'Abu Rawash' }, 'ar') === 'ابو رواش', '٢) عربي ⇒ name');
ok(N.placePick({ name: 'العاشر من رمضان', name_en: '' }, 'en') === 'العاشر من رمضان', '٣) name_en فاضي ⇒ الاسم العربي مش فاضي');
ok(N.placePick({ name: 'العاشر من رمضان', name_en: null }, 'en') === 'العاشر من رمضان', '٤) name_en = null ⇒ الاسم العربي');

// ---- ٢) مسار الرحلة: عربي/إنجليزي من نفس الدالة ----
const L1 = T.tripLabel({ from_place: 'PL-T1', to_place: 'PL-T3' });
ok(L1.ar === 'من ابو رواش لـالسادس من اكتوبر', '٥) المسار العربي بالاسم العربي', L1.ar);
ok(L1.en === 'from Abu Rawash to Sixth of October', '٦) المسار الإنجليزي بالاسم الإنجليزي', L1.en);
ok(!AR.test(L1.en), '٧) المسار الإنجليزي مافيهوش حرف عربي خالص', L1.en);
ok(L1.has_route === true, '٨) has_route لسه بيشتغل');

const L2 = T.tripLabel({ from_place: 'PL-T1', to_place: 'PL-T2' });
ok(L2.en === 'from Abu Rawash to العاشر من رمضان', '٩) الوجهة اللي ملهاش name_en ⇒ اسمها العربي جوه الإنجليزي (مش فاضي)', L2.en);
ok(L2.ar === 'من ابو رواش لـالعاشر من رمضان', '١٠) والعربي زي ما هو', L2.ar);

const L3 = T.tripLabel({ from_place: '', to_place: '' });
ok(L3.has_route === false && L3.en === '' && L3.ar === '', '١١) مفيش مسار ⇒ فاضي (مش شرطة)');

// ---- ٣) إشعار إنجليزي مبني على المسار: مفيش اسم مدينة عربي ----
const titleEn = 'New message in a trip group — ' + L1.en;
ok(!AR.test(titleEn), '١٢) عنوان إشعار إنجليزي مبني من المسار مافيهوش عربي', titleEn);

// ---- ٤) شات النقلة: على لغة المستخدم + التوأم ----
const CH = require('../chat');
const o = { code: 'OP-T1', status: 'قيد التنفيذ', from_place: 'PL-T1', to_place: 'PL-T3' };
const cardEn = CH.opCard(o, 'en'), cardAr = CH.opCard(o, 'ar'), cardDef = CH.opCard(o);
ok(cardEn.from_place_name === 'Abu Rawash' && cardEn.to_place_name === 'Sixth of October', '١٣) كارت الشات بالإنجليزي', [cardEn.from_place_name, cardEn.to_place_name]);
ok(cardAr.from_place_name === 'ابو رواش' && cardAr.to_place_name === 'السادس من اكتوبر', '١٤) كارت الشات بالعربي', [cardAr.from_place_name, cardAr.to_place_name]);
ok(cardDef.from_place_name === 'ابو رواش', '١٥) من غير لغة ⇒ عربي (مافيش انحدار للمستخدم العربي)', cardDef.from_place_name);
ok(cardAr.from_place_name_en === 'Abu Rawash' && cardAr.to_place_name_en === 'Sixth of October', '١٦) التوأم الإنجليزي بيتبعت دايمًا', [cardAr.from_place_name_en, cardAr.to_place_name_en]);
const cardNoEn = CH.opCard({ code: 'OP-T2', status: 'قيد التنفيذ', from_place: 'PL-T1', to_place: 'PL-T2' }, 'en');
ok(cardNoEn.to_place_name === 'العاشر من رمضان' && cardNoEn.to_place_name_en === 'العاشر من رمضان', '١٧) مفيش name_en ⇒ العربي في الخانتين مش فاضي', [cardNoEn.to_place_name, cardNoEn.to_place_name_en]);

// ---- ٥) تحويل المسار: القيمة العربية المخزّنة/المقارَنة مابتتغيرش ----
const TD = require('../tripdiversion');
try { D.db.prepare('INSERT INTO operations(code,status,to_place_id) VALUES(?,?,?)').run('OP-T1', 'قيد التنفيذ', 'PL-T1'); } catch (e) { console.log('  (operations insert: ' + e.message + ')'); }
const t = TD.tripOf('OP-T1');
ok(!!t && t.to_place === 'ابو رواش', '١٨) to_place عربي (ده اللي بيتقارن ويتخزن)', t && t.to_place);
ok(!!t && t.to_place_en === 'Abu Rawash', '١٩) to_place_en إنجليزي للعرض بس', t && t.to_place_en);

console.log('\nPLACE-NAME-I18N: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
