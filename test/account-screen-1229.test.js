// ٢٩ ديسمبر ٢٠٢٦: #/account كانت بتطلع بيضا (perms أو خطأ) · أنواع شاحنات العميل فاضية · credit_status ناقص من الرد.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
ok(/if \(k === 'account'\) \{ try \{ return await portalMe\(\); \} catch \(e\)/.test(app), '١) [بنيوي] #/account بترسم «بياناتي» (portalMe) — مفيش صفحة فاضية');
ok(/portalShell\('account', h\('h1', \{ class: 'dz-h1' \}, 'حسابي'\), h\('div', \{ class: 'panel' \}, h\('div', \{ class: 'err' \}/.test(app), '١ب) [بنيوي] لو النداء فشل بتظهر رسالة وزرار إعادة محاولة مش صفحة فاضية');
ok(/إعادة المحاولة/.test(app) && /تعذّر تحميل بيانات الحساب/.test(app), '٢) [بنيوي] أي خطأ بيتعرض مع زرار «إعادة المحاولة»');
ok(/card\('حالة الائتمان'/.test(app), '٣) [بنيوي] كارت «حالة الائتمان» بيترسم في كشف الحساب');
ok(/لا يوجد حد ائتماني/.test(app), '٤) [بنيوي] لو الائتمان مش موجود بيكتب «لا يوجد حد ائتماني» بدل ما يختفي');
ok(/M\.DEFAULT_LISTS\.truck_types/.test(portal), '٥) [بنيوي] أنواع الشاحنات للعميل ليها fallback للافتراضي');
ok(/credit_status: pc2\.credit_status \|\| ''/.test(portal), '٦) [بنيوي] /portal/credit بيرجّع credit_status');
console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
