'use strict';
/* بند 566 + 411 — قرار محمد ٢١ ديسمبر ٢٠٢٦ · PENDING-MSG-ID (رقم الرسالة لسه ما وصلش)
   المراجع: test/terms-filter-566.test.js:42 (صندوق class="cap" لازم يطبع وفيه «عمولة الوساطة»).
   ملاحظة: الفحص القديم هنا والمرجع ده كانوا متناقضين — الصندوق المعتمد v3.1 بيقول «عمولة الوساطة»، والفحص كان بيمنعها من الورقة كلها. الفحص بقى على الشروط، والصندوق محمي بفحص.
   ١) إعداد waybill_terms بقى إضافة على كتالوج الشروط، مش بديلًا عنه.
   ٢) نص العطلة المطبوع على البوليصة بقى فيه «مين يتحملها» و«احتساب كسر المدة».
   node test/bol-terms-additive-566.test.cjs */

const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bol566-'));
process.env.DATA_DIR = TMP;

const SETTINGS = { vat_rate: 0.14 };
function makeStmt(sql) {
  const s = String(sql || '');
  return {
    get: (...a) => (s.indexOf('FROM settings') >= 0 ? (String(a[0]) in SETTINGS ? { v: SETTINGS[String(a[0])] } : undefined) : null),
    all: () => [], run: () => ({ changes: 0 }), iterate: () => [],
  };
}
const fakeHandle = { prepare: (sql) => makeStmt(sql), exec: () => {}, pragma: () => [], transaction: (fn) => fn };
const fakeDb = {
  // 2026-12-22: bol.js بينادي db.isTestVal — البديل المحلي لازم يطابقه
  isTestVal: (v) => v === true || Number(v) === 1, db: fakeHandle, noTest: () => '', getSettings: () => SETTINGS, audit: () => {}, now: () => '2026-12-21T00:00:00.000Z', bump: () => {}, tx: (f) => f() };
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb, children: [], paths: [] };

const BOL = require('../bol');
const PRICING = require('../pricing');
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('ok   - ' + m); } else { fail++; console.log('FAIL - ' + m); } }

const trip = { code: 'OP-91', client: 'CL-1', truck: 'TR-1', driver: 'DR-1', cargo: 'سيراميك', tons: 25, start_date: '2026-12-21' };
const extra = { trucks: { code: 'TR-1', type: 'تريلا', head_plate: 'س ن ص 555', head_exp: '2027-06-01' }, drivers: { code: 'DR-1', name: 'سواق تجريبي' }, parties: { code: 'CL-1', name: 'عميل تجريبي' } };
const snap = BOL.buildSnapshot(trip, extra);
let n = 0;
const render = () => BOL.printHtml({ snapshot: JSON.stringify(snap), verify_code: 'CCCC-' + (++n), bol_no: 'DZL-2026-0091', signatures: [] }, 'client', {});

// ١) من غير إعداد: الكتالوج بيطبع كامل
const h1 = render();
ok(/وسيط شحن بين العميل والجهة المشغّلة/.test(h1), 'من غير إعداد: مادة الأدوار من الكتالوج مطبوعة');
ok(/التحصيل باسم شركة الشبكة العنكبوتية للنقل البري/.test(h1), 'من غير إعداد: مادة السداد مطبوعة');
ok(/امسح الـ QR أو افتح diziel\.app\/verify/.test(h1), 'من غير إعداد: مادة التعديل والتحقق مطبوعة');
ok(!/ممنوع التفريغ ليلًا/.test(h1), 'من غير إعداد: مفيش نص مخصص مطبوع');

// ٢) بإعداد مخصص: الكتالوج بيفضل + النص المخصص بيتضاف
SETTINGS.waybill_terms = 'ممنوع التفريغ ليلًا بعد الساعة ١٠ مساءً.';
const h2 = render();
ok(/وسيط شحن بين العميل والجهة المشغّلة/.test(h2), 'مع إعداد مخصص: مادة الأدوار من الكتالوج لسه مطبوعة');
ok(/امسح الـ QR أو افتح diziel\.app\/verify/.test(h2), 'مع إعداد مخصص: مادة التحقق لسه مطبوعة (مش بديل)');
ok(/ممنوع التفريغ ليلًا/.test(h2), 'مع إعداد مخصص: النص المخصص مطبوع');

