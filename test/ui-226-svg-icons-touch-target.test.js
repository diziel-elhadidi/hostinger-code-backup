'use strict';
// UI-226: أزرار المكان/المساعد/المحادثة أيقونات SVG بدل الإيموجي، ومساحة لمس 44px.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
console.log('UI-226 — أيقونات ومساحة لمس');
t(/const EMO_ICON = \{/.test(app), 'فيه مجموعة أيقونات SVG');
t(/const emoIcon = \(name, size\) => icon\(/.test(app), 'فيه دالة موحّدة لرسمها');
t(!/\}, '📍'\)/.test(app), 'زرار تحديد النقطة مابقاش إيموجي');
t(!/\}, '📌'\)/.test(app), 'زرار «اختار من أماكني» مابقاش إيموجي');
t(!/\}, '💾'\)/.test(app), 'زرار الحفظ مابقاش إيموجي');
t(/min-width:44px;min-height:44px/.test(css), 'مساحة اللمس ٤٤px على الأقل');
t(/\.dz-ptrow \.pt-ico svg\{width:18px;height:18px\}/.test(css), 'الأيقونة بحجم ثابت مش حسب جهاز');
t(/aria-label/.test(app), 'الأزرار لسه معلَّمة لقارئ الشاشة');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
