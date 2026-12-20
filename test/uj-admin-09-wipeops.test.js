'use strict';
// UJ-ADMIN-09 (بند ٣٩) — تصفير بيانات التشغيل.
// الحكم: بوابة التأكيد المزدوج (wipegate.js) + المسار مربوط في server.js + تدقيق قبل التنفيذ.
// الموديول نقي (مفيش قاعدة بيانات)، فالاختبار ده بيشتغل في أي مكان.
const fs = require('node:fs'), path = require('node:path');
const CODE = process.env.DZ_CODE || path.join(__dirname, '..');
const G = require(path.join(CODE, 'wipegate.js'));
const WIPE = fs.readFileSync(path.join(CODE, 'wipeops.js'), 'utf8');
const SRV = fs.readFileSync(path.join(CODE, 'server.js'), 'utf8');
let pass = 0, fail = 0;
const chk = (n, c, x) => { if (c) { pass++; console.log('OK   ' + n); } else { fail++; console.log('FAIL ' + n + '  ' + (x || '')); } };

// ===== البوابة =====
const admin = { role: 'admin', username: 'boss' };
const ok = { confirm: G.CONFIRM_TOKEN, phrase: G.CONFIRM_PHRASE };
chk('1. مدير + كلمة السر + التوكن + العبارة = مسموح', G.check(admin, ok, true).ok === true);
chk('2. غير مدير مرفوض ٤٠٣', G.check({ role: 'executive' }, ok, true).status === 403 && !G.check({ role: 'executive' }, ok, true).ok);
chk('3. من غير كلمة السر مرفوض', !G.check(admin, ok, false).ok && G.check(admin, ok, false).status === 403);
chk('4. توكن غلط مرفوض', !G.check(admin, { confirm: 'x', phrase: G.CONFIRM_PHRASE }, true).ok);
chk('5. من غير العبارة العربية مرفوض', !G.check(admin, { confirm: G.CONFIRM_TOKEN }, true).ok);
chk('6. عبارة غلط مرفوضة', !G.check(admin, { confirm: G.CONFIRM_TOKEN, phrase: 'مسح' }, true).ok);
chk('7. التشكيل والمسافات مايفرقوش', G.check(admin, { confirm: G.CONFIRM_TOKEN, phrase: '  تصفير   التشغيل ' }, true).ok === true);
chk('8. مفيش جسم للطلب = مرفوض', !G.check(admin, null, true).ok);

// ===== الحارس الداخلي في run() لسه شغال =====
chk('9. run() بيرفض من غير allow أو متغير البيئة', /DIZIEL_ALLOW_WIPE[^\n]*!opts\.allow|!opts\.allow[^\n]*DIZIEL_ALLOW_WIPE/.test(WIPE.replace(/\s+/g, ' ')));
chk('10. run() بيرفض توكن غلط', /opts\.confirm !== CONFIRM/.test(WIPE));
chk('11. التوكن مصدره wipegate', /const CONFIRM = GATE\.CONFIRM_TOKEN/.test(WIPE));

// ===== المسار مربوط ومحمي =====
chk('12. المسار مسجل في server.js', /require\('\.\/wipeops'\)\.route/.test(SRV));
chk('13. المسار بيمرر reauth للسيرفر', /wipeops'\)\.route\(Object\.assign\(\{ reauth: reauth \}, ctx\)\)/.test(SRV));
chk('14. مدير النظام بس جوه الموديول', /u\.role\) !== 'admin'/.test(WIPE));
chk('15. GET معاينة بس (dryRun)', /method === 'GET'[^\n]*dryRun\(\)/.test(WIPE));
chk('16. تدقيق قبل التنفيذ (wipeops_start)', /'wipeops_start'/.test(WIPE));
chk('17. تدقيق بعد التنفيذ (wipeops_done)', /'wipeops_done'/.test(WIPE));
chk('18. تدقيق للرفض والفل (wipeops_refused/wipeops_failed)', /'wipeops_refused'/.test(WIPE) && /'wipeops_failed'/.test(WIPE));
chk('19. run() بيتنادى بـallow بعد البوابة بس', /GATE\.check\(u, b, reauthOk\)[\s\S]{0,600}run\(\{ confirm: b\.confirm, allow: true \}\)/.test(WIPE));
chk('20. نسخة احتياطية وتصدير قبل المسح جوه run()', /backupNow\('before-wipe'\)/.test(WIPE) && /exportAll\('pre-wipe'\)/.test(WIPE));
chk('21. run() بيرفض لو فيه جدول غير محسوم', /p\.blocking\.length\) throw/.test(WIPE));
chk('22. التصفير بيسيب المرجعي (REFERENCE موجودة)', /const REFERENCE = \[/.test(WIPE) && /const OPS = \[/.test(WIPE));

console.log('\nRESULT ' + (fail ? 'NO' : 'YES') + ' pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