// ٣) إعداد مطابق لنص مادة في الكتالوج: مفيش تكرار
SETTINGS.waybill_terms = 'الجهة المشغّلة مسؤولة عن البضاعة من الاستلام للتسليم حسب الاتفاق، وبحد أقصى القيمة المعلنة في البوليصة. ديزل بتفرض على الناقل تأمين البضاعة على كل نقلة، ولو رفض بيوقّع إقرار بتحمّله المسؤولية قبل الإسناد.';
const h3 = render();
ok((h3.match(/ديزل بتفرض على الناقل تأمين البضاعة على كل نقلة/g) || []).length <= 3, 'إعداد مطابق لمادة في الكتالوج: مفيش تكرار غير متوقع');

// ٤) نص العطلة: مين يتحملها + كسر المدة
SETTINGS.lists = { truck_types: ['تريلا', 'نقل ثقيل'] };
const cfg = PRICING.get();
const t1 = PRICING.demurrageDefaultsText(cfg, { bearer: 'العميل', blockHours: 6 });
ok(/مين يتحملها: العميل/.test(t1), 'نص العطلة فيه «مين يتحملها: العميل»');
ok(/كل 6 ساعات أو جزء منها يحسب كتلة كاملة/.test(t1), 'نص العطلة فيه احتساب كسر المدة بالكتلة');
const t2 = PRICING.demurrageDefaultsText(cfg);
ok(/مين يتحملها: حسب الاتفاق/.test(t2), 'من غير إعداد: «مين يتحملها: حسب الاتفاق» — ظاهر مش مخفي');
ok(/كل 6 ساعات أو جزء منها/.test(t2), 'من غير إعداد: الكتلة الافتراضية ٦ ساعات');
const t3 = PRICING.demurrageDefaultsText(cfg, { bearer: 'الشركة', blockHours: 3 });
ok(/مين يتحملها: الشركة/.test(t3) && /كل 3 ساعات أو جزء منها/.test(t3), 'بيتبع الإعداد: «الشركة» و٣ ساعات');

// ٥) السطر بيوصل للبوليصة فعلًا
SETTINGS.det_rate_bearer = 'العميل';
SETTINGS.det_block_hours = 6;
const h4 = render();
ok(/مين يتحملها: العميل/.test(h4), 'البوليصة نفسها فيها «مين يتحملها»');
ok(/احتساب كسر المدة/.test(h4), 'البوليصة نفسها فيها «احتساب كسر المدة»');

// ٦) قرار محمد ٢١ ديسمبر (الثاني): السقف القانوني م.٢٨٠ مش بيتطبع على الورقة
ok(!/سقف مسؤولية ديزل عن البضاعة محل هذه البوليصة/.test(h4), 'مفيش سطر سقف مسؤولية مطبوع على البوليصة');
ok(!/ثلث قيمتها المعلنة/.test(h4), 'مفيش ذكر لسقف الثلث على الورقة');
const tripV = Object.assign({}, trip, { declared_value: 900000 });
const snapV = BOL.buildSnapshot(tripV, extra);
const h5 = BOL.printHtml({ snapshot: JSON.stringify(snapV), verify_code: 'DDDD-1111', bol_no: 'DZL-2026-0092', signatures: [] }, 'client', {});
ok(!/سقف مسؤولية ديزل/.test(h5), 'بقيمة معلنة كمان: مفيش سطر سقف');
ok(/900,000/.test(h5), 'القيمة المعلنة نفسها لسه مطبوعة في جدول الشحنة');

