// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-SIGNUP-DUPLICATE-KIND-CHOICE:
// «نوع الحساب» و«نوع العميل» كانوا اختيارين متشابهين في نفس الفورم (عميل/مورد/سائق/موظف/وكيل · شركة/فرد).
// الإصلاح: كل اختيار ليه معنى واحد واضح — نوع الحساب (مين انت) وصفة العميل (شركة/فرد)، ومن غير «موظف» على الموقع.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

ok(/const SITE_KINDS = \{ client:/.test(app), '١) [بنيوي] فيه قايمة أنواع مخصصة للموقع (SITE_KINDS)');
ok(/CLIENT-SIGNUP-DUPLICATE-KIND-CHOICE/.test(app), '٢) [بنيوي] الإصلاح موثّق في الكود بكود البند');
const siteKinds = (app.match(/const SITE_KINDS = \{([^}]*)\}/) || ['', ''])[1];
ok(!/staff/.test(siteKinds), '٣) [بنيوي] «موظف في الشركة» مش في اختيارات الموقع', siteKinds.slice(0, 80));
ok(/client: 'عميل — عندي بضاعة أشحنها'/.test(app) && /supplier: 'مورد — عندي شاحنات'/.test(app), '٤) [بنيوي] كل نوع مكتوب بوصفه اللي بيفرقه عن التاني');
ok(/Object\.entries\(SITE_KINDS\)\.map/.test(app), '٥) [بنيوي] فورم التسجيل بيقرا من SITE_KINDS');
ok(/fld\('صفتك: شركة أم فرد؟'/.test(app), '٦) [بنيوي] خانة نوع العميل اسمها بقى «صفتك: شركة أم فرد؟» — مش «نوع العميل»');
ok(!/fld\('نوع العميل'/.test(app), '٧) [بنيوي] مفيش لابل «نوع العميل» تاني (اللبس اتشال)');
ok(/if \(!APP && !SITE_KINDS\[kind\]\) kind = 'client';/.test(app), '٨) [بنيوي] حارس: التسجيل على الموقع مايبدأش بنوع مش في القايمة (موظف)');
ok(/موظف في ديزل؟ حسابك بيتعمل من إدارة الشركة/.test(app), '٩) [بنيوي] بدل التوست الأحمر: سطر واضح إن حساب الموظف بيتعمل من الإدارة');
console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
process.exit(fail ? 1 : 0);
