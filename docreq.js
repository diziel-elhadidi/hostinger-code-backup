'use strict';
// 2026-12-19 (قرار محمد عبر main): قايمة المستندات المعتمدة — مصدر واحد لأسماء المستندات
// اللي اتقررت النهاردة، ومكان واحد يتقرأ منه التسجيل والشاشات واختبار الحارس.
// القاعدة: أي مستند جديد يتحط هنا وبس، وباقي الملفات بتقرا منه (meta/onboard/places/hr/portal).
// ملاحظة (2026-12-19): ممنوع require('./db') هنا على المستوى الأعلى — meta.js بيستدعي docreq،
// وdb.js بيستدعي meta، فالتحميل الدائري كان بيخلي db يقرا meta ناقصة ويفشل عند أول قاعدة جديدة.
const DB = () => require('./db');

// ---- الموظف (بند ٨): قايمة مستندات في حساب الموظف ----
const EMPLOYEE = ['بطاقة الرقم القومي', 'المؤهل الدراسي', 'عقد العمل', 'إقرار سرية', 'إقرار استخدام النظام', 'بيانات التأمينات', 'صورة شخصية'];

// ---- الأطراف ----
const CLIENT_SERVICE_CONTRACT = 'عقد خدمة موقّع';     // بند ٢: عقد خدمة موقّع للعميل الشركة
const CREDIT_ACK = 'إقرار حد ائتماني';                 // بند ٣: إقرار حد ائتماني للعميل اللي بيطلب آجل
const NDA = 'إقرار سرية';                              // بند ٧: على العميل الشركة والسواق والمالك والوكيل
const AGENCY_CONTRACT = 'عقد وكالة موقّع';             // بند ٦: مستند إجباري على الوكيل

// ---- الشاحنة ----
const TRUCK_OWNERSHIP = 'ملكية العربية / عقد الشراء';  // بند ٤
const TRUCK_INSPECTION = 'فحص فني';                    // بند ٥ (اختياري)

// ---- المكان (المنفذ/المعبر) — بند ١٠، اختياريين ----
const PLACE = ['تصريح ميناء', 'تصريح معبر'];

// ---- الأطراف: مستندات مطلوبة في docscore ومكانش ليها نوع معروض (DOC-COVER) ----
const TAX_CARD = 'البطاقة الضريبية';
const LEGAL_REP_ID = 'بطاقة الممثل القانوني';
const SUPPLY_CONTRACT = 'عقد توريد';
const BANK_LETTER = 'خطاب بنكي';

// ---- السواق: بند ٩ — تحليل المخدرات والفيش الجنائي بقوا إجباريين ----
const DRIVER_MANDATORY = ['شهادة تحليل مخدرات', 'فيش جنائي'];
const DRIVER_OPTIONAL = ['تصريح دخول', 'تأشيرة'];

// كل الأسماء الجديدة — تُضاف لأنواع المرفقات (meta.attach_kinds) وتتحفظ بنوعها لما طلب التسجيل يتحول لسجل
const ALL = [EMPLOYEE[1], EMPLOYEE[2], EMPLOYEE[3], EMPLOYEE[4], EMPLOYEE[5], EMPLOYEE[6]]
  .concat([CLIENT_SERVICE_CONTRACT, CREDIT_ACK, NDA, AGENCY_CONTRACT, TRUCK_OWNERSHIP, TRUCK_INSPECTION])
  .concat(PLACE).concat(DRIVER_MANDATORY).concat([TAX_CARD, LEGAL_REP_ID, SUPPLY_CONTRACT, BANK_LETTER]);

// مستندات الموظف المسجلة في مرفقاته (entity='employees') — للعرض في حساب الموظف
function employeeDocs(empCode) {
  let rows = [];
  try { rows = DB().db.prepare("SELECT id, kind, name, mime, size, review, review_by, review_at, review_note, created_at FROM attachments WHERE entity='employees' AND ref_code=?").all(String(empCode || '')); } catch (e) { rows = []; }
  const byKind = new Map(rows.map((r) => [String(r.kind || ''), r]));
  return EMPLOYEE.map((kind) => ({ kind, doc: byKind.get(kind) || null }));
}

module.exports = { EMPLOYEE, CLIENT_SERVICE_CONTRACT, CREDIT_ACK, NDA, AGENCY_CONTRACT, TRUCK_OWNERSHIP, TRUCK_INSPECTION, PLACE, DRIVER_MANDATORY, DRIVER_OPTIONAL, TAX_CARD, LEGAL_REP_ID, SUPPLY_CONTRACT, BANK_LETTER, ALL, employeeDocs };