// ٧) أمر-٢٧٢ (٢٥ ديسمبر ٢٠٢٦): النص المخزَّن بقى ٦ نقاط بلا أي سقف، والفلتر اتشال من مسار الطباعة
const metaSrc = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
const wtLine = (metaSrc.match(/^\s*waybill_terms: '.*',$/m) || [''])[0];
ok(!!wtLine, 'لقيت سطر waybill_terms في meta.js');
ok(!/عمولة الوساطة/.test(wtLine), 'waybill_terms مفيهاش «عمولة الوساطة» (أمر-٢٧٢)');
ok(!/القيمة المعلنة في البوليصة/.test(wtLine), 'waybill_terms مفيهاش سقف «القيمة المعلنة في البوليصة» (أمر-٢٧٢)');
ok(!/لا تتجاوز مسؤولية|سقف المسؤولية|ثلث/.test(wtLine), 'waybill_terms مفيهاش أي صيغة سقف');
ok((wtLine.match(/[٠-٩]+\./g) || []).length === 6, 'waybill_terms ٦ نقاط مرقّمة');
ok(/وتتحدد مسؤوليتها وفقًا للقانون/.test(wtLine), 'النقطة ٣ بترجع للقانون بدل السقف');
SETTINGS.waybill_terms = wtLine.replace(/^\s*waybill_terms: '/, '').replace(/',$/, '').replace(/\\n/g, '\n');
const hT = render();
ok(/ديزل وسيط شحن بين الشاحن/.test(hT), 'الورقة فيها النقطة ١ من الإعداد');
ok(/لا شيء في هذه البوليصة يعفي/.test(hT), 'الورقة فيها النقطة ٦ من الإعداد');
ok(!/عمولة الوساطة/.test(hT), 'الورقة مفيهاش «عمولة الوساطة»');
// 2026-12-25: «القيمة المعلنة في البوليصة» لسه بتظهر على الورقة في بند «المسؤولية والتأمين» عن الجهة المشغّلة (bol.js:571)
// وده سقف مسؤولية الناقل مش ديزل — سقف ديزل بيتفحص في test/contract-no-cap-word-272.test.js على نص البوليصة نفسه
ok(!/عمولة الوساطة|لا تتجاوز مسؤولية/.test(hT), 'الورقة مفيهاش سقف مسؤولية ديزل');
ok(/class="cap"/.test(hT), 'صندوق حدود المسؤولية لسه مطبوع');
ok(/الجهة المشغّلة مسؤولة عن البضاعة/.test(metaSrc), 'النص الافتراضي لسه بيقول إن الجهة المشغّلة مسؤولة عن البضاعة');

// ٨) قرار محمد ٢١ ديسمبر (الثالث): صندوق حدود المسؤولية بيتشال كله — أرضية وسقف، عربي وإنجليزي
// 2026-12-22 — قرار محمد 222136154 (تعليمات المحامي عبر main): «قبل التوقيع — حدود مسؤولية ديزل» + «صندوق حدود المسؤولية» في الإقرار — إحالة م.٢٨٠/٢.
// الحارس على الصندوق القديم نفسه (class="liab" وأرضيته)، مش على الكلمتين.
ok(!/class="liab"/.test(h4) && !/لا يقل عن ثلث/.test(h4), 'صندوق الحدود القديم (class=liab + أرضية الثلث) لسه مش موجود');
ok(!/لا يقل عن ثلث/.test(h4), 'مفيش أرضية الثلث مطبوعة');
ok(!/ولا يزيد على القيمة المعلنة/.test(h4), 'مفيش سقف «القيمة المعلنة» مطبوع');
ok(!/Limitation of liability/.test(h4), 'مفيش نسخة إنجليزية من نص الحدود');
const hCarrier = BOL.printHtml({ snapshot: JSON.stringify(snap), verify_code: 'EEEE-2222', bol_no: 'DZL-2026-0093', signatures: [] }, 'carrier', {});
ok(!/class="liab"/.test(hCarrier) && !/لا يقل عن ثلث/.test(hCarrier) && !/Limitation of liability/.test(hCarrier), 'نسخة الناقل كمان مفيهاش صندوق الحدود القديم');
ok(/بيانات الوسيط/.test(h4), 'الصفحة لسه مترابطة — قسم «بيانات الوسيط» موجود بعد الشروط');

try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
console.log('');
console.log((fail ? 'FAILED' : 'PASSED') + ' — ' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
