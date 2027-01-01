'use strict';
// ============================================================================
// test/CLIENT-TRUCK-TYPES-HIDE.test.js — CLIENT-TRUCK-TYPES-HIDE
//   قرار محمد (رسالة 217223490): ٦ أنواع شاحنة ما تظهرش للعميل في طلب جديد:
//   صهريج · قلاب · سيارات · حاويات · فرداني · رأس.
//   بتفضل موجودة في trucks.type (تسجيل العربية عند المالك) وفي meta.js.
//   node test/CLIENT-TRUCK-TYPES-HIDE.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const M = require('../meta');
const LIVE = M.DEFAULT_LISTS.truck_types;

// ---- نستخرج الدوال من public/app.js نفسها (مش نسخة تانية) ----
const sliceFn = (startMarker, endMarker) => {
  const i = SRC.indexOf(startMarker);
  if (i < 0) return '';
  const j = SRC.indexOf(endMarker, i);
  return j < 0 ? '' : SRC.slice(i, j + endMarker.length);
};
const truckTypesSrc = sliceFn('const TRUCK_TYPES = () =>', '};\n');
const hiddenSrc = sliceFn('const CLIENT_HIDDEN_TYPES =', ';');
const vehiclesSrc = sliceFn('const VEHICLES_FOR = (t) => {', '\n};');
ok(truckTypesSrc.length > 0, 'لقيت TRUCK_TYPES في public/app.js');
ok(vehiclesSrc.length > 0, 'لقيت VEHICLES_FOR في public/app.js');

const PORTAL = { home: { lists: { truck_types: LIVE } } };
const sandbox = {};
const build = new Function('PORTAL', 'sandbox',
  truckTypesSrc + '\n' + hiddenSrc + '\n' + vehiclesSrc +
  '\nsandbox.TRUCK_TYPES = TRUCK_TYPES; sandbox.VEHICLES_FOR = VEHICLES_FOR;' +
  '\nsandbox.CLIENT_HIDDEN_TYPES = (typeof CLIENT_HIDDEN_TYPES !== "undefined") ? CLIENT_HIDDEN_TYPES : null;');
build(PORTAL, sandbox);
const { TRUCK_TYPES, VEHICLES_FOR, CLIENT_HIDDEN_TYPES } = sandbox;

// ---- ١) الأساس: القايمة الكاملة ١٨ نوع في meta.js (typecode.LABELS — TRUCK-TYPE-LIST-ONE-SOURCE-53) ----
// DINA-REMOVED (قرار محمد ٤:٤٧م، كوميت 18dce452): «دينا» اتشالت من النظام كله، فالقايمة بقت ١٨
// مش ١٩. الرقم ده اتأكد من المصدر الوحيد (typecode.LABELS = ١٨ و DEFAULT_LISTS مشتقة منه = ١٨) —
// التيست كان لسه بيطلب ١٩ وده كان تعارض بين تعليق الملف نفسه (مكتوب فيه ١٨) والشرط.
ok(Array.isArray(LIVE) && LIVE.length === 18, 'meta.js truck_types ١٨ نوع بعد شيل «دينا» (المالك بيسجّل عربيته)', LIVE && LIVE.length);
ok(TRUCK_TYPES().length === 18, 'TRUCK_TYPES() بترجّع الـ١٨ من meta.js', TRUCK_TYPES().length);

// ---- ٢) الفلتر موجود وبيغطي الستة ----
const FORBIDDEN = ['صهريج', 'قلاب', 'سيارات', 'حاويات', 'فرداني', 'رأس'];
// TRUCK-TYPES-RETIRED-4 (قرار محمد ١ يناير ٢٠٢٧): محذوفين من اختيار العميل — بيترفضوا كمان
const RETIRED = ['نقل ربع', 'ديل', 'ونش / رافعة', 'أخرى'];
ok(CLIENT_HIDDEN_TYPES instanceof RegExp, 'const CLIENT_HIDDEN_TYPES موجود');
for (const w of FORBIDDEN) ok(CLIENT_HIDDEN_TYPES && CLIENT_HIDDEN_TYPES.test(w), 'الفلتر بيغطي «' + w + '»');

