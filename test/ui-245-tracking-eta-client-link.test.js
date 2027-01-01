'use strict';
// test/ui-245-tracking-eta-client-link.test.js — UI-245
// العيب: خريطة التتبع بتعرض آخر موقع والسرعة بس — مفيش وقت وصول متوقع (ETA) ولا تأخير عن الميعاد،
// ومفيش زرار «رابط تتبع للعميل» من هنا (كان فيه رابط للسائق بس).
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const TRK = fs.readFileSync(path.join(ROOT, 'track.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// السيرفر: بيحسب ETA والميعاد
ok(/const _etaMin = _km != null \? Math\.max\(1, Math\.round\(\(_km \/ 50\) \* 60\)\) : null;/.test(TRK), 'السيرفر بيحسب وقت الوصول المتوقع (نفس متوسط ٥٠ كم/س بتاع رابط العميل)');
ok(/remaining_km: _km, eta_minutes: _etaMin, eta_at: _etaAt, due_at: _dueAt/.test(TRK), 'الرد بقى فيه المسافة والـETA والميعاد');
ok(/o\.delivery_date/.test(TRK), 'الميعاد جاي من تاريخ التسليم الفعلي مش مخترع');

// العميل: بيعرضهم
ok(/الوصول المتوقع: /.test(SRC), 'الشاشة بتعرض الوصول المتوقع');
ok(/متأخر ' \+ dmin \+ ' دقيقة عن الميعاد/.test(SRC), 'وبتحسب التأخير عن الميعاد');
ok(/في الميعاد/.test(SRC), 'ولو في الميعاد بتقولها');

// زرار رابط العميل
ok(/shareLinkDialog\(t\)/.test(SRC), 'فيه زرار «رابط تتبع للعميل» بينده نفس حوار رابط المشاركة');
ok(/رابط تتبع للعميل/.test(SRC), 'الزرار مكتوب بمعناه');

// مفيش حاجة اتشالت
ok(/رابط السائق/.test(SRC), 'رابط السائق لسه موجود');
ok(/السرعة /.test(SRC), 'السرعة لسه بتظهر');
ok(/فتح في خرائط جوجل/.test(SRC), 'رابط خرائط جوجل لسه موجود');

console.log('\nui-245: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
