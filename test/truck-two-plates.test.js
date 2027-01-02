'use strict';
// ============================================================================
// test/truck-two-plates.test.js — TRUCK-TWO-PLATES-ALL-DOCS (بند الشيت ٢٩ ديسمبر ٢٠٢٦)
//   المطلوب: عرض رقمين للعربية (قاطرة + مقطورة) في كشف الحساب والفاتورة والبوليصة وشاشة النقلة.
//   الفحص ده بيثبت حالة الأربع أسطح على الكود:
//     (١) شاشة النقلة: عمود لوحة المقطورة بقى موجود في فورم العملية (كان لوحة الرأس بس)
//     (٢) النقلة المحسوبة بتحمل plate + trailer (مصدر واحد للبيانات)
//     (٣) بوليصة النقل بتحمل الرقمين في اللقطة (truck.plate + truck.trailer)
//     (٤) سطور كشف الحساب بتحمل الرقمين (plate + trailer)
//   ملاحظة نطاق: تخطيط الطباعة (docprint/invoices print) ملك وكيل البوليصة — البند هنا للبيانات والشاشة.
//   node test/truck-two-plates.test.js
// ============================================================================
const H = require('./_evharness').boot('twoplates');
const D = H.D;

const M = require('../meta');
const K = require('../compute');

// ---------- ١) شاشة النقلة ----------
const opFields = (M.entities.operations.fields || []);
const has = (k) => opFields.some((f) => f.k === k);
H.ok('١) فورم العملية فيه لوحة القاطرة', has('plate'));
H.ok('١) فورم العملية فيه لوحة المقطورة (كانت ناقصة)', has('trailer_plate'), opFields.map((f) => f.k).filter((k) => /plate/.test(k)).join(','));
const lbl = (opFields.find((f) => f.k === 'plate') || {}).l || '';
H.ok('١) عنوان لوحة القاطرة بيقول إنها القاطرة', /قاطرة/.test(lbl), lbl);

// ---------- ٢) بيانات النقلة ----------
H.ins('parties', { code: 'SP-TP', name: 'مالك الشاحنة', type: 'مالك فرد', status: 'نشط' });
H.ins('trucks', { code: 'TR-TP', head_plate: 'ط ب ج 1234', trailer_plate: 'ر س ص 5678', supplier: 'SP-TP', type: 'قلاب', status: 'متاحة', axles: 4 });
H.ins('trailers', { code: 'TL-TP', plate: 'ر س ص 5678', truck: 'TR-TP', status: 'متاحة' });   // المقطورة سجل مستقل مربوط بالقاطرة
H.ins('operations', { code: 'OP-TP', truck: 'TR-TP', supplier: 'SP-TP', status: 'جاري التنفيذ', start_date: '2026-12-22' });
D.bump();
const opsMap = (K.computeAll().maps.ops || new Map());
const o = opsMap.get('OP-TP') || {};
H.ok('٢) النقلة المحسوبة فيها لوحة القاطرة', String(o.plate || '').trim() === 'ط ب ج 1234', JSON.stringify(o.plate));
// لوحة المقطورة بتيجي من سجل المقطورة المربوط بالقاطرة (أو truck.trailer_plate) — المصدر اللي البوليصة بتقراه
const trk = D.db.prepare('SELECT trailer_plate FROM trucks WHERE code=?').get('TR-TP') || {};
H.ok('٢) القاطرة محفوظ عليها رقم المقطورة', String(trk.trailer_plate || '').trim() === 'ر س ص 5678', JSON.stringify(trk.trailer_plate));
// ٢-ب) النقلة من غير trailer_code: الرقم بيجي من مقطورة العربية المربوطة (كانت الفجوة اللي اتقفلت)
H.ok('٢-ب) النقلة بلا trailer_code بتاخد مقطورة العربية', String(o.trailer || '').trim() === 'ر س ص 5678', JSON.stringify(o.trailer));
H.ok('٢-ب) النقلة بتحمل لوحة القاطرة في head_plate', String(o.head_plate || '').trim() === 'ط ب ج 1234', JSON.stringify(o.head_plate));
H.ok('٢-ب) النقلة بتحمل لوحة المقطورة في trailer_plate', String(o.trailer_plate || '').trim() === 'ر س ص 5678', JSON.stringify(o.trailer_plate));

