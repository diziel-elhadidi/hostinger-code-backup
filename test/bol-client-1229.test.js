// ٢٩ ديسمبر ٢٠٢٦: البوليصة للعميل — «إصدار undefined» + ٤٠٣ على مسار الطباعة + خطوة ١ مقفولة في طلب النقل.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const bol = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8');
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
// ١) خطوة ١ ما تطلبش نوع الشاحنة (الحقل في خطوة ٢)
const _swi = app.indexOf('const STEP_WORDS = {');
const _swe = _swi < 0 ? -1 : app.indexOf('};', _swi);
const sw = _swi < 0 ? '' : app.slice(_swi, _swe + 2);
// 2026-12-31 (UI-TRUCK-TAXONOMY): بلوك الشاحنة كله (نوع الشاحنة · وصفها · محلي/دولي) اتنقل لخطوة ٣
//   (public/app.js: stepGoods.append(typeWrap, secGoods, insWrap)) — الحاجز فضل: خطوة ١ ما بتطلبهوش،
//   والطلب لازم يقع في نفس الخطوة اللي فيها الحقل.
ok(!/1: \[[^\]]*نوع الشاحنة/.test(sw), '١) [بنيوي] خطوة ١ مش بتطلب «نوع الشاحنة»');
ok(!/2: \[[^\]]*نوع الشاحنة/.test(sw), '٢) [بنيوي] خطوة ٢ مش بتطلبه (اتنقل مع الحقل)');
ok(/3: \[[^\]]*نوع الشاحنة/.test(sw), '٣) [بنيوي] خطوة ٣ هي اللي بتطلبه — نفس خطوة الحقل');
// ٢) نسخة البوليصة في الرد
ok(/version: row\.version/.test(portal), '٣) [بنيوي] رد البوليصة للعميل فيه version (مفيش «إصدار undefined»)');
// ٣) مسار الطباعة مسموح للعميل مع تحقق الملكية
ok(/p\[2\] !== 'print' && \(!u \|\| !BOL_READ\.includes\(u\.role\)\)/.test(bol), '٤) [بنيوي] حارس البوليصة ما بيمنعش مسار الطباعة للعميل');
ok(/if \(!bolScopeOk\(row\)\) throw nf\('بوليصة غير موجودة'\)/.test(bol), '٥) [بنيوي] الملكية لسه بتتحقق قبل الطباعة (own-scope)');
console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
