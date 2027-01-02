'use strict';
/* بند 525 — التزام الناقل بتأمين على البضاعة ورقم الوثيقة على كل بوليصة (الشق اللي في الكود).
   node test/bol-insurance-525.test.cjs
   بيغطي:
     · insure.carrierLine — سطر تأمين الناقل: شركة · رقم وثيقة · سارية حتى، والفاضي «غير مسجّل» مش سطر مخفي
     · buildSnapshot — رقم الوثيقة وشركتها داخلين في لقطة البوليصة
     · printHtml — السطر مطبوع فعلاً على البوليصة (نص الـHTML)، ومطبوع على كل النسخ
   بيشتغل من غير better-sqlite3: بديل لـ./db في require.cache + قاعدة node:sqlite في مجلد مؤقت. */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bol525-'));
process.env.DATA_DIR = TMP;

// قاعدة مزيّفة واعية بالـSQL: إعدادات القفل + صفوف عربيات/قاطرات للتقرير
const DATA = { setting: null, trucks: [], trailers: [] };
function makeStmt(sql) {
  const s = String(sql || '');
  return {
    // ٢ يناير ٢٠٢٧: vatrate.js بيقرا النسبة من جدول الإعدادات بـSQL مباشر (مش getSettings)،
    // فالفيكستشر لازم يجاوب الاستعلام ده وإلا البوالص بترفض «نسبة الضريبة مش مسجّلة».
    get: () => (s.indexOf('insure_policy_gate') >= 0 ? (DATA.setting ? { v: DATA.setting } : undefined)
      : (s.indexOf('FROM settings') >= 0 ? { v: '0.14' } : null)),
    all: () => (s.indexOf('FROM trucks') >= 0 ? DATA.trucks : (s.indexOf('FROM trailers') >= 0 ? DATA.trailers : [])),
    run: () => ({ changes: 0 }),
    iterate: () => [],
  };
}
const fakeHandle = { prepare: (sql) => makeStmt(sql), exec: () => {}, pragma: () => [], transaction: (fn) => fn };
const fakeDb = {
  // 2026-12-22: bol.js بينادي db.isTestVal — البديل المحلي لازم يطابقه وإلا التيست بيكراش
  isTestVal: (v) => v === true || Number(v) === 1,
  db: fakeHandle, noTest: () => '', getSettings: () => ({ vat_rate: 0.14 }), audit: () => {}, now: () => '2026-12-18T00:00:00.000Z',
  bump: () => {}, tx: (fn) => fn(), setSetting: () => {}, getRow: () => null, update: () => ({}), insert: () => 0, del: () => 0,
};
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb, children: [], paths: [] };

const INS = require('../insure');
const BOL = require('../bol');

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('ok   - ' + msg); } else { fail++; console.log('FAIL - ' + msg); } }

// ===== ١) سطر تأمين الناقل =====
console.log('— سطر تأمين الناقل —');
{
  const full = INS.carrierLine({ insurance_policy_no: 'POL-2026-88121', insurance_company: 'مصر للتأمين', insurance_exp: '2027-06-30' });
  ok(full.ok === true, 'وثيقة كاملة (رقم + شركة + تاريخ) = ok');
  ok(/مصر للتأمين/.test(full.text) && /وثيقة رقم POL-2026-88121/.test(full.text) && /سارية حتى 2027-06-30/.test(full.text), 'النص فيه الشركة ورقم الوثيقة وتاريخ السريان');

  const none = INS.carrierLine({});
  ok(none.ok === false && none.text === 'غير مسجّل', 'من غير أي بيانات: «غير مسجّل» — سطر ظاهر مش مخفي');
  ok(none.missing.join(' · ') === 'رقم الوثيقة · شركة التأمين · تاريخ الانتهاء', 'الناقص بيتسمّى كله');

  const noNo = INS.carrierLine({ insurance_company: 'أليانز', insurance_exp: '2027-01-01' });
  ok(noNo.ok === false && noNo.missing.join() === 'رقم الوثيقة' && /أليانز/.test(noNo.text), 'شركة وتاريخ من غير رقم وثيقة = ناقص، والناقص «رقم الوثيقة» بس');

  const noExp = INS.carrierLine({ insurance_policy_no: 'X1', insurance_company: 'SCI' });
  ok(noExp.ok === false && noExp.missing.join() === 'تاريخ الانتهاء', 'من غير تاريخ سريان = ناقص');
}

