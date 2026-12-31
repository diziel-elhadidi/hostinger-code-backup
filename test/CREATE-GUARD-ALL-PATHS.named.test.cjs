'use strict';
// test/CREATE-GUARD-ALL-PATHS.named.test.cjs — حارس إيقاف خدمة المتأخرين على كل مسار بيعمل طلب
//   العيب: الحارس كان على مسارات فرعية، وفيه مسارات بتعمل صف في offers من غيره.
//   التيست بيلف على كل ملف بيعمل `insert('offers')` ويتأكد إن فيه نداء لـcreateguard.
const fs = require('fs'), path = require('path');
const R = require('./_stubdb').runner();
const root = path.join(__dirname, '..');

// كل ملفات المنتج اللي بتعمل طلب (offers) — من مسح الكود، مش من الذاكرة
const files = fs.readdirSync(root)
  .filter((f) => f.endsWith('.js') && !f.startsWith('test'))
  .filter((f) => /insert\(['"]offers['"]|INSERT INTO offers/i.test(fs.readFileSync(path.join(root, f), 'utf8')));

R.ok(files.length >= 8, 'CREATE-GUARD · لقينا مسارات إنشاء الطلب', files.length);
const missing = files.filter((f) => !/createguard/.test(fs.readFileSync(path.join(root, f), 'utf8')));
R.ok(missing.length === 0, 'CREATE-GUARD · كل مسار بيعمل طلب فيه حارس', missing);

// الحارس بيغطي إيقاف الخدمة فعلًا (مش بس اسمه موجود)
const cg = fs.readFileSync(path.join(root, 'createguard.js'), 'utf8');
R.ok(/collect\.guardOrThrow|guardOrThrow/.test(cg), 'CREATE-GUARD · الحارس بينادي إيقاف الخدمة');
R.ok(/credit-gate|creditGate/.test(cg), 'CREATE-GUARD · الحارس بيغطي بوابة الائتمان');

// المسار المركزي بقى محروس
const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
R.ok(/createOffer:[\s\S]{0,600}createguard'\)\.guard/.test(srv), 'CREATE-GUARD · createOffer المركزي محروس');

R.done('CREATE-GUARD-ALL-PATHS');
