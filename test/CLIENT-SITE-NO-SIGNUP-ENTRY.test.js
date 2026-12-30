'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-SITE-NO-SIGNUP-ENTRY:
// الموقع التسويقي كان فيه «تسجيل الدخول» بس — مفيش زرار «افتح حساب» واضح. المطلوب: مدخل تسجيل صريح في هيدر الموقع.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('CLIENT-SITE-NO-SIGNUP-ENTRY');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const top = (app.match(/function siteTop\(pub = S\.pub \|\| \{\}\) \{[\s\S]{0,2400}?\n\}/) || [''])[0];

N.ok(!!top, '١) [بنيوي] دالة هيدر الموقع موجودة');
N.ok(/dz-signup-btn/.test(top), '٢) [بنيوي] الهيدر فيه زرار تسجيل (dz-signup-btn)');
N.ok(/'افتح حساب'/.test(top), '٣) [بنيوي] نص الزرار «افتح حساب» — واضح إنه تسجيل مش طلب رحلة');
N.ok(/onclick: \(\) => showSignup\('client'\)/.test(top), '٤) [بنيوي] الزرار بيفتح فورم التسجيل للعميل');
N.ok(/'تسجيل الدخول'/.test(top), '٥) [بنيوي] «تسجيل الدخول» لسه موجود لأصحاب الحسابات');
N.ok(/S\.account/.test(top), '٦) [بنيوي] صاحب الحساب بيشوف «حسابي» بدل الزرارين');
const dock = (app.match(/function siteDock\(pub\) \{[\s\S]{0,1200}?\n\}/) || [''])[0];
N.ok(/S\.account \? it\(IC\.user, 'حسابي', openAccount\) : it\(IC\.user, 'دخول'/.test(dock), '٧) [بنيوي] شريط الموبايل فيه مدخل حساب/دخول للزائر');
N.done();
