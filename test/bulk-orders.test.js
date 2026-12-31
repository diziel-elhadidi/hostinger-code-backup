'use strict';
// ============================================================================
// بند: رفع طلبات بالجملة (Excel/CSV) — bulkorders.js
//   node test/bulk-orders.test.js
//   التيست ده بيثبت: القالب، قراءة الشيت، التحقق صف صف، إن المعاينة مش بتكتب،
//   والصف الغلط مايمنعش الصح (commit جزئي حقيقي بـSAVEPOINT).
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bulkorders-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT)`);
db.prepare('INSERT INTO parties(code,name) VALUES(?,?)').run('CD-001', 'شركة الدلتا للنقل');
db.prepare('INSERT INTO parties(code,name) VALUES(?,?)').run('CD-002', 'مصنع النيل');

const written = [];
const BO = require('../bulkorders').setDb({
  db,
  insert: (e, obj, user) => {
    if (obj.from_place === 'BOOM') { const err = new Error('رفض متعمد من التيست'); throw err; }
    written.push(Object.assign({ _e: e, _by: user }, obj));
    return 'ORD-2026-' + String(written.length).padStart(3, '0');
  },
  tx: (fn) => fn(),
  noTest: () => '',   // 2026-12-21: ctxOf بينادي noTest — الستب كان ناقصها فكانت بترجع صفر عملاء
  now: () => '2026-12-21T00:00:00Z',
  audit: () => {},
  getSettings: () => ({})
});

// ---- ١) القالب: عربي وإنجليزي ----
const tpl = BO.templateCsv();
ok(tpl.startsWith('\ufeff'), 'القالب بيبدأ بعلامة UTF-8 عشان Excel يقرأ العربي');
ok(tpl.includes('تاريخ الطلب') && tpl.includes('مكان التحميل'), 'القالب فيه العناوين العربية');
ok(BO.COLS.every(c => c.ar && c.en && c.k), 'كل عمود في القالب ليه اسم عربي واسم إنجليزي ومفتاح');
ok(tpl.split('\r\n')[1].split(',').length === BO.COLS.length, 'صف المثال فيه نفس عدد الأعمدة');

// ---- ٢) قراءة CSV بعناوين عربية ----
const csv = 'تاريخ الطلب,كود العميل أو اسمه,مكان التحميل,مكان التفريغ,الحمولة المطلوبة (طن),عدد الشاحنات\n'
  + '2026-12-22,CD-001,العاشر من رمضان,الإسكندرية,20,2\n'
  + '22/12/2026,شركة الدلتا للنقل,القاهرة,بورسعيد,18,\n';
const parsed = BO.rowsFromInput({ text: csv });
ok(!parsed.error, 'CSV بعناوين عربية اتقرأ', parsed.error);
eq(parsed.rows.length, 2, 'صفين بيانات');
eq(parsed.rows[0].client, 'CD-001', 'العميل اتقرأ من عموده');

// ---- ٣) معاينة: صفوف سليمة وصفوف غلط، بأسباب، ومفيش كتابة ----
const rows = [
  { date: '2026-12-22', client: 'CD-001', from_place: 'العاشر من رمضان', to_place: 'الإسكندرية', tons: 20, trucks_needed: 2, trip_type: 'نقل محلي' },
  { date: '2026-12-22', client: 'CD-999', from_place: 'القاهرة', to_place: 'أسيوط', tons: 10 },
  { date: '2026-12-22', client: 'CD-002', from_place: 'طنطا', to_place: 'طنطا', tons: 10 },
  { date: '32/13/2026', client: 'CD-002', from_place: 'طنطا', to_place: 'المنصورة', tons: 10 },
  { date: '2026-12-22', client: 'CD-002', from_place: 'القاهرة', to_place: 'الإسكندرية', tons: -5 },
  { date: '2026-12-22', client: 'CD-002', from_place: 'القاهرة', to_place: 'الإسكندرية', trip_type: 'نقل فضائي' },
  { date: '2026-12-22', client: 'CD-001', from_place: 'العاشر من رمضان', to_place: 'الإسكندرية', tons: 20, trucks_needed: 2, trip_type: 'نقل محلي' }
];
const pv = BO.preview({ rows });
eq(pv.total, 7, 'المعاينة شافت ٧ صفوف');
eq(pv.ok_count, 1, 'صف واحد سليم بس');
eq(pv.bad_count, 6, 'ست صفوف بأخطاء');
const errOf = (r) => (pv.rows.find(x => x.row === r) || { errors: [] }).errors.map(e => e.ar).join(' | ');
ok(errOf(3).includes('العميل غير موجود'), 'صف ٣: العميل غير الموجود اتقال باسمه', errOf(3));
ok(errOf(4).includes('نفس المكان'), 'صف ٤: نفس مكان التحميل والتفريغ', errOf(4));
ok(errOf(5).includes('التاريخ'), 'صف ٥: تاريخ غلط', errOf(5));
ok(errOf(6).includes('أكبر من صفر'), 'صف ٦: حمولة سالبة', errOf(6));
ok(errOf(7).includes('نوع النقلة'), 'صف ٧: نوع النقلة مش من القائمة', errOf(7));
ok(errOf(8).includes('مكرر'), 'صف ٨: مكرر في نفس الملف وبيقول رقم الصف الأصلي', errOf(8));
ok(pv.rows.every(x => x.errors.every(e => e.ar && e.en)), 'كل سبب مكتوب عربي وإنجليزي');
eq(written.length, 0, 'المعاينة ما كتبتش أي صف على القاعدة');

// ---- ٤) الحفظ: السليم يتحفظ والغلط يرجع، والسيرفر يرفض صف = الصفوف التانية بتكمل ----
const commitRows = [
  { date: '2026-12-23', client: 'CD-001', from_place: 'العاشر من رمضان', to_place: 'الإسكندرية', tons: 20 },
  { date: '2026-12-23', client: 'CD-777', from_place: 'القاهرة', to_place: 'أسيوط' },
  { date: '2026-12-23', client: 'CD-002', from_place: 'BOOM', to_place: 'المنصورة', tons: 12 },
  { date: '2026-12-23', client: 'مصنع النيل', from_place: 'طنطا', to_place: 'بورسعيد', tons: 15, trucks_needed: 3 }
];
const r1 = BO.commit({ rows: commitRows }, { username: 'sales1' });
eq(r1.created_count, 2, 'اتحفظ صفين سليمين');
eq(r1.failed_count, 2, 'اترفض صفين');
eq(written.length, 2, 'الكتابة حصلت للصفين السليمين بس');
eq(written[0].status, 'جديد', 'حالة الطلب الافتراضية «جديد»');
eq(written[1].client, 'CD-002', 'اسم العميل اتطابق بالاسم ورجع لكوده');
eq(written[1].trucks_needed, 3, 'عدد الشاحنات زي ما هو في الشيت');
ok(r1.failed.some(f => f.row === 3 && f.errors[0].ar.includes('غير موجود')), 'الصف الغلط رجع برقمه وسببه');
ok(r1.failed.some(f => f.row === 4 && f.errors[0].ar.includes('السيرفر رفض')), 'رفض السيرفر لصف واحد اتسجل كفشل للصف ده بس');
ok(r1.created.every(c => /^ORD-/.test(c.code)), 'كل صف اتحفظ رجع كود الطلب');

// ---- ٥) ملف كله غلط = رفض صريح، مفيش كتابة نص شغلة ----
const before = written.length;
let threw = null;
try { BO.commit({ rows: [{ client: '', from_place: '', to_place: '' }] }, { username: 'sales1' }); } catch (e) { threw = e; }
ok(threw && /مفيش صف سليم/.test(threw.message), 'ملف كله غلط بيرجع خطأ واضح مش حفظ فاضي');
eq(written.length, before, 'ومفيش أي كتابة');

// ---- ٦) القيم المنسدلة من meta.js مش قايمة مكتوبة في الموديول ----
const M = require('../meta');
const tripOpts = M.DEFAULT_LISTS.trip_types;
ok(Array.isArray(tripOpts) && tripOpts.length === 2 && tripOpts[0] === 'نقل محلي' && tripOpts[1] === 'نقل دولي', 'أنواع النقلة = النطاق بس: نقل محلي · نقل دولي (قرار محمد ٢٤ ديسمبر) — من المصدر الواحد meta.DEFAULT_LISTS', JSON.stringify(tripOpts));

console.log(fails ? '\nFAIL ' + fails : '\nOK — رفع الطلبات بالجملة سليم');
process.exit(fails ? 1 : 0);
