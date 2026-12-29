// ٢٩ ديسمبر ٢٠٢٦: البوليصة للعميل — «إصدار undefined» + ٤٠٣ على مسار الطباعة + خطوة ١ مقفولة في طلب النقل.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const bol = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8');
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
// ١) خطوة ١ ما تطلبش نوع الشاحنة (الحقل في خطوة ٢)
const sw = app.slice(app.indexOf('const STEP_WORDS = {'), app.indexOf('const STEP_WORDS = {') + 500);
ok(!/1: \[[^\]]*نوع الشاحنة/.test(sw), '١) [بنيوي] خطوة ١ مش بتطلب «نوع الشاحنة»');
ok(/2: \[[^\]]*نوع الشاحنة/.test(sw), '٢) [بنيوي] خطوة ٢ هي اللي بتطلبه (مكان الحقل)');
// ٢) نسخة البوليصة في الرد
ok(/version: row\.version/.test(portal), '٣) [بنيوي] رد البوليصة للعميل فيه version (مفيش «إصدار undefined»)');
// ٣) مسار الطباعة مسموح للعميل مع تحقق الملكية
ok(/p\[2\] !== 'print' && \(!u \|\| !BOL_READ\.includes\(u\.role\)\)/.test(bol), '٤) [بنيوي] حارس البوليصة ما بيمنعش مسار الطباعة للعميل');
ok(/if \(!bolScopeOk\(row\)\) throw nf\('بوليصة غير موجودة'\)/.test(bol), '٥) [بنيوي] الملكية لسه بتتحقق قبل الطباعة (own-scope)');
console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
