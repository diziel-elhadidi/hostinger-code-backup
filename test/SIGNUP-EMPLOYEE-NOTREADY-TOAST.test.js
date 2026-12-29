'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند SIGNUP-EMPLOYEE-NOTREADY-TOAST:
// اختيار «موظف في الشركة» في index.html#signup كان بيطلع توست أحمر «هذه الشاشة غير جاهزة للحولة الآن» (وفيها غلطة مطبعية).
// الصواب: الموظف مالوش تسجيل ذاتي — الخيار مايتعرضش أصلًا، وفيه سطر واضح يقول له يعمل إيه.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('SIGNUP-EMPLOYEE-NOTREADY-TOAST');
const dir = path.join(ROOT, 'public');
const app = fs.readFileSync(path.join(dir, 'app.js'), 'utf8');

N.ok(!/غير جاهزة للحولة|غير جاهز للحولة/.test(app), '١) نص «الحولة» (الغلطة المطبعية) مش موجود في الواجهة');
N.ok(!/هذه الشاشة غير جاهزة/.test(app), '٢) التوست الأحمر «هذه الشاشة غير جاهزة» اتشال من التسجيل');
const siteKinds = (app.match(/const SITE_KINDS = \{([^}]*)\}/) || ['', ''])[1];
N.ok(siteKinds && !/staff/.test(siteKinds), '٣) «موظف في الشركة» مش في اختيارات تسجيل الموقع', siteKinds.slice(0, 90));
N.ok((siteKinds.match(/(client|supplier|driver|agent)\s*:/g) || []).length === 4, '٤) الأنواع المعروضة أربعة: عميل · مورد · سائق · وكيل');
N.ok(/موظف في ديزل؟ حسابك بيتعمل من إدارة الشركة/.test(app), '٥) [بنيوي] سطر واضح بيقول للموظف إن حسابه بيتعمل من الإدارة');
N.ok(/if \(!APP && !SITE_KINDS\[kind\]\) kind = 'client';/.test(app), '٦) [بنيوي] حارس: الفورم مايبدأش بنوع مش معروض (staff) لو الرابط جابه');
const codes = fs.readFileSync(path.join(ROOT, 'codes.js'), 'utf8');
N.ok(/الموظفين مالهمش تسجيل ذاتي/.test(codes), '٧) [بنيوي] قاعدة «الموظفين مالهمش تسجيل ذاتي» قايمة في codes.js');
N.done();
