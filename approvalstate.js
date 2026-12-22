'use strict';
// approvalstate.js — مصدر واحد لحالة الاعتماد ومستحقيتها (قرار محمد ٢٢ ديسمبر ٢٠٢٦ · 218064477)
// «معتمد» بتتكتب من مسار الاعتماد بس (approve.js — stampNew/route). أي نقلة جديدة بتبدأ
// «بانتظار الموافقة»، ومحصلش لها مستحقات قبل كده: لا على العميل، لا للمورد، ولا ضريبة.
// السلوك ده مقصود ومطلوب — مش عيب ولا كسر.
const PENDING = 'بانتظار الموافقة', OK = 'معتمد', NO = 'مرفوض';

// السجلات الأقدم من نظام الموافقات (حقل فاضي) بتفضل معتمدة — نفس قاعدة approve.js من الأول
const isApproved = (row) => !row || !row.approval || row.approval === OK;

// الافتراضي للنقلة الجديدة: بانتظار الموافقة (كان 'معتمد' — ده اللي اتغيّر)
function normalize(row) { const a = String((row && row.approval) || '').trim(); return a || PENDING; }

// المستحقة = معتمدة ومش ملغاة. كل مجاميع الفلوس بتتقفل على النتيجة دي:
// cinv/sinv (compute.js:414/426) · s_payable (compute.js:427) · تجميع المستحق (compute.js:477) · الضريبة (tax.js:13)
function dueOf(row) { return normalize(row) === OK && String((row && row.status) || '').trim() !== 'ملغاة'; }

module.exports = { PENDING, OK, NO, isApproved, normalize, dueOf };
