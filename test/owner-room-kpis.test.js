'use strict';
// ============================================================================
// غرفة المالك — الأرقام الستة ودلاء العربيات (OWNER-ROOM-KPIS)
//
// المرجع: أرقام وكيل الإثبات ٣٠/١٢/٢٠٢٦ —
//   نقلات اليوم ٨ (٤ ملغاة · ٤ سارية) · إيراد اليوم غير مسجّل · هامش ديسمبر ٣١٠٠٠
//   متأخرات ١١٢٥٥٨.٤٠ ج.م (٤ عملاء) · عربيات نشطة ١٣ من ٦٠ · عروض ٥٧ (٢٥ مفتوح · ٢٧ مقفول · ٥ ملغي)
//
// التيست بيبني نفس الأرقام كـfixture ويتأكد إن الحساب بيطلعها بالحرف،
// وإن **مجموع دلاء العربيات = عدد العربيات** (كل عربية في دلو واحد بالظبط).
//   node test/owner-room-kpis.test.js
// ============================================================================
const ORK = require('../owner-room-kpis');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const TODAY = '2026-12-30';
const TRUCK_STATUS = ['متاحة', 'نشط', 'في عملية', 'في صيانة', 'خارج الخدمة'];

// ---------- fixture: نفس أرقام المرجع ----------
const trucks = [];
for (let i = 0; i < 47; i++) trucks.push({ code: 'TR-A' + i, status: 'متاحة' });
for (let i = 0; i < 13; i++) trucks.push({ code: 'TR-N' + i, status: 'نشط' });

const operations = [];
for (let i = 0; i < 4; i++) operations.push({ code: 'OP-C' + i, start_date: TODAY, status: 'ملغاة', client_price: null, margin: null });
for (let i = 0; i < 4; i++) operations.push({ code: 'OP-V' + i, start_date: TODAY, status: 'جاري التنفيذ', client_price: null, margin: null });
// هامش الشهر: نقلات ديسمبر بربح 45000 والمصروفات المعتمدة 14000 → 31000
operations.push({ code: 'OP-M1', start_date: '2026-12-10', status: 'تم التسليم', client_price: 20000, margin: 30000 });
operations.push({ code: 'OP-M2', start_date: '2026-12-20', status: 'تم التسليم', client_price: 10000, margin: 15000 });

