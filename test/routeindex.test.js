'use strict';
// ============================================================================
// بند: مؤشر أسعار الخطوط كمنتج اشتراك — routeindex.js
//   node test/routeindex.test.js
//   بيثبت: الأسبوع بيتحسب صح، التجميع من price_log، الحد الأدنى للعينة
//   (مفيش بيانات = مفيش مؤشر، مش صفر)، والاشتراك بيفتح المؤشر لغيره لأ.
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'routeindex-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT);
CREATE TABLE price_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, side TEXT, kind TEXT, party TEXT, party_name TEXT, offer TEXT, ref TEXT,
  from_place TEXT, to_place TEXT, cargo TEXT, tons REAL, trucks INTEGER, price REAL, basis TEXT, per_truck REAL, per_ton REAL, via TEXT, by TEXT, final INTEGER, currency TEXT);
`);
db.prepare('INSERT INTO parties(code,name) VALUES(?,?)').run('CD-001', 'شركة الدلتا');
db.prepare('INSERT INTO parties(code,name) VALUES(?,?)').run('CD-002', 'مصنع النيل');
const add = (at, side, from, to, truck, ton, cur) => db.prepare('INSERT INTO price_log(at,side,from_place,to_place,per_truck,per_ton,currency) VALUES(?,?,?,?,?,?,?)').run(at, side, from, to, truck, ton, cur);
// أسبوع 2026-W51 = ٢١ إلى ٢٧ ديسمبر. خط القاهرة→الإسكندرية: ٤ أسعار مورد
add('2026-12-21T10:00:00Z', 'مورد', 'القاهرة', 'الإسكندرية', 10000, 500, 'EGP');
add('2026-12-22T10:00:00Z', 'مورد', 'القاهرة', 'الإسكندرية', 12000, 600, 'EGP');
add('2026-12-23T10:00:00Z', 'مورد', 'القاهرة', 'الإسكندرية', 11000, 550, 'EGP');
add('2026-12-24T10:00:00Z', 'مورد', 'القاهرة', 'الإسكندرية', 14000, 700, 'EGP');
// خط تاني بسعرين — أقل من الحد الأدنى
add('2026-12-21T10:00:00Z', 'مورد', 'طنطا', 'المنصورة', 6000, 300, 'EGP');
add('2026-12-22T10:00:00Z', 'مورد', 'طنطا', 'المنصورة', 7000, 350, 'EGP');
// سعر بره الأسبوع (الأسبوع اللي قبله) — مايتحسبش
add('2026-12-15T10:00:00Z', 'مورد', 'القاهرة', 'الإسكندرية', 99999, 9999, 'EGP');

const RI = require('../routeindex').setDb({ db, now: () => '2026-12-27T12:00:00Z', audit: () => {}, getSettings: () => ({}) });

// ---- ١) حساب الأسبوع ----
eq(RI.weekOfDate('2026-12-21'), '2026-W52', '٢١ ديسمبر ٢٠٢٦ = أسبوع ISO ٥٢');
const rng = RI.weekRange('2026-W52');
eq(rng.start, '2026-12-21', 'بداية الأسبوع ٢١ ديسمبر (الاثنين)');
eq(rng.end, '2026-12-27', 'نهاية الأسبوع ٢٧ ديسمبر (الأحد)');
eq(rng.next, '2026-12-28', 'حد الاستعلام الحصري = الاثنين اللي بعده');
ok(RI.weekRange('2026-W99') === null, 'أسبوع غلط بيترفض');

// ---- ٢) المؤشر: تجميع من price_log ----
const rep = RI.buildIndex({ week: '2026-W52' });
eq(rep.week, '2026-W52', 'التقرير للأسبوع المطلوب');
const lane = rep.lanes.find(l => l.from_place === 'القاهرة' && l.to_place === 'الإسكندرية');
eq(lane.samples, 4, 'الخط جمع ٤ أسعار (السعر اللي بره الأسبوع مااتحسبش)');
eq(lane.index.truck.avg, 11750, 'متوسط سعر الشاحنة = (١٠+١٢+١١+١٤)/٤ = ١١٫٧٥ ألف');
eq(lane.index.truck.min, 10000, 'أقل سعر للشاحنة');
eq(lane.index.truck.max, 14000, 'أعلى سعر للشاحنة');
eq(lane.index.ton.avg, 587.5, 'متوسط سعر الطن');

// ---- ٣) مفيش بيانات كافية = مفيش مؤشر ----
const thin = rep.lanes.find(l => l.from_place === 'طنطا');
ok(thin.sufficient === false, 'خط بسعرين = بيانات غير كافية');
ok(thin.index === null, 'مؤشره null — مفيش متوسط مخترع من سعرين');
eq(thin.samples, 2, 'وبيقول عدد الأسعار اللي عنده');
eq(rep.indexed_count, 1, 'خط واحد بس ليه مؤشر');
eq(rep.insufficient_count, 1, 'وخط واحد بيانات غير كافية');

// ---- ٤) أسبوع فاضي: مفيش مؤشر ومفيش صفر ----
const empty = RI.buildIndex({ week: '2026-W40' });
eq(empty.lane_count, 0, 'أسبوع مفيش فيه أسعار = صفر خطوط');
ok(/مفيش أسعار/.test(empty.note || ''), 'وبيقول صراحة إن مفيش مؤشر', empty.note);

// ---- ٥) حد العينة من الإعدادات ----
const strict = RI.buildIndex({ week: '2026-W52', minSamples: 5 });
eq(strict.indexed_count, 0, 'بحد أدنى ٥ أسعار: ولا خط وصل، فمفيش مؤشر');
const loose = RI.buildIndex({ week: '2026-W52', minSamples: 2 });
eq(loose.indexed_count, 2, 'بحد أدنى ٢: الخطين ليهم مؤشر');

// ---- ٦) الاشتراك ----
ok(RI.isSubscriber('CD-001', '2026-12-27') === false, 'قبل الاشتراك: العميل مش مشترك');
RI.subscribe({ client: 'CD-001', plan: 'شهري', from_date: '2026-12-01', to_date: '2027-01-31' }, { username: 'admin' });
ok(RI.isSubscriber('CD-001', '2026-12-27') === true, 'بعد الاشتراك: مشترك');
ok(RI.isSubscriber('CD-001', '2027-02-15') === false, 'بعد انتهاء المدة: مش مشترك');
ok(RI.isSubscriber('CD-002', '2026-12-27') === false, 'عميل تاني مالوش اشتراك');
let threw = null; try { RI.subscribe({ client: 'CD-999' }, { username: 'admin' }); } catch (e) { threw = e; }
ok(threw && /غير موجود/.test(threw.message), 'اشتراك لعميل مش موجود بيترفض');

// ---- ٧) نص الإيميل بالعربي والإنجليزي ----
const arTxt = RI.emailText(rep, 'ar'), enTxt = RI.emailText(rep, 'en');
ok(/مؤشر أسعار الخطوط/.test(arTxt) && /بيانات غير كافية/.test(arTxt), 'النص العربي فيه العنوان وحالة البيانات الناقصة');
ok(/Lane price index/.test(enTxt) && /insufficient data/.test(enTxt), 'النص الإنجليزي فيه نفس المعنى');
ok(/11,750/.test(arTxt) && /11,750/.test(enTxt), 'الرقم نفسه في النسختين');

console.log(fails ? '\nFAIL ' + fails : '\nOK — مؤشر أسعار الخطوط سليم');
process.exit(fails ? 1 : 0);
