'use strict';
// APPROVAL-DEFAULT-1227 — قرار محمد (٢٢ و٢٥ ديسمبر ٢٠٢٦): «الافتراضي بانتظار الموافقة».
// قبل كده أي سجل مالهوش موافقة متحددة كان الكود بيعتبره «معتمد» ضمنيًا (x.approval || 'معتمد').
// الاعتماد الضمني القديم اللي كان شغالًا بالفعل اتثبت في البيانات مرة واحدة بترحيل db.js
// (مفتاح settings: approval_default_1227) — فمفيش سجل قديم خسر اعتماده، وأي سجل جديد = بانتظار الموافقة.
const PENDING = 'بانتظار الموافقة';
const APPROVED = 'معتمد';
const of = (row) => { const v = (row && typeof row === 'object') ? row.approval : row; return (v == null || String(v).trim() === '') ? PENDING : String(v); };
const isApproved = (row) => of(row) === APPROVED;
module.exports = { PENDING, APPROVED, of, isApproved };
