'use strict';
// test/uj-client-05-a-bol-delivery.test.js — UJ-CLIENT-05-A
//   البوليصة للعميل: «إزاي تتسلم؟» حقل في فورم طلب العميل وبيتحقق في خطوة ٤ (التحميل والتفريغ)،
//   مش في خطوة ١، والعميل بيملى منه طريقة التسليم (ورقية/واتساب/توقيع إلكتروني).
const fs = require('fs'), path = require('path');
const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

// ١) الحقل موجود في فورم العميل بلافته
ok(/fld\('unload_papers', 'البوليصة: إزاي تتسلم\؟ \*'/.test(A), '١) حقل «البوليصة: إزاي تتسلم؟» موجود في فورم طلب العميل');

// ٢) بيتحقق في خطوة ٤ مش خطوة ١
const i = A.indexOf('const STEP_WORDS = {');
const _end = i < 0 ? -1 : A.indexOf('};', i);
const sw = i < 0 ? '' : A.slice(i, _end + 2);   // 2026-12-31: البلوك كبر بالتعليقات — القص على نهايته مش ٦٠٠ حرف
const s1 = (sw.match(/\n\s*1: \[([^\]]*)\]/) || ['', ''])[1];
const s4 = (sw.match(/\n\s*4: \[([^\]]*)\]/) || ['', ''])[1];
ok(s1.indexOf('البوليصة') < 0, '٢) خطوة ١ مش بتطلب البوليصة', s1.slice(0, 60));
ok(s4.indexOf('البوليصة') >= 0, '٣) خطوة ٤ (التحميل والتفريغ) هي اللي بتتحقق منها', s4.slice(0, 60));

// ٣) إجبارية لما تكون ورقية من العميل
// BOL-TEST-FOLLOWS-CODE (١ يناير ٢٠٢٧): دمج الشاشات غيّر طريقة قراءة الحقل من الـDOM
//   (`w.unload_papers.value` ← `domV('unload_papers', w.unload_papers)`) — القاعدة نفسها ما اتغيّرتش.
//   التيست كان بيدوّر على النص القديم بالحرف، فبقى أحمر من غير أي عيب منتج.
ok(/if \(papersReq\(\) && !(?:w\.unload_papers\.value|domV\('unload_papers', w\.unload_papers\))\) miss\.push\('البوليصة: إزاي تتسلم\؟'\)/.test(A), '٤) البوليصة إجبارية لما تكون «ورقية من العميل»');

// ٤) الحقل بيتنقل لحاوية خطوة التشغيل مع باقي عناصرها
const j = A.indexOf("kids.slice(2).forEach((n) => stepOps.append(n));");
ok(j > 0 && A.indexOf("fld('unload_papers'") < j, '٥) الحقل جوه حاوية خطوة ٤ (بتتنقل معاها)');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
