'use strict';
// test/ui-190-whatsapp-number.test.js — UI-190 (اتحدّث ٣١ ديسمبر ٢٠٢٦ بقرار main)
//   القرار الجديد: **مفيش رقم شخصي في أي واجهة**. الرقم 01000192313 كان متحطّ كافتراضي
//   لزرار واتساب الشركة (وتحت مسمى «رقم الشركة»)، ومحمد طلب يتشال ويظهر info@diziel.com.
//   السياسة دلوقتي:
//     ١) الافتراضي `contact_whatsapp_url` فاضي — مفيش رقم مدفون في الكود.
//     ٢) الزرار بيختفي لما الرقم فاضي (مش بيبني https://wa.me/ فاضي).
//     ٣) الرقم الشخصي ممنوع في meta.js / server.js / أي ملف منشور.
//     ٤) الودجت العايم بيقرا data-wa من السيرفر، ولو فاضي مايعرضش سطر واتساب.
//   أول ما يبقى فيه رقم واتساب رسمي للشركة: يتحط في الإعدادات ويرجع الزرار من غير أي كود.
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'meta.js'));
let ok = 0, bad = 0;
const t = (c, l, x) => { if (c) { ok++; console.log('✓ ' + l); } else { bad++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const v = M.DEFAULT_SETTINGS.contact_whatsapp_url;
t(v === '', '١) الافتراضي contact_whatsapp_url فاضي (مفيش رقم شخصي)', v);
t(!/201000192313|01000192313/.test(String(v || '')), '٢) الرقم الشخصي مش جوه الافتراضي', v);

const META = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
t(META.indexOf('201000192313') < 0 && META.indexOf('01000192313') < 0, '٣) meta.js مفيهوش الرقم خالص');

const S = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
t(S.indexOf('201000192313') < 0 && S.indexOf('01000192313') < 0, '٤) server.js مفيهوش الرقم');
t(/contact_whatsapp_url:\s*\(S\.contact && S\.contact\.whatsapp_url\) \|\| S\.contact_whatsapp_url/.test(S), '٥) السيرفر لسه بيبعت contact_whatsapp_url من الإعدادات للواجهة');
t(/data-wa="'\s*\+\s*_wa/.test(S), '٦) data-wa بتيجي من إعدادات الشركة (مش رقم مكتوب)');

const A = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const co = (A.match(/function coWa\(src\) \{[^\n]*\}/) || [''])[0];
t(!!co && /contact_whatsapp_url/.test(co), '٧) الواجهة بتقرا contact_whatsapp_url من الإعدادات');
t(A.indexOf('201000192313') < 0, '٨) الرقم مش مكتوب في الواجهة');
const waBtn = (A.match(/function waButton\([^\n]*\}/) || [''])[0];
t(/return href \? h\('a'/.test(waBtn), '٩) waButton بيرجّع null لما مفيش رابط ⇒ الزرار بيختفي مش بيبقى لينك ميت');

const W = fs.readFileSync(path.join(ROOT, 'public', 'landing-widget.js'), 'utf8');
t(/var WA = \(SELF && SELF\.dataset && SELF\.dataset\.wa\) \|\| ''/.test(W), '١٠) الودجت بيقرا data-wa من تاج السكريبت');
t(/if \(WA\) \{/.test(W) && /href="https:\/\/wa\.me\/' \+ WA/.test(W), '١١) الودجت بيعرض سطر واتساب بس لما يكون فيه رقم');

const files = [];
(function walk(d) { let it = []; try { it = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; } for (const x of it) { const p = path.join(d, x.name); if (x.isDirectory()) { if (x.name !== 'node_modules') walk(p); continue; } if (/\.(html|js|json|xml|txt)$/.test(x.name)) files.push(p); } })(path.join(ROOT, 'public'));
const hits = files.filter(f => { try { const t2 = fs.readFileSync(f, 'utf8'); return t2.indexOf('201000192313') >= 0 || t2.indexOf('01000192313') >= 0; } catch (e) { return false; } });
t(hits.length === 0, '١٢) الرقم مش في أي ملف منشور تحت public/', hits.slice(0, 3).map(f => path.relative(ROOT, f)).join(', '));

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
