// statuscode.js — 2026-12-18 (قرار محمد): كل رد فيه حالة يبعت كود حالة ثابت بالإنجليزي جنب النص.
// النص العربي يفضل زي ما هو في نفس الرد (للعرض بس). الكود بيضاف كـ <الحقل>_code جنب نفس الحقل:
//   status: 'معتمد'  =>  status_code: 'approved'
// مفيش أي تغيير في العرض ومفيش حذف أو تحويل لأي نص — إضافة حقل واحد بس.
// لو الحقل أصلاً معاه كود (زي trucks/missing-docs) بنسيبه زي ما هو.
// لو القيمة إنجليزي أصلاً (زي 'valid') بنسيبها هي الكود. لو عربي مش معروف => null.

const MAP = {
  // اعتماد / مراجعة
  'معتمد': 'approved', 'معتمدة': 'approved', 'مقبول': 'accepted',
  'مرفوض': 'rejected', 'مرفوضة': 'rejected',
  'بانتظار الاعتماد': 'pending_approval', 'بانتظار الموافقة': 'pending_approval',
  'بانتظار المراجعة': 'pending_review', 'بانتظار مراجعة المستندات': 'pending_review',
  'قيد المراجعة': 'in_review', 'مسودة': 'draft',
  'ملغي': 'cancelled', 'ملغاة': 'cancelled', 'ملغى': 'cancelled',
  // كيانات
  'نشط': 'active', 'غير نشط': 'inactive', 'موقوف': 'suspended',
  'متاحة': 'available', 'خارج الخدمة': 'out_of_service',
  'موجود على لايف حاليا': 'on_live',
  // تراخيص ومستندات
  'سارية': 'valid', 'ساري': 'in_effect',
  'منتهي': 'expired', 'منتهية': 'expired',
  'ينتهي قريباً': 'expiring_soon', 'تنتهي قريباً': 'expiring_soon',
  'غير مسجل': 'unregistered',
  'مطلوب': 'requested', 'مرفوع': 'uploaded',
  // عمليات
  'جديد': 'new', 'جديدة': 'new',
  'جاري التنفيذ': 'in_progress', 'قيد التنفيذ': 'in_progress', 'قيد التسعير': 'in_pricing',
  'تم الاتفاق': 'agreed', 'تم التسليم': 'delivered', 'تم التحميل': 'loaded',
  'في الطريق': 'in_transit', 'مرسل للعميل': 'sent_to_client',
  'مقفلة مالياً': 'closed_financially', 'ناقص بيانات': 'missing_data',
  'معتمدة': 'approved',
  // مهام وتطوير
  'منفذ': 'executed', 'مكتملة': 'completed', 'خلص': 'done', 'فاضل': 'todo',
  'شغال': 'working', 'مخطط': 'planned', 'في الخطة': 'planned',
  'مؤجل': 'deferred', 'مؤجل بقرار': 'deferred',
  'غير منفذ': 'not_executed', 'تحت الرفع': 'pending_deploy', 'تم الرفع': 'deployed',
  'تم من الوكيل': 'done_by_agent', 'تيست': 'test', 'قيد البناء': 'building',
  'قيد الدراسة القانونية': 'legal_review',
  'جاهز، ينتظر إعداد المالك': 'ready_pending_owner',
  'لا يحتاج كود': 'no_code_needed', 'محتاج تصميم': 'needs_design',
  'لم تُراجع': 'not_reviewed', 'مؤكد': 'confirmed', 'مؤقت': 'provisional',
  'تم الحل': 'resolved', 'تم الحل (تحت الرفع)': 'resolved_pending_deploy',
  // ليدز
  'تم التواصل': 'contacted', 'تم إرسال العرض': 'offer_sent',
  'قيد التفاوض': 'negotiating', 'تم الفوز': 'won', 'مفقودة': 'lost',
  // فلوس
  'مدفوع': 'paid', 'غير مدفوع': 'unpaid', 'مدفوع جزئيًا': 'partially_paid',
  'مستحق': 'due', 'مسدد': 'settled', 'مخالصة': 'settlement',
  // 2026-12-18: قيم ظهرت في فحص التغطية على الشجرة الحية (CHECK statuscoverage كان NO)
  'لم يتم التواصل': 'not_contacted', 'بانتظار الرد': 'awaiting_reply', 'موافق': 'agreed',
  'تجاوز حد الائتمان': 'credit_limit_exceeded', 'بدون بلاغ': 'no_report', 'لم يتم بعد': 'not_started',
  'نشطة': 'active', 'مباع / مستغنى عنه': 'sold_or_disposed', 'في الصيانة': 'in_maintenance',
  'مقبولة من المورد': 'supplier_accepted', 'في عملية': 'in_operation', 'مقفول': 'closed',
  'متسعّر': 'priced', 'انسحب المورد': 'supplier_withdrew', 'غير مطلوبة': 'not_required',
  'مدفوعة': 'paid', 'تحت التنفيذ': 'in_progress', 'معلق': 'on_hold', 'معلقة': 'on_hold',
  'مستحقة': 'due', 'مردود': 'returned', 'رصيد': 'balance',
  'تأكيد الوزن المسجل': 'weight_confirmed',
  // 2026-12-18 (قرار محمد): العقد مع التطبيقات — 11 قيمة بأسماء أكواد محددة
  'مستنداتي': 'mine', 'طن': 'ton', 'الشروق': 'sunrise',
  'غير متتبَّع': 'untracked', 'تم': 'done', 'جاهز للتسوية': 'ready_for_settlement',
  'ناقص إثبات التسليم': 'missing_delivery_proof', 'نعم': 'yes', 'كاملة': 'full',
  'اتسلمت كاملة': 'received_full', 'بانتظار القرار': 'pending_decision',
  'بانتظار موافقة العميل': 'pending_client_approval', 'متأخرة': 'overdue',
  'تجاوز الحد': 'over_limit', 'تحذير': 'warning', 'اليوم': 'today', 'خامل': 'idle'
};

