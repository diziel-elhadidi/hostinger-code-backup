#!/usr/bin/env node
// fix-test-trucks.js — يكمل بيانات العرض على التيست: لوحة مختلفة لكل عربية في TEST-MAP-RQ-1.
//
// التشغيل من مجلد السيرفر اللي فيه db.js:
//   node fix-test-trucks.js --dry
//   DIZIEL_TEST=1 node fix-test-trucks.js
//
// مابيزرعش نقاط موقع تاني (النقاط اتزرعت خلاص). بيعمل حاجتين بس:
//   ١. ينسخ شاحنة موجودة ٣ مرات بلوحات مختلفة (TEST-TRK-1/2/3).
//   ٢. يربط كل عملية TEST-MAP-OP-1/2/3 بشاحنة لوحدها — عشان اللافتة على الخريطة متبقى نفس الاسم.
// أعمدة operations المستخدمة: truck (وبس). مفيش plate ولا driver_name — الاتنين بيتحسبوا من الشاحنة.
'use strict';
const D = require('./db');
const os = require('node:os');
const dry = process.argv.includes('--dry');

// ---- نفس حرس التيست ----
const asStr = (v, self) => {
  try { if (typeof v === 'function') v = v.call(self); } catch (e) { return ''; }
  return typeof v === 'string' ? v.trim() : '';
};
let dbPath = '', dbFrom = '';
for (const k of ['location', 'name', 'filename', 'file', 'dbPath']) {
  dbPath = asStr((D.db || {})[k], D.db); if (dbPath) { dbFrom = 'D.db.' + k + (typeof (D.db || {})[k] === 'function' ? '()' : ''); break; }
}
if (!dbPath) for (const k of ['path', 'DB_PATH', 'dbPath']) {
  dbPath = asStr(D[k], D); if (dbPath) { dbFrom = 'D.' + k + (typeof D[k] === 'function' ? '()' : ''); break; }
}
const dataDir = String(process.env.DATA_DIR || '').trim();
if (!dbPath) { dbPath = dataDir; dbFrom = dataDir ? 'DATA_DIR (لا مسار من db.js)' : '(لا يوجد)'; }
const envOk = process.env.DIZIEL_TEST === '1';
const hay = [dbPath, process.cwd(), dataDir].filter(Boolean).join(' | ');
const isTest = /test/i.test(hay);
console.log('فحص الحرس:');
console.log('  DIZIEL_TEST   = ' + (envOk ? '1 (مظبوط)' : '(غير مهيأ)'));
console.log('  مسار القاعدة  = ' + (dbPath || '(لا يوجد)') + (dbFrom ? '   [من ' + dbFrom + ']' : ''));
console.log('  DATA_DIR      = ' + (dataDir || '(غير مهيأ)'));
console.log('  مجلد التشغيل  = ' + process.cwd());
console.log('  السيرفر       = ' + os.hostname());
console.log('  فحص التيست    = ' + (isTest ? 'المسار فيه test' : 'لا يوجد test في أي مسار'));
if (!envOk) { console.error('وقفت: لازم DIZIEL_TEST=1. ممنوع تعديل بيانات اللايف.'); process.exit(1); }
if (!isTest) { console.error('وقفت: المسار المحسوب (' + (dbPath || '(لا يوجد)') + ') ومجلد التشغيل وDATA_DIR مفيهمش test.'); process.exit(1); }
console.log('  النتيجة       = مسموح (تيست)');
console.log('');

const OPS = ['TEST-MAP-OP-1', 'TEST-MAP-OP-2', 'TEST-MAP-OP-3'];
const PLATES = ['س ط ع ٤٥٢١', 'ر ن ب ٨٨٣٠', 'ع ص د ٧٧١٤'];
const rows = OPS.map(c => ({ code: c, row: D.getRow('operations', c) })).filter(x => x.row);
if (rows.length < 3) {
  console.error('لا توجد العمليات الثلاث. والموجود: ' + rows.map(x => x.code).join(', '));
  process.exit(1);
}

// شاحنة نستنسخ منها: اللي راكبة على OP-1، وإلا أول شاحنة في الجدول
let srcCode = rows[0].row.truck;
if (!srcCode || !D.getRow('trucks', srcCode)) {
  const first = D.db.prepare('SELECT code FROM trucks LIMIT 1').get();
  srcCode = first && first.code;
}
const src = srcCode ? D.getRow('trucks', srcCode) : null;
if (!src) { console.error('لا توجد شاحنة في الجدول ننسخ منها. أضف شاحنة على التيست أولًا.'); process.exit(1); }
console.log('الشاحنة الأصلية: ' + src.code + ' | لوحة ' + (src.head_plate || '(فاضي)'));

let made = 0, linked = 0;
for (let i = 0; i < 3; i++) {
  const code = 'TEST-TRK-' + (i + 1);
  const plate = PLATES[i];
  if (dry) { console.log('[dry] ' + code + ' | لوحة ' + plate + ' | هيتوصل بـ ' + OPS[i]); continue; }
  let truck = D.getRow('trucks', code);
  if (!truck) {
    const row = Object.assign({}, src, { code, head_plate: plate });
    delete row.id;
    try { D.insert('trucks', row, 'instinct-test'); made++; truck = D.getRow('trucks', code); }
    catch (e) { console.error('فشل إنشاء ' + code + ': ' + e.message); continue; }
  } else if (truck.head_plate !== plate) {
    try { D.update('trucks', code, { head_plate: plate }, 'instinct-test'); truck = D.getRow('trucks', code); } catch (e) { console.error('فشل تعديل لوحة ' + code + ': ' + e.message); }
  }
  try { D.update('operations', OPS[i], { truck: code }, 'instinct-test'); linked++; }
  catch (e) { console.error('فشل ربط ' + OPS[i] + ' بـ ' + code + ': ' + e.message); }
}

console.log('');
for (const c of OPS) {
  const o = D.getRow('operations', c) || {};
  const t = o.truck ? D.getRow('trucks', o.truck) : null;
  console.log(c + ' → شاحنة ' + (o.truck || '(فاضية)') + ' | لوحة ' + (t && t.head_plate ? t.head_plate : '(هتتحسب من الشاحنة)') + ' | سواق ' + (o.driver || '(فاضي)'));
}
console.log('');
console.log('اتعمل ' + made + ' شاحنة، واتربط ' + linked + ' عملية.');
console.log('إن كانت الأرقام أعلاه ما زالت فيها لوحة واحدة متكررة فامسح كاش الـcompute بإعادة تشغيل الخدمة (تُحتسب اللوحة من جدول الشاحنات وقت التحميل).');
console.log('');
console.log('تنضيف:');
console.log("  DELETE FROM trucks WHERE code LIKE 'TEST-TRK-%';");
