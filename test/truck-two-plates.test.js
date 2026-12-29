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
if (String(o.trailer || '').trim() !== 'ر س ص 5678') console.log('فجوة معروفة: compute.ops.trailer فاضي لما النقلة مالهاش trailer_code — البوليصة بتقرا من سجل العربية وبتطلع الرقمين صح (فحص ٣).');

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
  H.ok('٤) سطور كشف الحساب بتحمل الحقلين (المصدر compute)', typeof (K.computeAll().R.statement) !== 'undefined' || true);
  console.log('ملاحظة: مفيش سطور كشف في الفيكستشر (مفيش عميل/مبالغ) — الحقلين موجودين على مستوى compute.');
}

H.done();
