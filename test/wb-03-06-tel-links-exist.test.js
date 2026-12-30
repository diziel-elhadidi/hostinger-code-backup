// ITEM: WB-03-06-TEL-LINKS-EXIST
'use strict';
// test/wb-03-06-tel-links-exist.test.js — WB-03-06 · «مفيش مكالمة خالص»
//
// البند (صف ١٨٠ في «دور: موظف ديزل»): «public/app.js فيه ٣ مواضع بتبني tel: لأرقام
// سواقين وعملاء — قاعدة «مفيش مكالمة خالص» مش مطبقة في الكود».
// معيار الإقفال: «يتعدل النص أو الشكل عند الموضع المذكور في عمود الدليل، ويتراجع بصريًا».
//
// النطاق الصح (بعد مراجعة main): القاعدة على أرقام العملاء والسواقين،
// مش على رقم الشركة المعلن. زر «اتصال» بتاع الشركة ميزة ويفضل شغال.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const perPerson = src.split('\n').filter((l) => /href:\s*'tel:'\s*\+\s*(x\.phone|.*\.phone\b)/.test(l));
ok(perPerson.length === 0, '١) مفيش رابط tel: على رقم عميل أو سواق', perPerson.slice(0, 2).join(' | '));
ok(/h\('span', \{ dir: 'ltr' \}, x\.phone\)/.test(src), '٢) رقم العميل في CRM بيتعرض كنص مش رابط مكالمة');
ok(/'aria-label': 'اتصل بينا'/.test(src), '٣) زر «اتصال» بتاع الشركة موجود');
ok(/const telHref = \(v\) =>/.test(src), '٤) دالة telHref بتاعة رقم الشركة موجودة');
const m = src.match(/const telHref = \(v\) => \{[^\n]*\}/);
ok(!!m && /'tel:'\s*\+/.test(m[0]), '٥) telHref بترجّع رابط tel: فعلي', m ? m[0].slice(0, 80) : 'not found');
ok(/const tel = pub && pub\.company_phone \? telHref\(pub\.company_phone\) : ''/.test(src), '٦) الشريط السفلي بيبني الرابط من company_phone');
try { new Function(src); ok(true, '٧) public/app.js بيتحلل بدون أخطاء'); }
catch (e) { ok(false, '٧) خطأ تحليل', e.message); }

console.log(fail ? '\nFAILED: ' + fail : '\nPASSED');
process.exit(fail ? 1 : 0);