// ---- ٣) ولا مسار من مسارات الشاشة بيرجّع نوع ممنوع ----
const PATHS = ['محلي › ترلة', 'محلي › جامبو', 'محلي › أخرى',
  'دولي › جامبو', 'دولي › شاحنات', 'دولي › أخرى',
  'دولي › جامبو › مبرد', 'دولي › جامبو › مجمد'];
for (const p of PATHS) {
  const got = VEHICLES_FOR(p);
  const bad = got.filter((x) => FORBIDDEN.some((w) => String(x).includes(w)));
  ok(got.length > 0, 'مسار «' + p + '» لسه بيرجّع أنواع (' + got.length + ')', got.length);
  ok(bad.length === 0, 'مسار «' + p + '» مفيهوش ولا نوع ممنوع', bad);
}

// ---- ٤) الأنواع المسموحة لسه بتظهر (مش شلنا كل حاجة) ----
const t1 = VEHICLES_FOR('محلي › ترلة');
ok(t1.includes('تريلا ستارة'), '«محلي › ترلة» لسه فيه تريلا ستارة', t1);
ok(t1.includes('تريلا مبردة'), '«محلي › ترلة» لسه فيه تريلا مبردة');
ok(!t1.includes('أخرى'), '«أخرى» مش جوّه شيت الوصف (بتتضاف بره عند النداء)');
const t2 = VEHICLES_FOR('دولي › شاحنات');
ok(t2.includes('تريلا مبردة') && t2.every((x) => /^تريلا/.test(x)), '«دولي › شاحنات» = تريلا* بس', t2);
ok(VEHICLES_FOR('محلي › جامبو').includes('جامبو'), '«محلي › جامبو» لسه بيرجّع جامبو');

// ---- ٥) «نوع الشاحنة» (الخطوة ٥) نضيف ----
const kMatch = SRC.match(/const TRUCK_KINDS = \[([^\]]*)\]/);
ok(!!kMatch, 'لقيت TRUCK_KINDS');
const kinds = kMatch ? kMatch[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean) : [];
ok(kinds.length === 8 && kinds.includes('تريلا') && kinds.includes('جامبو') && kinds.includes('جرار') && !kinds.includes('دينا'), 'TRUCK_KINDS = الـ٨ المقبولة (جرار تفضل · دينا تتشال — قرار محمد ١ يناير)', kinds);
ok(kinds.every((k) => !FORBIDDEN.concat(RETIRED).some((w) => k.includes(w))), 'مفيش نوع ممنوع أو محذوف في TRUCK_KINDS', kinds);
// TRUCK-TYPE-LIST-ONE-SOURCE-53: «أخرى» بقت نوع مقبول عند السيرفر (كود other) ومش ممنوع على العميل،
// فبقت جوّه القايمة نفسها — مفيش concat برّه تاني.
ok(!kinds.includes('أخرى'), '«أخرى» اتشال من اختيار العميل (قرار ١ يناير) — مش بيتضاف برّه ولا جوّه', kinds);

// ---- ٦) المالك لسه بيشوف كل الأنواع (الشاشة التانية متلمستش) ----
const ag = SRC.match(/const AG_TRUCK_TYPES = \[([^\]]*)\]/);
ok(!!ag, 'لقيت AG_TRUCK_TYPES (شاشة إضافة عربية للمالك)');
ok(!!ag && ag[1].includes('صهريج') && ag[1].includes('قلاب') && ag[1].includes('حاويات'),
  'شاشة المالك لسه فيها صهريج/قلاب/حاويات', ag && ag[1].slice(0, 120));

// ---- ٧) خطوة «نوع النقل» (TRANSPORT_TREE) فيها ولا نوع من الستة ----
const treeI = SRC.indexOf('const TRANSPORT_TREE =');
const treeM = treeI < 0 ? null : [SRC.slice(treeI, SRC.indexOf('};', treeI) + 2)];
ok(!!treeM, 'لقيت TRANSPORT_TREE');
ok(!!treeM && !FORBIDDEN.some((w) => treeM[0].includes(w)), 'TRANSPORT_TREE نضيف من الستة');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
