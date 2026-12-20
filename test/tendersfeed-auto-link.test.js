'use strict';
// ============================================================================
// البند: «ربط مناقصات حكومية تلقائي» (Automatic government-tender linking)
//
// فحص الاسم قبل البناء: شاشة/كيان المناقصات موجود (tenders.js + tenders في meta.js) وكامل
// (تسعير، تقديم، نتيجة، تحويل لعقد). اللي مش موجود: أي **مدخل** غير التسجيل اليدوي — مفيش مصدر،
// مفيش مطابقة مسارات، مفيش منع تكرار، مفيش تنبيه. (بحث «مناقصة/مناقصات» طلع meta.js وtenders.js
// وi18nlists.js وserver.js — كلهم عن الشاشة نفسها، مفيش أي استقبال.)
//
// اللي بيثبته الاختبار:
//   ١) مطابقة المسارات بتشتغل على النص العربي متعدد الكتابة (الإسكندرية = الاسكندريه).
//   ٢) الإعلان المطابق بيفتح مناقصة حقيقية في الكيان الموجود بحالة «جديدة».
//   ٣) التكرار مستحيل: نفس الإعلان مرتين، أو رقم مناقصة مسجل بالفعل → مفيش سجل تاني.
//   ٤) الناقص (من غير آخر ميعاد) مايتسجلش آليًا — بيروح للمراجعة.
//   ٥) غير المطابق مايتسجلش آليًا، والتسجيل اليدوي من الطابور شغال.
//
//   node test/tendersfeed-auto-link.test.js
// ============================================================================
const H = require('./_stubdb');
const env = H.install();
const D = env.D;
const { ok, done } = H.runner();

D.db.exec('CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, from_place TEXT, to_place TEXT)');
D.db.prepare('INSERT INTO offers(from_place,to_place) VALUES(?,?)').run('الإسكندرية', 'القاهرة');
D.db.prepare('INSERT INTO offers(from_place,to_place) VALUES(?,?)').run('بورسعيد', 'أسوان');
// مناقصة مسجلة بالفعل بإيد حد
D.db.exec('CREATE TABLE tenders (code TEXT PRIMARY KEY, ref_no TEXT, title TEXT, issuer TEXT, deadline TEXT, status TEXT, channel TEXT)');
D.db.prepare('INSERT INTO tenders(code,ref_no,title,issuer,deadline,status) VALUES(?,?,?,?,?,?)').run('TN-0001', 'GOV-2026-77', 'مناقصة مسجلة', 'وزارة', '2027-01-10', 'قيد التسعير');

const TF = require('../tendersfeed');
const U = { username: 'sales1', role: 'sales' };

// ---------- ١: المطابقة ----------
const lane = TF.matchScope('توريد ونقل حديد من الإسكندرية إلى القاهرة على مدار العام', TF.lanes());
ok(lane.score === 10 && lane.hits.length === 1, 'خط الإسكندرية → القاهرة بيتطابق', lane);
const variant = TF.matchScope('نقل من الاسكندريه الي القاهره', TF.lanes());
ok(variant.score === 10, 'نفس الخط بكتابة مختلفة (ة/ه · أ/ا) بيتطابق', variant);
const none = TF.matchScope('توريد أجهزة حاسب بالمنصورة', TF.lanes());
ok(none.score === 0, 'إعلان مالوش خط عندنا = صفر', none);

// ---------- ٢+٣+٤+٥: الاستقبال ----------
const items = [
  { ref_no: 'GOV-2026-101', title: 'نقل حديد', issuer: 'محافظة الإسكندرية', deadline: '2027-02-01', scope: 'نقل من الإسكندرية إلى القاهرة', url: 'https://example.gov.eg/t/101' },
  { ref_no: 'GOV-2026-101', title: 'نقل حديد (مكرر)', issuer: 'محافظة الإسكندرية', deadline: '2027-02-01', scope: 'نقل من الإسكندرية إلى القاهرة' },
  { ref_no: 'GOV-2026-77', title: 'مناقصة مسجلة', issuer: 'وزارة', deadline: '2027-01-10', scope: 'الإسكندرية إلى القاهرة' },
  { ref_no: 'GOV-2026-102', title: 'توريد أجهزة', issuer: 'جهة تانية', deadline: '', scope: 'المنصورة' },
  { ref_no: 'GOV-2026-103', title: 'توريد أجهزة حاسب', issuer: 'جهة تالتة', deadline: '2027-03-01', scope: 'المنصورة فقط' },
];
const out = TF.ingest({ source: 'بوابة حكومية', items }, U);
ok(out.received === 5, 'الدفعة اتقرأت كلها', out.received);
ok(out.matched.length === 1, 'إعلان واحد مطابق بس اتسجل', out.matched);
ok(out.duplicate === 1, 'نفس الإعلان مرتين = مكرر واحد مرفوض', out.duplicate);
ok(out.existing === 1, 'رقم مناقصة مسجل بالفعل مايتكررش', out.existing);
ok(out.incomplete === 1, 'الناقص (من غير آخر ميعاد) مايتسجلش', out.incomplete);
ok(out.unmatched === 1, 'غير المطابق بيروح للمراجعة', out.unmatched);

