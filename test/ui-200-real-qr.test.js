'use strict';
// UI-200: الـQR بقى QR حقيقي من مكتبة qr-mini — مش مصفوفة عشوائية من hash.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const qr = fs.readFileSync(path.join(__dirname, '..', 'public', 'qr-mini.js'), 'utf8');
const i = app.indexOf('function simpleQrSvg(text) {');
const fn = i >= 0 ? app.slice(i, app.indexOf('async function siteAppsPage', i)) : '';
console.log('UI-200 — QR حقيقي');
t(/window\.dzQR && window\.dzQR\.matrix/.test(fn), 'بيستخدم مكتبة qr-mini الموجودة');
t(!/QR-style deterministic visual matrix/.test(fn), 'الوصف القديم «مصفوفة بصرية» اتشال');
t(!/hash \^= \(x \* 31 \+ y \* 17\)/.test(fn), 'مفيش توليد عشوائي من hash');
t(/M\[y\]\[x\]/.test(fn), 'بيرسم من مصفوفة الـQR الحقيقية');
t(/الاحتياطي|h\('small'/.test(fn), 'لو المكتبة مش محمّلة بيعرض النص بدل ما يرسم QR وهمي');
t(/function matrix|window\.dzQR = \{ matrix/.test(qr), 'qr-mini.js فيه matrix فعلية');
t(/qr-mini\.js/.test(fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8')), 'المكتبة محمّلة في الصفحة');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
