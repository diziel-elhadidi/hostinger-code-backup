'use strict';
// UJ-DEP-27 — شروط «تحرك للتحميل» مبنية وظاهرة (الزر يظهر لما تتحقق، والسبب يظهر لما تمنع)
const fs = require('node:fs'); const path = require('node:path');
const { readiness } = require('../movegate');
let f = 0; const ok = (c, l, x) => { if (!c) { f++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const BASE = { stage_no: 4, has_truck: 1, has_driver: 1, client_ok: 'موافق', accept_state: 'accepted', deposit: { mode: 'block', missing: 0, cur: 'EGP' }, today: '2026-12-21' };

// ١) الحالة الجاهزة
const r1 = readiness(BASE);
ok(r1.can_move === true && r1.blockers.length === 0, 'كل الشروط متحققة → التحرك متاح');
ok(r1.conditions.length >= 4 && r1.conditions.every(c => c.ok), 'الشروط كلها ظاهرة ومتحققة (مش مخفية)');

// ٢) كل شرط لوحده بيمنع وبسبب مفهوم
const noDriver = readiness(Object.assign({}, BASE, { has_driver: 0 }));
ok(noDriver.can_move === false && noDriver.blockers[0].key === 'assign' && /سواق/.test(noDriver.blockers[0].why), 'مفيش سواق → ممنوع بسبب واضح', noDriver.blockers[0] && noDriver.blockers[0].why);
const noClient = readiness(Object.assign({}, BASE, { client_ok: '' }));
ok(noClient.can_move === false && noClient.blockers.some(b => b.key === 'client'), 'العميل لسه ماوافقش → ممنوع');
const pend = readiness(Object.assign({}, BASE, { accept_state: 'pending_owner' }));
ok(pend.can_move === false && /مالك العربية/.test(pend.blockers.find(b => b.key === 'accept').why), 'مستنية موافقة المالك → سببها مكتوب');
const pendD = readiness(Object.assign({}, BASE, { accept_state: 'pending_driver' }));
ok(/السواق/.test(pendD.blockers.find(b => b.key === 'accept').why), 'مستنية قبول السواق → سببها مكتوب');

// ٣) الديبوزيت: block بيمنع، warn بيسجل بس
const depBlock = readiness(Object.assign({}, BASE, { deposit: { mode: 'block', missing: 500, cur: 'EGP' } }));
ok(depBlock.can_move === false && /500/.test(depBlock.blockers.find(b => b.key === 'deposit').why), 'وضع block وناقص ٥٠٠ → ممنوع والرقم ظاهر');
const depWarn = readiness(Object.assign({}, BASE, { deposit: { mode: 'warn', missing: 500, cur: 'EGP' } }));
ok(depWarn.can_move === true, 'وضع warn بيسجل ومبيمنعش');
const depOff = readiness(Object.assign({}, BASE, { deposit: { mode: 'off', missing: 0 } }));
ok(depOff.can_move === true && !depOff.conditions.some(c => c.key === 'deposit'), 'وضع off → الشرط مش ظاهر أصلًا');

// ٤) التصاريح
const perm = readiness(Object.assign({}, BASE, { permits: [{ label: 'تصريح نقل', exp: '2026-12-01' }, { label: 'تصريح ميناء', exp: '2027-01-01' }] }));
ok(perm.can_move === false && /تصريح نقل/.test(perm.blockers.find(b => b.key === 'permits').why), 'تصريح منتهي بيمنع واسمه مكتوب');
ok(!/تصريح ميناء/.test(perm.blockers.find(b => b.key === 'permits').why), 'التصريح الساري مش متسجل كمانع');

// ٥) بعد التحرك
const done = readiness(Object.assign({}, BASE, { stage_no: 5 }));
ok(done.already_moved === true && done.can_move === false, 'بعد تسجيل المرحلة ٥ مفيش زر تاني');

// ٦) التوصيل: راوت + شاشة
const SG = fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8');
ok(/p\[2\] === 'move-ready'/.test(SG) && /movegate'\)\.readiness/.test(SG), 'راوت move-ready مبني على movegate (مفيش حساب مكرر)');
ok(/OFFICE\.includes\(u\.role\)/.test(SG), 'الراوت مقفول على صلاحيات المكتب');
const UI = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/\/move-ready'\)/.test(UI) && /'تحرك للتحميل'/.test(UI), 'شاشة النقلة بتنادي الراوت وبتعرض زر «تحرك للتحميل»');
// FRAGILE-TESTS (٢٢ ديسمبر ٢٠٢٦، أمر main): الفحص كان بيدور على اسم المتغير (mv) في السطر،
//   والكود بقى const conds = (ug.conditions || []).map((c) => ... — السلوك زي ما هو.
//   بنقيس إن الشروط بتترسم، مش اسم المتغير.
ok(/conditions\s*\|\|\s*\[\]\)\.map\(\(c\)\s*=>/.test(UI), 'الشاشة بترسم كل الشروط (مش الزر بس) من مصفوفة conditions');

console.log('\n' + (f ? f + ' ✗' : '0 ✗ — ALL OK'));
process.exit(f ? 1 : 0);
