// UI-SITE-COPY-001: بار «نسخة تجريبية» (dz-beta-bar) ما يظهرش في صفحات الموقع العام
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const root = path.join(__dirname, '..', 'public');
function walk(d, out = []) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'site-preview') walk(p, out); } else if (e.name.endsWith('.html')) out.push(p); } return out; }
const files = walk(root);
ok(files.length > 50, 'لقيت صفحات الموقع العام: ' + files.length);
const bad = files.filter(f => { const s = fs.readFileSync(f, 'utf8'); return s.includes('dz-beta-bar') || s.includes('dz-beta-banner-css'); });
ok(bad.length === 0, 'مفيش أي صفحة فيها البار' + (bad.length ? ' — لكن: ' + bad.slice(0, 3).map(f => path.relative(root, f)).join(', ') : ''));
ok(!fs.readFileSync(path.join(root, 'ar', 'services', 'index.html'), 'utf8').includes('نسخة تجريبية'), 'صفحة الخدمات نضيفة من نص «نسخة تجريبية»');
ok(fs.readFileSync(path.join(root, 'ar', 'index.html'), 'utf8').includes('dz-head'), 'الهيدر الأساسي لسه موجود (ما اتشالش بالغلط)');
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