const offers = [];
for (let i = 0; i < 25; i++) offers.push({ code: 'OF-O' + i, status: ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض'][i % 4] });
for (let i = 0; i < 27; i++) offers.push({ code: 'OF-C' + i, status: 'تم الاتفاق' });
for (let i = 0; i < 5; i++) offers.push({ code: 'OF-X' + i, status: 'ملغي' });

const parties = [
  { code: 'CL-1', type: 'عميل', balance: 100000 },
  { code: 'CL-2', type: 'عميل', balance: 10000 },
  { code: 'CL-3', type: 'عميل', balance: 2500 },
  { code: 'CL-4', type: 'عميل', balance: 58.4 },
  { code: 'CL-5', type: 'عميل', balance: -5000 },   // دائن — مش متأخرات
  { code: 'SP-1', type: 'مورد', balance: 9000 },     // مورد — مش عميل
];

const expenses = [
  { date: '2026-12-05', amount: 10000, status: 'معتمد' },
  { date: '2026-12-15', amount: 4000, status: 'معتمد' },
  { date: '2026-12-16', amount: 7000, status: 'بانتظار الاعتماد' },   // مش معتمد — مايتخصمش
  { date: '2026-11-30', amount: 9999, status: 'معتمد' },              // شهر تاني
];

const k = ORK.kpis({ operations, offers, parties, trucks, expenses }, { today: TODAY, truckStatus: TRUCK_STATUS });

// ---------- ١) نقلات اليوم ----------
ok(k.trips_today.value === 8, 'نقلات اليوم = ٨', String(k.trips_today.value));
ok(k.trips_today.cancelled === 4, 'منها ٤ ملغاة', String(k.trips_today.cancelled));
ok(k.trips_today.valid === 4, 'و٤ سارية', String(k.trips_today.valid));

// ---------- ٢) إيراد اليوم ----------
ok(k.revenue_today.value === null, 'إيراد اليوم «غير مسجّل» (مفيش سعر عميل) مش صفر', String(k.revenue_today.value));

// ---------- ٣) هامش الشهر ----------
ok(k.margin_month.value === 31000, 'هامش ديسمبر = ٣١٠٠٠ (٤٥٠٠٠ ربح − ١٤٠٠٠ مصروف معتمد)', String(k.margin_month.value));

// ---------- ٤) متأخرات العملاء ----------
ok(Math.abs(k.dues_total.value - 112558.4) < 0.01, 'متأخرات العملاء = ١١٢٥٥٨.٤٠', String(k.dues_total.value));
ok(k.dues_total.customers === 4, '٤ عملاء عليهم أرصدة موجبة (الدائن والمورد برّه الحساب)', String(k.dues_total.customers));

// ---------- ٥) عربيات ----------
ok(k.trucks.active === 13, 'عربيات نشطة = ١٣', String(k.trucks.active));
ok(k.trucks.total === 60, 'إجمالي العربيات = ٦٠', String(k.trucks.total));
ok(k.trucks.buckets_sum === 60, 'مجموع الدلاء = ٦٠', String(k.trucks.buckets_sum));
ok(k.trucks.buckets_ok === true, 'كل عربية في دلو واحد بالظبط');
const b = Object.fromEntries(k.trucks.buckets.map((x) => [x.label, x.n]));
ok(b['متاحة'] === 47 && b['نشط'] === 13, 'الدلاء: متاحة ٤٧ · نشط ١٣', JSON.stringify(b));
ok(k.trucks.buckets.length === 5 && !b['غير محدد'], 'مفيش دلو «غير محدد» لما كل الحالات معروفة', String(k.trucks.buckets.length));

// ---------- ٦) عروض ----------
ok(k.orders.open === 25 && k.orders.total === 57, 'عروض مفتوحة ٢٥ من ٥٧', k.orders.open + '/' + k.orders.total);
ok(k.orders.closed === 27 && k.orders.cancelled === 5, 'مقفول ٢٧ · ملغي ٥');

// ---------- ٧) حالة شاذة: عربية بحالة برّه القايمة ----------
const odd = ORK.truckBuckets([{ code: 'T1', status: 'متاحة' }, { code: 'T2', status: 'حالة غريبة' }], TRUCK_STATUS);
ok(odd.sum === 2 && odd.unknown === 1 && odd.ok === true, 'الحالة الغريبة بتقع في «غير محدد» والمجموع بيفضل = العدد');

// ---------- ٨) مفيش أرقام ثابتة في الكود ----------
const fs = require('node:fs');
const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'owner-room-kpis.js'), 'utf8');
ok(!/112558|31000|84000/.test(src), 'مفيش رقم من المرجع مكتوب في الكود');


// ---------- ٩) العروض: مجموع الحالات = عدد العروض (زي العربيات) ----------
const ob = ORK.statusBuckets(offers.concat([{ code: 'OF-Z1', status: 'مسودة' }, { code: 'OF-Z2', status: '' }]), ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض', 'تم الاتفاق', 'مرفوض', 'ملغي']);
ok(ob.sum === 59 && ob.total === 59, 'مجموع حالات العروض = عدد العروض (٥٩ بعد إضافة ٢ بحالة برّه/فاضية)', ob.sum + '/' + ob.total);
ok(ob.unknown === 2, 'القيم اللي برّه القايمة (مسودة + فاضية) بتقع في «غير محدد»');
const offersInList = ORK.statusBuckets(offers, ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض', 'تم الاتفاق', 'مرفوض', 'ملغي']);
ok(offersInList.sum === 57 && offersInList.unknown === 0, 'عروض المرجع ٥٧ كلها داخل القايمة → المجموع ٥٧');

// ---------- ١٠) /api/kpi: عدد العربيات = الأسطول مش الأسطول + أكواد وهمية ----------
const kpiSrc = fs.readFileSync(require('node:path').join(__dirname, '..', 'kpi.js'), 'utf8');
ok(/trucks: fleet\.size/.test(kpiSrc), 'kpi.js: عدّاد العربيات = حجم الأسطول');
ok(/trucks_unknown: unknownTrucks\.size/.test(kpiSrc), 'kpi.js: أكواد النقلات اللي مش في الأسطول ليها عدّاد منفصل بالاسم');

console.log(fails ? 'FAIL ' + fails : 'PASS');
process.exit(fails ? 1 : 0);