const created = env.inserts.filter((x) => x.entity === 'tenders');
ok(created.length === 1 && created[0].row.status === 'جديدة', 'المناقصة الجديدة اتفتحت بحالة «جديدة»', created.map((x) => x.row.status));
ok(created[0].row.channel === 'إعلان حكومي', 'قناة الوصول اتسجلت «إعلان حكومي»', created[0].row.channel);
ok(created[0].row.ref_no === 'GOV-2026-101' && created[0].row.deadline === '2027-02-01', 'رقم الإعلان وآخر ميعاد محفوظين', [created[0].row.ref_no, created[0].row.deadline]);

const rows = TF.rows({});
const byRef = {}; for (const r of rows) byRef[r.ref_no] = r;
ok(byRef['GOV-2026-101'].status === 'مطابق' && byRef['GOV-2026-101'].tender === created[0].code, 'الإعلان مربوط بكود المناقصة', byRef['GOV-2026-101']);
ok(byRef['GOV-2026-77'].status === 'مسجل' && byRef['GOV-2026-77'].tender === 'TN-0001', 'المسجل بيرجّع للمناقصة الموجودة مش نسخة', byRef['GOV-2026-77']);
ok(byRef['GOV-2026-102'].status === 'ناقص', 'الناقص في الطابور بحالة «ناقص»', byRef['GOV-2026-102'].status);
ok(byRef['GOV-2026-103'].status === 'غير مطابق', 'غير المطابق في الطابور بحالة «غير مطابق»', byRef['GOV-2026-103'].status);

const sum = TF.summary();
ok(sum.total === 4 && sum.by_status['مطابق'] === 1 && sum.by_status['مسجل'] === 1, 'ملخص الطابور بيعدّ كل حالة (المكرر مش متخزن)', sum.by_status);

// التسجيل اليدوي من الطابور
const incompleteId = byRef['GOV-2026-102'].id;
let noDate = null;
try { TF.register(incompleteId, { title: 'توريد أجهزة' }, U); } catch (e) { noDate = e; }
ok(!!noDate && noDate.status === 400, 'تسجيل يدوي من غير آخر ميعاد بيترفض', noDate && noDate.message);
const reg = TF.register(incompleteId, { deadline: '2027-04-01' }, U);
ok(!!reg.tender && env.inserts.filter((x) => x.entity === 'tenders').length === 2, 'التسجيل اليدوي بيفتح مناقصة حقيقية', reg.tender);

// الرفض محتاج سبب + صلاحية
let noReason = null;
try { TF.reject(byRef['GOV-2026-103'].id, {}, U); } catch (e) { noReason = e; }
ok(!!noReason && noReason.status === 400, 'الرفض من غير سبب بيترفض', noReason && noReason.message);
let wrongRole = null;
try { TF.ingest({ source: 'x', items: [{ ref_no: 'Z1', title: 't', issuer: 'i', deadline: '2027-05-01' }] }, { username: 'acc', role: 'accountant' }); } catch (e) { wrongRole = e; }
ok(!!wrongRole && wrongRole.status === 403, 'المحاسب مايستقبلش مناقصات (403)', wrongRole && wrongRole.message);

// مفيش مصدر مضبوط = مفيش سحب خارجي
(async () => {
  let noSource = null;
  try { await TF.pull({}, U); } catch (e) { noSource = e; }
  ok(!!noSource && noSource.status === 400, 'السحب مقفول طالما مفيش مصدر مضبوط في الإعدادات', noSource && noSource.message);
  done('tendersfeed-auto-link');
})();
