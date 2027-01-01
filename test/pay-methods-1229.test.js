// ٢٩ ديسمبر ٢٠٢٦ (قرار محمد): «ادفع الآن» بطريقتين بس — إيزي كاش · تحويل بنكي بإيصال (بانتظار تأكيد). مفيش كارت.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const seg = app.slice(app.indexOf('const pickMethod'), app.indexOf('const pickMethod') + 1400);
ok(/إيزي كاش — دفع أونلاين/.test(seg), '١) [بنيوي] خيار إيزي كاش موجود في شاشة اختيار الطريقة');
ok(/تحويل بنكي — ارفع صورة الإيصال/.test(seg), '٢) [بنيوي] خيار التحويل البنكي + الإيصال موجود');
ok(/transferReceiptForm/.test(seg), '٣) [بنيوي] التحويل بيروح على رفع الإيصال (نفس المسار الموجود)');
ok(!/بطاقة|فيزا|كارت|visa|mastercard/i.test(seg), '٤) [بنيوي] مفيش كارت ولا بوابة تانية في الخيارات');
ok(/disabled: !ezOk/.test(seg), '٥) [بنيوي] إيزي كاش بيتقفل لو الفلاج مش مفعّل، والتحويل البنكي بيفضل متاح');
ok(/h\('button', \{ class: 'btn gold sm', onclick: \(\) => pickMethod\(x\) \}, 'ادفع الآن'\)/.test(app), '٦) [بنيوي] زرار «ادفع الآن» بيظهر للعميل (مش مربوط بفلاج إيزي كاش)');
ok(/portal\/transfer-receipts/.test(app) && /transfer-receipts/.test(portal), '٧) [بنيوي] رفع الإيصال على المسار الحقيقي');
ok(/INSERT INTO attachments\(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by\)/.test(portal), '٨) [بنيوي] الإيصال بيتسجل كمرفق للطرف (بانتظار مراجعة المالية)');
console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