// ===== ٢) اللقطة والطباعة =====
console.log('— اللقطة والطباعة —');
{
  const trip = { code: 'OP-900', client: 'CL-1', truck: 'TR-1', driver: 'DR-1', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 20, start_date: '2026-12-18' };
  const truck = { code: 'TR-1', type: 'تريلا', head_plate: 'أ ب ج 123', trailer_plate: 'ط ح ي 456', license_unit: 'إدارة مرور القاهرة', head_exp: '2027-03-01', insurance_policy_no: 'POL-2026-88121', insurance_company: 'مصر للتأمين', insurance_exp: '2027-06-30' };
  const driver = { code: 'DR-1', name: 'سواق تجريبي', phone: '01000000000', license_no: 'L-77' };
  const party = { code: 'CL-1', name: 'عميل تجريبي', type: 'عميل مباشر' };
  const snap = BOL.buildSnapshot(trip, { trucks: truck, drivers: driver, parties: party });

  ok(snap && snap.truck && snap.truck.ins_policy_no === 'POL-2026-88121', 'رقم وثيقة التأمين دخل في لقطة البوليصة');
  ok(snap.truck.ins_company === 'مصر للتأمين' && snap.truck.ins_exp === '2027-06-30', 'شركة التأمين وتاريخ السريان دخلوا اللقطة');

  const bol = { snapshot: JSON.stringify(snap), verify_code: 'ABCD-EFGH', bol_no: 'DZL-2026-000123', signatures: [] };
  const htmlClient = BOL.printHtml(bol, 'client', {});
  ok(/تأمين الناقل/.test(htmlClient), 'البوليصة فيها سطر «تأمين الناقل»');
  ok(/وثيقة رقم POL-2026-88121/.test(htmlClient) && /مصر للتأمين/.test(htmlClient), 'رقم الوثيقة والشركة مطبوعين على بوليصة العميل');
  const htmlCarrier = BOL.printHtml(bol, 'carrier', {});
  ok(/وثيقة رقم POL-2026-88121/.test(htmlCarrier), 'ومطبوعين كمان على نسخة الناقل');

  // عربية من غير وثيقة مسجلة: السطر يظهر «غير مسجّل» — مش يختفي
  const snap2 = BOL.buildSnapshot(trip, { trucks: Object.assign({}, truck, { insurance_policy_no: null, insurance_company: null, insurance_exp: null }), drivers: driver, parties: party });
  const bol2 = { snapshot: JSON.stringify(snap2), verify_code: 'ABCD-EFGI', bol_no: 'DZL-2026-000124', signatures: [] };
  const html2 = BOL.printHtml(bol2, 'client', {});
  ok(/تأمين الناقل/.test(html2) && /غير مسجّل/.test(html2), 'عربية من غير وثيقة: السطر ظاهر بـ«غير مسجّل» مش فاضي ولا مخفي');
}

// ===== ٣) مفتاح القفل وتقرير النواقص =====
console.log('— القفل والتقرير —');
{
  const snapNo = { truck: { ins_policy_no: null }, cargo: {}, money: {}, missing: [] };
  const snapYes = { truck: { ins_policy_no: 'POL-1' }, cargo: {}, money: {}, missing: [] };
  const opts = { lawyer_draft: true, broker_reg_ready: true, vat_base: { ok: true } };

  // 2026-12-22 (قرار محمد): الغياب بقى «منع» — البوليصة ماتطلعش من غير رقم وثيقة تأمين الناقل.
  DATA.setting = null;
  ok(INS.policyGateOn() === true, 'غياب المفتاح = البوابة شغالة (منع)');
  // قرار محمد ٢٥٨٠٩٠٢٣٢ (٢٦ ديسمبر): رقم الوثيقة اختياري — التحميل بيمشي من غيره
  ok(!BOL.gateReasons(snapNo, opts).some((x) => /وثيقة تأمين الناقل/.test(x)), 'غياب المفتاح + مفيش رقم = مفيش قفل (الرقم اختياري)');

  DATA.setting = 'off';
  ok(INS.policyGateOn() === false, 'المفتاح بيتطفي بقيمة off');
  ok(!BOL.gateReasons(snapNo, opts).some((x) => /وثيقة تأمين الناقل/.test(x)), 'مطفي: مفيش سبب قفل على رقم الوثيقة — البوليصة بتعدي');

  DATA.setting = 'on';
  ok(INS.policyGateOn() === true, 'المفتاح بيتفتح بقيمة on');
  ok(!BOL.gateReasons(snapNo, opts).some((x) => /وثيقة تأمين الناقل/.test(x)), 'مفتوح + مفيش رقم = مفيش قفل (الرقم اختياري — قرار ٢٥٨٠٩٠٢٣٢)');
  ok(!BOL.gateReasons(snapYes, opts).some((x) => /وثيقة تأمين الناقل/.test(x)), 'مفتوح + فيه رقم = مفيش قفل');
  ok(BOL.gateConditions(snapNo, opts).some((c) => c.key === 'insure_policy' && c.ok === false), 'شرط insure_policy ظاهر في قايمة الشروط لما المفتاح مفتوح');
  DATA.setting = null;

  DATA.trucks = [
    { code: 'TR-1', plate: 'أ ب ج 111', insurance_policy_no: 'P-1', insurance_company: 'مصر للتأمين', insurance_exp: '2027-01-01' },
    { code: 'TR-2', plate: 'أ ب ج 222', insurance_policy_no: null, insurance_company: 'أليانز', insurance_exp: '2027-02-01' },
    { code: 'TR-3', plate: 'أ ب ج 333', insurance_policy_no: '', insurance_company: '', insurance_exp: null },
  ];
  DATA.trailers = [
    { code: 'TL-1', plate: 'ط ح ي 999', insurance_policy_no: 'P-9', insurance_company: null, insurance_exp: '2027-03-01' },
    { code: 'TL-2', plate: 'ط ح ي 888', insurance_policy_no: 'P-8', insurance_company: 'SCI', insurance_exp: '2027-04-01' },
  ];
  const rep = INS.policyReport();
  ok(rep.trucks.total === 3 && rep.trailers.total === 2, 'التقرير بيقرا ٣ عربيات و٢ قاطرة');
  ok(rep.trucks.missing_policy.join() === 'TR-2,TR-3', 'ناقصهم رقم وثيقة: TR-2 و TR-3');
  ok(rep.trailers.missing_company.join() === 'TL-1', 'ناقصها شركة تأمين: TL-1');
  ok(rep.totals.units === 5 && rep.totals.complete === 2 && rep.totals.missing_policy === 2, 'الإجمالي: ٥ وحدات · ٢ مكتملة · ٢ ناقصهم رقم');
  ok(rep.gate === true, 'التقرير بيوري حالة المفتاح (شغال — الغياب بقى منع من ٢٢ ديسمبر)');
  DATA.setting = 'off';
  ok(INS.policyReport().gate === false, 'ولما المفتاح يتطفي التقرير بيقول مقفول');
}

try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
console.log('');
console.log((fail ? 'FAILED' : 'PASSED') + ' — ' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
