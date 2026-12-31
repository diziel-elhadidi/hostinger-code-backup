'use strict';
// TEST-FIXTURE-FILTER-OFF-1231: التيست بيعمل صفوفه بنفسه (والدرّيل اسمه dz-test-* فبيتوسم is_test)،
// وفلتر القراءة شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// نفس نمط test/uj-36-ar01-archive.test.js (TEST-FIXTURE-FILTER-OFF-1227).
process.env.FORCE_TEST_FILTER = '0';
// test/uj-261-load08-weigh-photo.test.js — بند ٢٦١ (UJ-LOAD-08): صورة تذكرة الميزان مع كل وزن.
//   node test/uj-261-load08-weigh-photo.test.js
const fs = require('node:fs'), path = require('node:path');
const S = require('./_ujseed');
const { D, op } = S('uj261');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

require('../weighmatch').ensure();
const W = require('../weigh');

// ===== ١) الوزن بيتسجل بصورة التذكرة على النقلة =====
const a = W.addPart({ op: op, side: 'load', gross: 30000, tare: 12000, photo: 'ticket-load-1.jpg', by: 'qa-261' });
ok(a && a.part_id > 0 && a.net_kg === 18000, 'جزء وزن التحميل اتحفظ (صافي ١٨٠٠٠ كجم)');
const p1 = W.partsOf(op, 'load')[0];
ok(p1 && p1.photo === 'ticket-load-1.jpg', 'صورة التذكرة محفوظة مع جزء الوزن نفسه', p1 && p1.photo);

// ===== ٢) الجزء اللي من غير صورة بيتسجل بلا صورة — يعني صورة ناقصة = وزن مرفوض في مسار السواق =====
W.addPart({ op: op, side: 'unload', gross: 29500, tare: 12000, by: 'qa-261' });
const p2 = W.partsOf(op, 'unload')[0];
ok(p2 && !p2.photo, 'جزء التفريغ من غير صورة اتسجل بصورة فاضية', p2 && p2.photo);

// ===== ٣) الوزن المعتمد = مجموع الأجزاء، والتذكرة بتتزامن =====
const t = W.syncTicket(op);
ok(t && t.load_weight === 18000 && t.unload_weight === 17500, 'تذكرة الميزان اتزامنت مع مجموع الأجزاء', t && { load: t.load_weight, unload: t.unload_weight });

// ===== ٤) مسار السواق بيرفض الوزن من غير صورة تذكرة =====
const drv = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');
ok(/وزن التحميل محتاج صورة تذكرة الميزان الأول/.test(drv), 'مسار السواق بيرفض وزن التحميل من غير صورة');
ok(/وزن التفريغ محتاج صورة تذكرة الميزان الأول/.test(drv), 'مسار السواق بيرفض وزن التفريغ من غير صورة');
ok(/weigh_parts WHERE operation=\? AND side=\? AND photo IS NOT NULL/.test(drv), 'الفحص بيدوّر على صورة فعلية لكل جانب');

// ===== ٥) صورة الميزان بتتخدم من مسارها =====
const wm = fs.readFileSync(path.join(__dirname, '..', 'weighmatch.js'), 'utf8');
ok(/p\[1\] === 'photo' && method === 'GET'/.test(wm), 'مسار صورة الميزان موجود (/api/weigh/photo/<id>)');
ok(/isDriverOf\(u, o\) \|\| isClientOf\(u, o\) \|\| isStaff\(u\)/.test(wm), 'الصورة بتتفتح للسواق والعميل والموظفين بس');
ok(/KIND_LOAD, KIND_UNLOAD\]\.indexOf\(a\.kind\) < 0/.test(wm), 'مسار الصورة بيرفض أي مرفق مش صورة ميزان');
const ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'weigh', 'weigh.js'), 'utf8');
ok(/\/api\/weigh\/photo\//.test(ui), 'شاشة الوزن بتعرض صورة التذكرة المحفوظة');

console.log('\n' + (fail ? '✗' : '✓') + ' 261 (UJ-LOAD-08): ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
