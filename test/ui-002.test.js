'use strict';
// test/ui-002.test.js — UI-002
// العيب المبلَّغ: رابط tel: في شاشة SOS بيطلع فاضي لأن الـregex مكتوب /[^\\d+]/ فبيمسح كل الأرقام.
// التحقق: النمط ده مش موجود، ومفيش أي tel: بيتبني من رقم بيمر على regex ممكن يفضّيه.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// النمط الغلط: [^\\d+] — بيشيل الأرقام كلها
ok(!/\[\^\\\\\\\\d\+\]/.test(SRC), 'النمط الغلط [^\\\\d+] مش موجود');
ok(!/\.replace\(\/\[\^\\\\\\\\d\+\]\/g/.test(SRC), 'مفيش replace بالنمط الغلط');
// النمط الصح موجود في telHref
ok(/const telHref = \(v\) => \{ const d = arDigits\(String\(v \|\| ''\)\)\.replace\(\/\[\^\\d\+\]\/g, ''\)/.test(SRC), 'telHref بيستخدم [^\\d+] الصح');
// شاشة SOS: مفيش زرار اتصال — محادثة الرحلة
ok(!/اتصال بالسائق/.test(SRC), 'شاشة SOS مافيهاش زرار «اتصال بالسائق» (بقى محادثة الرحلة)');
// كل tel: بيتبني من رقم خام مش من regex
const _noComments = SRC.replace(/\/\*[\s\S]*?\*\//g, '');   // الكومنتات مش روابط
const tels = _noComments.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /'tel:'/.test(l));
// WB-03-06: روابط tel: على أرقام العملاء اتشالت بقرار («مفيش مكالمة خالص») — فاضل رابط واحد: رقم الشركة.
ok(tels.length === 1, 'tel: باقي في موضع واحد بس (رقم الشركة) — مفيش روابط على أرقام العملاء', tels.map(([n]) => n));
ok(tels.every(([, l]) => !/replace\(/.test(l) || /\[\^\\d\+\]/.test(l)), 'مفيش tel: بيتبني من رقم بيمر على regex غلط');

console.log('\nui-002: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
