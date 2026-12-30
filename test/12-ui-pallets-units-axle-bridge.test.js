'use strict';
// test/12-ui-pallets-units-axle-bridge.test.js — توصيل ميزتين موجودتين بواجهة موجودة (٣٠ ديسمبر ٢٠٢٦)
// اللي بيتقاس: شاشة «البالتات» بقت بتنده مسارات الوحدات التلاتة وبتعرض الرصيد والمتأخر وحركة وحدة،
// وشاشة «حدود الحمولة» بقت بتعرض إجراء الكوبري والنولون المرجعي الاسترشادي.
// ومفيش شاشة تانية اتلمست: كل النصوص الجديدة جوّه الدالتين دول بس.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const iPallets = SRC.indexOf('async function pagePallets(main) {');
const PALLETS = SRC.slice(iPallets, iPallets + 16000);
const iAxle = SRC.indexOf('async function pageAxleLoads(main) {');
const AXLE = SRC.slice(iAxle, iAxle + 45000);

// ---------- بالتات ----------
ok(iPallets > 0, 'شاشة البالتات موجودة');
ok(/api\('pallets\/unit\/balance'\)/.test(PALLETS), 'الشاشة بتقرا رصيد الوحدات');
ok(/api\('pallets\/unit\/overdue'\)/.test(PALLETS), 'الشاشة بتقرا الوحدات المتأخرة');
ok(/api\('pallets\/unit\/move', \{ method: 'POST'/.test(PALLETS), 'الشاشة بتبعت حركة وحدة');
ok(/party: party\.value, unit: unit\.value, kind: kind\.value, qty: Number\(qty\.value\)/.test(PALLETS), 'الحركة بتبعت الطرف والوحدة والنوع والكمية');
ok(/رصيد الوحدات \(بالكميات\)/.test(PALLETS), 'قسم «رصيد الوحدات (بالكميات)» موجود');
ok(/متأخر/.test(PALLETS), 'قسم «متأخر» موجود');
ok(/PAL_UNIT_WRITE = \['admin', 'executive', 'operations', 'ops_mgr', 'data', 'fleet_mgr'\]/.test(PALLETS), 'زرار الحركة محدود بنفس أدوار الكتابة');
ok(/canUnit \? h\('button'/.test(PALLETS), 'الزرار بيظهر بس لصاحب الصلاحية');
ok(/x\.outstanding/.test(PALLETS) && /x\.days_late/.test(PALLETS), 'الجدول بيعرض المفتوح وأيام التأخير');

// ---------- حدود الحمولة ----------
ok(iAxle > 0, 'شاشة حدود الحمولة موجودة');
ok(/d\.overload_bridge_action/.test(AXLE), 'الشاشة بتقرا إجراء الكوبري من meta');
ok(/إجراء الكوبري الحالي/.test(AXLE), 'سطر «إجراء الكوبري الحالي» موجود');
ok(/api\('axleload\/ton-equivalent\?freight='/.test(AXLE), 'الشاشة بتحسب النولون المرجعي من الراوت');
ok(/استرشادي/.test(AXLE), 'الرقم معلّم «استرشادي»');
ok(/AXLE_ADV_ROLES = \['admin', 'executive', 'ops_mgr', 'operations', 'data', 'sales', 'accountant', 'reviewer'\]/.test(AXLE), 'الحساب محدود بأدوار لها صلاحية القراءة');
ok(/bridgeBox/.test(AXLE) && /ladTbl, bridgeBox/.test(AXLE), 'الصندوق ظاهر جنب سلّم العقوبات');

// ---------- مفيش لمس لشاشات تانية: كل ظهور للجديد جوّه الشاشتين ----------
function allIndexes(hay, needle) { const out = []; let i = hay.indexOf(needle); while (i >= 0) { out.push(i); i = hay.indexOf(needle, i + 1); } return out; }
const inPallets = (i) => i >= iPallets && i < iPallets + 16000;
const inAxle = (i) => i >= iAxle && i < iAxle + 45000;
const unitIdx = allIndexes(SRC, 'pallets/unit/');
ok(unitIdx.length >= 3 && unitIdx.every(inPallets), 'كل نداءات مسارات الوحدات جوّه شاشة البالتات بس', unitIdx);
const teIdx = allIndexes(SRC, 'axleload/ton-equivalent');
ok(teIdx.length === 1 && inAxle(teIdx[0]), 'نداء النولون المرجعي جوّه شاشة حدود الحمولة بس', teIdx);
const labIdx = allIndexes(SRC, 'رصيد الوحدات (بالكميات)').concat(allIndexes(SRC, 'إجراء الكوبري الحالي'));
ok(labIdx.length === 2 && labIdx.every((i) => inPallets(i) || inAxle(i)), 'النصوص الجديدة جوّه الشاشتين بس', labIdx);

console.log('\n12-ui-pallets-units-axle-bridge: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
