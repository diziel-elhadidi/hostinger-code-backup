#!/usr/bin/env node
// TEST-FILTER-ALL: سكريبت توليد بيانات اختبار — عكس المطلوب، لازم يشوف ويكتب التيست.
// test-data-order.js — بيانات اختبار لشاشة الطلب المجمع (#/order/<code>). التيست بس.
//
// التشغيل من مجلد السيرفر الذي فيه db.js:
//   node test-data-order.js --dry     # يعرض بس، من غير أي كتابة
//   DIZIEL_TEST=1 node test-data-order.js
//
// بيعمل: عرض واحد بـ trucks_needed=3 + 3 عمليات على نفس العرض:
//   ١) موافق عليها   ٢) بانتظار موافقة العميل   ٣) من غير عربية
// كل الكودات بتبدأ بـ TEST-MAP، والتنضيف بسطرين في آخر التشغيل.
'use strict';
const D = require('./db');
const dry = process.argv.includes('--dry');
const TAG = 'TEST-MAP';
const NEED = 3;

const dbName = (() => { try { return String(D.db.name || ''); } catch (e) { return ''; } })();
if (!/test/i.test(dbName) && process.env.DIZIEL_TEST !== '1') {
  console.error('وقفت: قاعدة البيانات (' + (dbName || 'اسمها غير معروف') + ') لا تبدو تيست. وإن كنت متأكدًا أنها تيست: DIZIEL_TEST=1 node test-data-order.js');
  process.exit(1);
}
console.log('قاعدة البيانات: ' + (dbName || '(غير معروف)'));

// عرض اتفاق له عمليات فعلًا — هذا ما سنستنسخ منه
function pickSource() {
  const offers = D.db.prepare("SELECT * FROM offers WHERE client IS NOT NULL AND client <> '' AND status = 'تم الاتفاق'").all();
  for (const f of offers) {
    const n = D.db.prepare('SELECT COUNT(*) c FROM operations WHERE offer = ?').get(f.code);
    if (n && n.c > 0) return f;
  }
  return offers[0] || null;
}

const src = pickSource();
if (!src) { console.error('لا عرض «تم الاتفاق» في القاعدة. أنشئ طلبًا حقيقيًا أولًا على التيست ثم شغّل السكربت مرة أخرى.'); process.exit(1); }
const srcOp = D.db.prepare('SELECT * FROM operations WHERE offer = ? LIMIT 1').get(src.code);
if (!srcOp) { console.error('العرض ' + src.code + ' مالوش عمليات، فمفيش عملية نستنسخ منها.'); process.exit(1); }

const ofCode = TAG + '-RQ-1';
const opCodes = [TAG + '-OP-1', TAG + '-OP-2', TAG + '-OP-3'];
const today = new Date().toISOString().slice(0, 10);
console.log('المصدر: العرض ' + src.code + ' • العميل ' + src.client + ' • العملية ' + srcOp.code);

const offer = Object.assign({}, src, {
  code: ofCode, client: src.client, trucks_needed: NEED, status: 'تم الاتفاق',
  approval: 'معتمد', source: 'تطبيق', date: today, note: 'بيانات اختبار — شاشة الطلب المجمع'
});
delete offer.id;

const ops = [
  Object.assign({}, srcOp, { code: opCodes[0], offer: ofCode, status: 'جاري التنفيذ', client_ok: 'موافق', client_ok_at: new Date().toISOString(), client_ok_note: null, note: 'اختبار: موافق عليها' }),
  Object.assign({}, srcOp, { code: opCodes[1], offer: ofCode, status: 'جاري التنفيذ', client_ok: 'بانتظار موافقة العميل', client_ok_at: null, client_ok_note: null, note: 'اختبار: مستنية موافقة' }),
  Object.assign({}, srcOp, { code: opCodes[2], offer: ofCode, status: 'جاري التنفيذ', client_ok: null, client_ok_at: null, client_ok_note: null, truck: null, plate: null, driver: null, driver_name: null, trailer: null, note: 'اختبار: من غير عربية' }),
];
ops.forEach(o => { delete o.id; });

if (dry) {
  console.log('[dry] هيتعمل عرض: ' + ofCode + ' (trucks_needed=' + NEED + ', client=' + src.client + ')');
  ops.forEach(o => console.log('[dry] عملية: ' + o.code + ' | client_ok=' + (o.client_ok || '(فاضي)') + ' | truck=' + (o.truck || '(فاضي)')));
  process.exit(0);
}

function put(table, row) {
  if (D.getRow(table, row.code)) { console.log('موجود بالفعل، سيبه زي ما هو: ' + row.code); return; }
  D.insert(table, row, 'instinct-test');
  console.log('اتعمل: ' + table + ' ' + row.code);
}

put('offers', offer);
ops.forEach(o => put('operations', o));

console.log('');
console.log('افتح في المتصفح (وأنت داخل بحساب العميل ' + src.client + '):');
console.log('  /#/order/' + ofCode);
console.log('المتوقع: «٢ من ٣ عربيات متعيّنة» • ١ مستنية موافقتك • ١ موافق عليها • كارت «عربية من غير تعيين» للتالتة.');
console.log('');
console.log('تنضيف بعد العرض (شيل بيانات الاختبار):');
console.log("  DELETE FROM operations WHERE code LIKE '" + TAG + "-%';");
console.log("  DELETE FROM offers WHERE code LIKE '" + TAG + "-%';");
console.log('ملاحظة: النسخ بتاخد أسعار العملية الأصلية معاها، فأرقام التقارير على التيست هتزيد شوية لحد ما تتمسح.');