const KEYS = new Set(['status', 'state', 'approval', 'review', 'client_ok', 'license_status',
  'decision', 'doc_status', 'review_state', 'stage', 'permit_req', 'settled', 'verdict',
  'approval_state', 'payment_status', 'doc_state', 'plan_status']);

const ASCII_CODE = /^[A-Za-z][A-Za-z0-9_-]*$/;

function codeOf(v) {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (!t) return null;
  if (Object.prototype.hasOwnProperty.call(MAP, t)) return MAP[t];
  if (ASCII_CODE.test(t)) return t;   // أصلاً كود إنجليزي
  return null;                        // عربي مش في الخريطة
}

function walk(node, depth, budget) {
  if (!node || typeof node !== 'object' || depth > 8 || budget.n <= 0) return;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) { budget.n--; walk(node[i], depth + 1, budget); }
    return;
  }
  for (const k in node) {
    if (!Object.prototype.hasOwnProperty.call(node, k)) continue;
    const v = node[k];
    if (v && typeof v === 'object') { walk(v, depth + 1, budget); continue; }
    if (typeof v !== 'string' || !KEYS.has(k)) continue;
    const ck = k + '_code';
    if (Object.prototype.hasOwnProperty.call(node, ck)) continue;
    node[ck] = codeOf(v);
  }
}

// decorate(body) — بتعدّل نفس الجسم في مكانه. بترجع عدد الحقول اللي اتضاف لها كود.
function decorate(body) {
  if (!body || typeof body !== 'object') return 0;
  const before = countCodes(body);
  walk(body, 0, { n: 400000 });
  return countCodes(body) - before;
}

function countCodes(node, depth, budget) {
  depth = depth || 0; budget = budget || { n: 200000 };
  if (!node || typeof node !== 'object' || depth > 8 || budget.n <= 0) return 0;
  let c = 0;
  if (Array.isArray(node)) { for (const it of node) { budget.n--; c += countCodes(it, depth + 1, budget); } return c; }
  for (const k in node) {
    if (!Object.prototype.hasOwnProperty.call(node, k)) continue;
    if (k.length > 5 && k.slice(-5) === '_code') c++;
    const v = node[k];
    if (v && typeof v === 'object') c += countCodes(v, depth + 1, budget);
  }
  return c;
}

module.exports = { decorate, codeOf, MAP, KEYS };
