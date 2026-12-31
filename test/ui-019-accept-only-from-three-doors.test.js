'use strict';
// ============================================================================
// test/ui-019-accept-only-from-three-doors.test.js — UI-019 (مرحلة التطبيقات)
//
// البند في docs/not-in-repo.md: «تطبيق الشريك: driver/ops/:code/accept وportal/ops/:code/owner —
//   السيرفر بيرفض أي قبول من غيرهم».
// بعد قرار محمد ٣١ ديسمبر ٣:٣٨ص (opsaccept-onbehalf.js) بقى في **تالت باب** مقصود:
//   المكتب يوافق بدل الطرف، بشروط (مفتاح إعدادات · سبب ٥ حروف · سطر تدقيق · مش على نقلة مقفولة).
// التيست ده بيحرس التلات أبواب: مين بس يقدر يقبل، وإيه اللي بيحصل لو حد تاني حاول.
//
//   node test/ui-019-accept-only-from-three-doors.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const DRV = R('driver.js'), POR = R('portal.js'), SRV = R('server.js');
const OA = R('opsaccept.js'), OB = R('opsaccept-onbehalf.js');
const APP = R(path.join('public', 'app.js'));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 180) : '')); } };
const count = (s, re) => (s.match(re) || []).length;

console.log('\n== ١) باب السواق: مسار واحد، وصاحبه بس');
ok(/p\[1\] === 'ops' && p\[2\] && p\[3\] === 'accept' && method === 'POST'/.test(DRV), 'مسار driver/ops/:code/accept موجود في driver.js');
ok(/String\(o\.driver \|\| ''\) !== String\(driverCode \|\| ''\)\) throw err\(403, 'هذه الرحلة ليست عليك'\)/.test(OA),
  'OA.decideDriver بيرفض أي سواق مش صاحب النقلة (٤٠٣)');
ok(count(DRV, /decideDriver\(/g) === 1, 'السيرفر بينادي decideDriver من مكان واحد', count(DRV, /decideDriver\(/g));
const drvCallers = ['server.js', 'portal.js', 'stages.js', 'appapi.js'].filter((f) => /decideDriver\(/.test(R(f)));
ok(drvCallers.length === 0, 'مفيش ملف تاني بينادي decideDriver', drvCallers);

console.log('\n== ٢) باب المالك: بوابة المورد/المالك بس، وعلى عربيته');
ok(/p\[1\] === 'ops' && p\[2\] && p\[3\] === 'owner'/.test(POR), 'مسار portal/ops/:code/owner موجود في portal.js');
ok(count(POR, /OA\.decideOwner\(/g) === 1, 'portal.js بينادي decideOwner مرة واحدة', count(POR, /OA\.decideOwner\(/g));
const ownCallers = ['server.js', 'driver.js', 'stages.js', 'appapi.js'].filter((f) => /decideOwner\(/.test(R(f)));
ok(ownCallers.length === 0, 'مفيش ملف تاني بينادي decideOwner', ownCallers);
ok(/approveAuthority\(u, partyCode, o\.truck\)/.test(OA), 'decideOwner بيمرّ على approveAuthority (مالك العربية أو مسؤول التشغيل المعيّن)');
ok(/assignmentgates'\)\.need\(o, 'owner'\)/.test(OA), 'وقبلها بوابة الإسناد: المالك مش بيقبل قبل العميل');

console.log('\n== ٣) الباب التالت: المكتب بدل الطرف — بشروط، مش بالسكوت');
ok(/ops_accept_override/.test(OB), 'التجاوز متحكم فيه بمفتاح إعدادات');
ok(/reason\.length < 5/.test(OB) && /مفيش تجاوز صامت/.test(OB), 'سبب مكتوب ٥ حروف على الأقل — مفيش تجاوز صامت');
ok(/const ROLES = \['admin', 'executive', 'operations', 'ops_mgr'\]/.test(OB), 'الأدوار المسموحة محددة (مش أي مستخدم)');
ok(/ops_accept_onbehalf/.test(OB) && /D\.audit\(/.test(OB), 'كل تجاوز بيتكتب في سجل التدقيق');
ok(/CLOSED = \['مقفلة مالياً', 'ملغاة'\]/.test(OB), 'مفيش تجاوز على نقلة مقفولة أو ملغاة');
ok(/if \(String\(row\[f\.by\] \|\| ''\)\.trim\(\)\)/.test(OB), 'لو الطرف وافق بنفسه خلاص، التجاوز بيتخطاه — مش بيكتب فوق كلامه');
ok(/p\[0\] === 'ops-accept'/.test(SRV), 'المسار موصول في السيرفر: /api/ops-accept/…');

console.log('\n== ٤) مفيش باب رابع بيكتب الموافقات');
// القيم نفسها معرّفة في مكانين بس: ثوابت opsaccept.js وخريطة FIELDS في opsaccept-onbehalf.js.
const writers = ['driver.js', 'portal.js', 'stages.js', 'compute.js', 'appapi.js', 'opsaccept-onbehalf.js', 'opsaccept.js', 'server.js']
  .filter((f) => /(?:owner_ok|driver_ok)\s*:/.test(R(f)));
ok(writers.sort().join(',') === 'opsaccept-onbehalf.js,opsaccept.js,portal.js', 'موافقة المالك/السواق بتتكتب في ملفين بس (+portal.js بتصفّرها عند تغيير السواق)', writers);
ok(/driver_ok: null/.test(POR), 'portal.js بيعمل تصفير لموافقة السواق لما يتغيّر السواق — تصفير مش موافقة');
ok(/out\.owner_ok = null/.test(SRV), 'server.js بيعمل تصفير للعرض بس (null) — مش موافقة');
ok(/const YES = '[^']+'/.test(OA) && /owner_ok: YES/.test(OA), 'القيمة اللي البوابة بتقراها معرّفة في opsaccept.js مرة واحدة');

console.log('\n== ٥) التطبيق بيسأل البابين الصح');
ok(/driver\/ops\/\$\{encodeURIComponent\(t\.code\)\}\/accept/.test(APP), 'الويب بيبعت قبول السواق على المسار الصح');
ok(/ops\/\$\{encodeURIComponent\([^)]*\)\}\/owner|ops\/' \+ encodeURIComponent\([^)]*\) \+ '\/owner/.test(APP) || /\/owner`/.test(APP), 'الويب بيبعت قبول المالك على portal/ops/:code/owner');
ok(/UI-019/.test(R(path.join('docs', 'not-in-repo.md'))), 'البند مسجّل في docs/not-in-repo.md باسم UI-019');

console.log('\nui-019: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
