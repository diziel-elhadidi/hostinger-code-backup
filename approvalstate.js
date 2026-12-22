'use strict';
// approvalstate.js — مصدر واحد لحالة الاعتماد ومستحقيتها.
// 2026-12-22 (أمر محمد عبر main — مراجعة الديف): الحقل الفاضي = «معتمد» بالحرف زي 6b4d42c0.
// السجلات الأقدم من نظام الموافقات (approval فاضي أو NULL) مستحقاتها بتتحسب، زي ما كانت.
// النقلة الجديدة ما بتفضلش فاضية: approve.js (stampNew) بيكتب «بانتظار الموافقة» أو «معتمد» وقت
// الإنشاء. يعني الفاضي معناه «سجل قديم» مش «نقلة جديدة». أي صف مكتوب عليه «بانتظار الموافقة»
// = صفر مستحقات على العميل · صفر مستحق للمورد · صفر ضريبة (قرار محمد ٢٢ ديسمبر ٢٠٢٦ · 218064477).
const PENDING = 'بانتظار الموافقة', OK = 'معتمد', NO = 'مرفوض';

// السجلات الأقدم من نظام الموافقات (حقل فاضي) معتمدة — نفس قاعدة approve.js من الأول
const isApproved = (row) => !row || !row.approval || row.approval === OK;

// الفاضي = «معتمد». القيمة المكتوبة بتفضل زي ما هي («بانتظار الموافقة» / «مرفوض» / «معتمد»).
function normalize(row) { const a = String((row && row.approval) || '').trim(); return a || OK; }

// المستحقة = معتمدة ومش ملغاة. كل مجاميع الفلوس بتتقفل على النتيجة دي:
// cinv/sinv (compute.js:448/460) · s_payable (compute.js:461) · تجميع المستحق (compute.js:519) · الضريبة (tax.js:13)
// وisApproved فوق بتقول نفس الكلام — الحالتين متسقتين (ده كان العيب: isApproved الفاضي معتمد وdueOf لأ).
function dueOf(row) { return normalize(row) === OK && String((row && row.status) || '').trim() !== 'ملغاة'; }

module.exports = { PENDING, OK, NO, isApproved, normalize, dueOf };
