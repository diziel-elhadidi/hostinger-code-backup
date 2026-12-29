'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — UI-021 رجع «محتاج بناء»: البوابة ملهاش حاسبة سعر، والشيت كان بيدوّر على /api/calculator (مسار مش موجود).
// الحل: شاشة «حاسبة السعر» جوه بوابة العميل بتستخدم نفس حاسبة الموقع (priceCalc) ونفس الـAPI العام POST /api/pricing/quote،
// وبتعرض النطاق «من … إلى …». ممنوع أي قراءة لإعدادات التسعير من البوابة (GET /api/pricing للموظفين بس).
const N = require('./_named')('UI-021-CLIENT-CALC');
const app = N.read('public/app.js');
const srv = N.read('server.js');

// مدخل القايمة لازم يكون جوه فرع العميل: السطر اللي بعده مباشرة هو سطر تصاريح الدخول اللي في فرع العميل
const navLine = "items.push(['calc', 'حاسبة السعر', 'acct']);";
N.ok(app.indexOf(navLine) > 0 && app.indexOf(navLine) > app.indexOf("if (hm.kind === 'client') {") && app.indexOf(navLine) < app.indexOf("return { items, acctItem };", app.indexOf(navLine)), '١) «حاسبة السعر» في قايمة بوابة العميل (جوه فرع العميل)');
N.ok(/'calc'/.test(app.match(/if \(k === 'calc' && hm\.kind === 'client'\) return await portalCalc\(\);/) || ['']), '٢) راوت #/calc للعميل بيوصل لشاشة الحاسبة');

const _f0 = app.indexOf('function portalCalc() {');
const _f1 = app.indexOf('\n}\n', _f0);
const fn = _f0 >= 0 && _f1 > _f0 ? app.slice(_f0, _f1 + 3) : '';
N.ok(fn.length > 0, '٣) دالة portalCalc موجودة');
N.ok(/portalShell\('calc', h\('h1'[\s\S]{0,80}حاسبة السعر/.test(fn), '٤) الشاشة بتترسم جوه شل البوابة بعنوان «حاسبة السعر»');
N.ok(/api\('portal\/calc'/.test(fn), '٥) بتكلّم مسار حاسبة العميل المخصص POST /api/portal/calc (CLIENT-CALCULATOR) — مش مسار التسعير الداخلي');
N.ok(!/api\('pricing'\)/.test(fn), '٦) مفيش قراءة لإعدادات التسعير من البوابة (GET /api/pricing للموظفين بس)');
N.ok(!/api\/calculator/.test(fn) && !/api\/calculator/.test(srv), '٧) مفيش اعتماد على /api/calculator (المسار غير موجود — المسار الصح /api/pricing/quote)');
N.ok(/#\/request/.test(fn), '٨) بعد النتيجة فيه طريق مباشر «اطلب نقلة» (#/request)');
N.ok(/السعر النهائي بيتأكد في عرض السعر/.test(fn) && /المدى الاسترشادي/.test(fn), '٩) الشاشة بتوضح إن المدى استرشادي والنهائي في عرض السعر');
N.ok(!/api\('portal\/[^']*'\)/.test(fn), '١٠) الشاشة مابتحتاجش أي بيانات إضافية من السيرفر غير الـquote');

// النطاق: priceResult بيرسم «من … إلى …» لما السيرفر يرجّع low/high
const res = (app.match(/function priceResult\(q, o = \{\}\) \{[\s\S]*?\n\}/) || [''])[0];
N.ok(/q\.range\.low != null/.test(fn) && /'من'/.test(fn) && /'إلى'/.test(fn) && /q\.range\.high/.test(fn), '١١) الشاشة بتعرض نطاق «من … إلى …» من range اللي راجع من السيرفر (قرار UI-021)');
N.ok(/api\('portal\/calc', \{ method: 'POST'/.test(fn), '١٢) الطلب POST لـportal/calc من الشاشة نفسها');

// اللغة: كل النصوص الجديدة عربي
const strs = (fn.match(/'([^'\n]*)'/g) || []).map((x) => x.slice(1, -1)).filter((x) => x.length >= 4 && /[\u0600-\u06FF]/.test(x));
N.ok(strs.length >= 3 && !strs.some((x) => /[A-Za-z]{4,}/.test(x)), '١٣) نصوص الشاشة عربي بالكامل (مفيش خلط لغات)', strs.slice(0, 5));

N.done();
