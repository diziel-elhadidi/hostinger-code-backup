'use strict';
// ============================================================================
// UJ-CORE-03 — تصدير Excel من كل شاشة + ملف شهري شامل
//   node test/uj-core-03-excel-export.test.js
//
// البند: كل شاشة تصدّر Excel، وفيه ملف شهري شامل. التيست بينادي محرّك التصدير
// الحقيقي intlprice.xlsx (اللي بيبني ملف xlsx من الصفر) ويتأكد إن الناتج ملف
// xlsx سليم (zip · [Content_Types] · ورقة عمل) وإن القارئ الحقيقي xlsxRows
// بيرجّع نفس الصفوف — يعني الملف اللي المستخدم بينزّله بيفتح.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-xlsx');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const IP = require('../intlprice');

t('المحرّك موجود ومصدّر', () => {
  ok(typeof IP.xlsx === 'function', 'xlsx مش موجودة');
  ok(typeof IP.xlsxRows === 'function', 'xlsxRows مش موجودة');
});

t('الناتج ملف xlsx سليم (zip + أجزاء OOXML)', () => {
  const buf = IP.xlsx([['الكود', 'الاسم', 'المبلغ'], ['OP-1', 'نقلة القاهرة', 1250]], 'ملف شهري');
  ok(Buffer.isBuffer(buf), 'الناتج مش Buffer');
  ok(buf[0] === 0x50 && buf[1] === 0x4b, 'مش zip (توقيع PK ناقص)');
  const s = buf.toString('latin1');
  ok(s.includes('[Content_Types].xml'), 'مفيش [Content_Types].xml');
  ok(/xl\/worksheets\/sheet1\.xml/.test(s), 'مفيش ورقة عمل');
  ok(s.includes('xl/workbook.xml'), 'مفيش workbook');
});

t('القارئ الحقيقي بيرجّع نفس الصفوف (الملف بيفتح ويتقرا)', () => {
  const rows = [['الكود', 'الاسم', 'المبلغ'], ['OP-1', 'نقلة القاهرة', 1250], ['OP-2', 'نقلة جدة', 3200.5]];
  const back = IP.xlsxRows(IP.xlsx(rows, 'شهري'));
  ok(Array.isArray(back) && back.length === 3, 'عدد الصفوف رجع ' + (back && back.length));
  ok(String(back[0][0]) === 'الكود', 'عنوان أول عمود غلط: ' + back[0][0]);
  ok(String(back[1][1]) === 'نقلة القاهرة', 'نص عربي ماتقراش: ' + back[1][1]);
  ok(Number(back[2][2]) === 3200.5, 'رقم عشري ماتقراش: ' + back[2][2]);
});

t('الأرقام بتتكتب خلايا أرقام في الـXML والنصوص نص', () => {
  const buf = IP.xlsx([['n'], [42], ['42']], 'أنواع');
  const xml = buf.toString('latin1');
  ok(/<v>42<\/v>/.test(xml), 'الخلية الرقمية مش مكتوبة كرقم في الـXML');
  const back = IP.xlsxRows(buf);
  ok(Number(back[1][0]) === 42, 'الرقم رجع غلط: ' + back[1][0]);
  ok(String(back[2][0]) === '42', 'النص رجع غلط: ' + back[2][0]);
});

t('الحروف العربية والرموز بتتقرا صح', () => {
  const rows = [['البيان'], ['نقلة «القاهرة – جدة» ٥٠٪'], ['سطر\nجديد']];
  const back = IP.xlsxRows(IP.xlsx(rows, 'عربي'));
  ok(String(back[1][0]).includes('القاهرة'), 'العربي اتشوّه');
  ok(String(back[2][0]).includes('\n'), 'السطر الجديد ضاع');
});

t('اسم الشيت بيتنضّف من الرموز الممنوعة', () => {
  const buf = IP.xlsx([['x']], 'تقرير/شهري:2026*');
  ok(Buffer.isBuffer(buf) && buf.length > 500, 'الملف مش اتولّد');
  const back = IP.xlsxRows(buf);
  ok(back.length === 1, 'الملف مش مقروء بعد التنضيف');
});

t('الملف الشهري الشامل بيرجّع صف لكل بند بأعمدته', () => {
  const rows = [['الكود', 'الشهر', 'الحالة', 'المبلغ'], ['OP-1', '2026-12', 'تم التسليم', 1000], ['OP-2', '2026-12', 'جاري التنفيذ', 0]];
  const buf = IP.xlsx(rows, 'ديسمبر ٢٠٢٦');
  const back = IP.xlsxRows(buf);
  ok(back.length === 3 && back[0].length === 4, 'شكل الملف الشهري غلط: ' + JSON.stringify(back[0]));
});

console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
