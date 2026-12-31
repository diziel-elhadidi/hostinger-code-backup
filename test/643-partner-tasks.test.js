'use strict';
// ============================================================================
// بند ٦٤٣ — مهام الشريك (Partner Tasks)
//
// الطلب الأصلي: شاشة PartnerTasksScreen موجودة في تطبيق partner (Flutter) من غير API سيرفري.
// قرار محمد (عبر AskUserQuestion): "مهمة الشريك" = الاتنين مع بعض:
//   أ) تذكيرات تلقائية مبنية على بيانات موجودة فعلاً (تراخيص/تأمين عربيات، رخص سواقين،
//      رخصة النقل البري للناقل العام، بيانات ناقصة، دعوات ربط سواق مستنية رد).
//   ب) مهام يقدر الستاف يسندها لشريك معيّن ويظهرها في بوابته — بإعادة استخدام جدول tasks
//      الداخلي الموجود أصلاً (وعنده عمود party فعلاً، مستخدم في portal.js:645) بدل ما نعمل
//      جدول جديد، مع عمود جديد (audience) يفرّق "داخلي" (الافتراضي) عن "شريك" حتى مفيش
//      تسريب لتفاصيل مهمة داخلية لبوابة طرف خارجي.
//
// اللي كان ناقص فعلاً (بعد فحص meta.js/portal.js):
//   ١) جدول tasks عنده أعمدة كتير لكن مفيش عمود يتحكم في إظهار المهمة للشريك من عدمه.
//   ٢) مفيش أي نقطة (endpoint) في بوابة الشريك تجمع التذكيرات التلقائية + المهام المسندة.
//
//   node test/643-partner-tasks.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const META = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
const PORTAL = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');

// ١) meta.js: حقل audience على كيان tasks — select بين داخلي/شريك، افتراضي داخلي
ok(/F\('audience','[^']*','select',\{opts:\['داخلي','شريك'\],def:'داخلي'/.test(META), "حقل tasks.audience: opts ['داخلي','شريك'] وdef='داخلي' (الافتراضي يبقي المهمة داخلية ما لم يختَر الستاف غير كده)");
ok(/tasks:\s*\{[\s\S]*?audience/.test(META), 'حقل audience معرّف جوه كيان tasks نفسه (مش كيان منفصل)');

// ٢) portal.js: نقطة partner-tasks — GET بس، ومقفولة على supplier/owner
ok(/p\[1\] === 'partner-tasks' && !p\[2\] && method === 'GET'/.test(PORTAL), "راوت GET /api/portal/partner-tasks معرّف");
ok(/forbid\('مهام الشريك لأصحاب العربيات والموردين فقط'\)/.test(PORTAL), "الراوت مقفول على kind=supplier/owner بس (نفس قفل 649's service-providers)");
ok(/if \(!\['supplier', 'owner'\]\.includes\(xt\.kind\)\)/.test(PORTAL), 'شرط kind صريح — مش فاتح لكل أنواع الأطراف (عميل مثلاً)');

// ٣) التذكيرات: رخصة/تأمين الشاحنة، رخصة السواق، رخصة النقل البري، بيانات ناقصة، دعوة ربط مستنية
ok(/addRem\('lic:' \+ t\.code/.test(PORTAL), 'تذكير رخصة/تأمين الشاحنة (مبني على t.license_status/nearest_exp الموجودين فعلاً في compute.js)');
ok(/addRem\('miss:' \+ t\.code/.test(PORTAL), 'تذكير بيانات ناقصة على الشاحنة (t.missing/t.docs_missing)');
ok(/addRem\('dlic:' \+ d\.code/.test(PORTAL), 'تذكير رخصة قيادة سواق منتهية/قريبة');
ok(/addRem\('cl:' \+ pt\.code/.test(PORTAL), 'تذكير رخصة النقل البري للناقل العام (supplier_class=عام)');
// ٣١ ديسمبر ٢٠٢٦: الحالة بقت من terms.T.PENDING_REPLY مش نص حرفي — الفحص بيتحقق من الثابت وقيمته.
const TT = require(path.join(__dirname, '..', 'terms')).T;
ok(/FROM driver_invites di LEFT JOIN drivers d ON d\.code=di\.driver WHERE di\.party=\? AND di\.status=\?/.test(PORTAL) && /\.all\(pt\.code, require\('\.\/terms'\)\.T\.PENDING_REPLY\)/.test(PORTAL), "تذكير دعوة ربط سواق على حالة PENDING_REPLY من terms (مش نص حر)");
ok(TT.PENDING_REPLY === 'بانتظار الرد', "PENDING_REPLY = 'بانتظار الرد' (نفس حالة driver_invites الموجودة)");

// ٤) حساب رخصة النقل البري محليًا (مش بالاعتماد على mutation جانبي من compute.js's alerts() اللي ممكن ما يكونش اتعمل في نفس الطلب)
ok(/Math\.round\(\(Date\.parse\(_ex\) - Date\.parse\(ct\.today\)\) \/ 86400000\)/.test(PORTAL), 'حساب الأيام المتبقية لرخصة النقل البري بيتعمل محليًا في الراوت، مش بالاعتماد على p.transport_license_state (اللي بس alerts() بتظبطه)');

// ٥) المهام المسندة: SELECT من tasks بعمود party + audience='شريك' بس، وإرجاع شكل آمن (من غير حقول داخلية حساسة)
ok(/FROM tasks WHERE party=\? AND audience=\?/.test(PORTAL) && /audience=\? ORDER BY id DESC LIMIT 200'\)\.all\(pt\.code, require\('\.\/terms'\)\.T\.AUDIENCE_PARTNER\)/.test(PORTAL), 'استعلام المهام المسندة مقفول على party الطرف نفسه + audience=AUDIENCE_PARTNER بس');
ok(TT.AUDIENCE_PARTNER === 'شريك', "AUDIENCE_PARTNER = 'شريك' (المهمة الداخلية مش بتظهر للشريك)");
ok(!/sec_audience|sec_level|review_note|reviewer_name|requested_by/.test(PORTAL.slice(PORTAL.indexOf("partner-tasks"), PORTAL.indexOf("partner-tasks") + 3000)), 'رد الـAPI للشريك ما بيسربش حقول المهمة الداخلية الحساسة (sec_*／review_*／requested_by)');

// ٦) الرد النهائي: reminders + tasks مع بعض
ok(/return send\(res, 200, \{ reminders, tasks \}\), true;/.test(PORTAL), 'الرد النهائي فيه reminders و tasks مع بعض (قرار محمد: الاتنين مع بعض)');

console.log(fails ? `\n${fails} فشل` : '\nكل الفحوصات عدّت');
process.exit(fails ? 1 : 0);