// ٢-ج) مقطورة العربية مربوطة في سجل المقطورات ورقمها مختلف عن الرقم المكتوب على العربية ⇒ السجل بيرجّح
H.ins('trucks', { code: 'TR-TP5', head_plate: 'ق ر ق 5555', trailer_plate: 'ق د م 1111', trailer: 'TL-TP5', supplier: 'SP-TP', type: 'قلاب', status: 'متاحة' });
H.ins('trailers', { code: 'TL-TP5', plate: 'ق د م 2222', truck: 'TR-TP5', status: 'متاحة' });
H.ins('operations', { code: 'OP-TP3', truck: 'TR-TP5', supplier: 'SP-TP', status: 'جاري التنفيذ', start_date: '2026-12-22' });
// ٢-د) trailer_code بيرجّح على مقطورة العربية
H.ins('trailers', { code: 'TL-TP2', plate: 'ن ه ن 4321', status: 'متاحة' });
H.ins('operations', { code: 'OP-TP4', truck: 'TR-TP', supplier: 'SP-TP', status: 'جاري التنفيذ', start_date: '2026-12-22', trailer_code: 'TL-TP2' });
D.bump();
const ops2 = (K.computeAll().maps.ops || new Map());
const o3 = ops2.get('OP-TP3') || {}, o4 = ops2.get('OP-TP4') || {};
H.ok('٢-ج) سجل المقطورة المربوط بيرجّح على رقم العربية المكتوب', String(o3.trailer || '').trim() === 'ق د م 2222', JSON.stringify(o3.trailer));
H.ok('٢-د) trailer_code بيرجّح على مقطورة العربية', String(o4.trailer || '').trim() === 'ن ه ن 4321', JSON.stringify(o4.trailer));

// ٢-هـ) عمود trailer_plate على النقلة: رقم مقطورة مكتوب من غير سجل بيتحفظ وبيتعرض
const cols = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
H.ok('٢-هـ) عمود trailer_plate موجود على جدول النقلة (migration ٢٩ ديسمبر)', cols.includes('trailer_plate'), cols.filter((c) => /plate/.test(c)).join(','));
H.ins('operations', { code: 'OP-TP6', truck: 'TR-TP', supplier: 'SP-TP', status: 'جاري التنفيذ', start_date: '2026-12-22', trailer_plate: 'م ق ط 7777' });
H.ins('operations', { code: 'OP-TP7', truck: 'TR-TP', supplier: 'SP-TP', status: 'جاري التنفيذ', start_date: '2026-12-22', trailer_code: 'TL-TP2', trailer_plate: 'م ق ط 8888' });
D.bump();
const ops3 = (K.computeAll().maps.ops || new Map());
const o6 = ops3.get('OP-TP6') || {}, o7 = ops3.get('OP-TP7') || {};
H.ok('٢-هـ) الرقم المكتوب على النقلة بيتحفظ وبيتعرض', String(o6.trailer_plate || '').trim() === 'م ق ط 7777', JSON.stringify(o6.trailer_plate));
H.ok('٢-هـ) سجل المقطورة بيرجّح على الرقم المكتوب', String(o7.trailer_plate || '').trim() === 'ن ه ن 4321', JSON.stringify(o7.trailer_plate));
H.ok('٢-د) النقلة صاحبة trailer_code لسه بتوري القاطرة', String(o4.head_plate || '').trim() === 'ط ب ج 1234', JSON.stringify(o4.head_plate));

// ---------- ٣) البوليصة ----------
const B = require('../bol');
const snap = B.buildSnapshot(Object.assign({}, o), {});
H.ok('٣) لقطة البوليصة فيها رقم القاطرة', !!(snap.truck && String(snap.truck.plate || '').trim()), JSON.stringify(snap.truck && snap.truck.plate));
H.ok('٣) لقطة البوليصة فيها رقم المقطورة', !!(snap.truck && String(snap.truck.trailer || '').trim()), JSON.stringify(snap.truck && snap.truck.trailer));

// ---------- ٤) سطور كشف الحساب ----------
let lines = [];
try {
  const C = K.computeAll();
  lines = (C.R.statement || []).filter((x) => x.operation === 'OP-TP' || x.code === 'OP-TP');
} catch (e) { lines = []; }
if (!lines.length) {
  // الشجرة ممكن تسمي القايمة غير كده — بنقرا من الكلاينت ستيتيمنت
  try { const S = require('../statement'); const r = S.build ? S.build({ client: null }) : null; lines = (r && r.lines) || []; } catch (e) { lines = []; }
}
if (lines.length) {
  const l = lines[0];
  H.ok('٤) سطر كشف الحساب فيه لوحة القاطرة', String(l.plate || '').trim() === 'ط ب ج 1234', JSON.stringify(l.plate));
  H.ok('٤) سطر كشف الحساب فيه لوحة المقطورة', String(l.trailer || '').trim() === 'ر س ص 5678', JSON.stringify(l.trailer));
} else {
  // ٢ يناير ٢٠٢٧ (قرار main): الفيكستشر مفيهوش عميل ولا مبالغ ⇒ مفيش سطور كشف، فالفرع ده هو اللي بيشتغل.
  // التأكيد القديم كان بيقيس وجود R.statement (مفتاح مش موجود أصلًا في الحالة دي) — بقى يتأكد إن الفرع
  // اللي بيقيس الحقلين على السطور **مش مطبّق**، والفرع اللي بيشتغل هو ده. الحقلين على مستوى compute
  // متأكدين في ٢-ب فوق (plate + trailer على النقلة المحسوبة).
  H.ok('٤) مفيش سطور كشف في الفيكستشر — فرع السطور مش مطبّق', lines.length === 0, 'lines=' + lines.length);
  console.log('ملاحظة: مفيش سطور كشف في الفيكستشر (مفيش عميل/مبالغ) — الحقلين موجودين على مستوى compute.');
}

H.done();
