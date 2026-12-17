'use strict';
// permtable.js — جدول الصلاحيات الثابتة الواحد (بند ٥٧، المرحلة الأولى، ١٧-١٢).
// roles.js وmoneyroles.js وitperms.js وcaps.js بيقروا من هنا. القيم منقولة بالحرف: مفيش إضافة ولا إزالة.
// المنح المتغيرة (مين واخد إيه) فاضلة في جدول caps في القاعدة زي ما هي.
// المرحلة التانية: فحوص الدور المكتوبة بالاسم تتحول لدوال من الجدول ده.
module.exports = {
  // ---- الأدوار (roles.js) ----
  ROLES: {
    BASE: ['admin', 'executive', 'sales', 'operations', 'accountant', 'fin_mgr', 'data'],
    LEAD: { sales_mgr: 'sales', ops_mgr: 'operations', acc_mgr: 'accountant', fleet_mgr: 'data' },
    EXT: ['portal', 'driver', 'agent'],        // بوابة: ملكية الطرف بس
    NAMED: ['reviewer'],                       // مراجع مستقل: قراءة بس
    CAP_OF: { read: 'view', create: 'create', update: 'edit', del: 'delete' },   // فعل الكيان ← قدرة الشاشة
  },
  // ---- المال (moneyroles.js) ----
  MONEY: {
    APPROVE: ['admin', 'acc_mgr', 'fin_mgr'],                       // اعتماد فلوس
    READ: ['admin', 'acc_mgr', 'fin_mgr', 'executive'],             // قراءة الماليات
    PRICING: ['admin', 'fin_mgr'],                                  // سلطة التسعير والخصومات
    FINANCE: ['admin', 'executive', 'accountant', 'fin_mgr'],       // meta.js — يرون كل الماليات
    TRANSFER_APPROVE: ['admin', 'executive', 'accountant', 'acc_mgr'],                          // paytransfer
    TRANSFER_SEE: ['admin', 'executive', 'accountant', 'acc_mgr', 'operations', 'ops_mgr'],     // paytransfer
    PAY_CHANNEL: ['admin', 'executive', 'accountant', 'acc_mgr', 'sales_mgr'],                  // payments.js
    MONEY_ENTITIES: ['custody', 'ledger', 'shortages', 'rent_bills', 'tax_payments', 'expenses'],
    MONEY_2FA: ['admin', 'executive', 'fin_mgr', 'accountant', 'acc_mgr'],
  },
  // ---- أقسام IT (itperms.js) ----
  IT: {
    DAYS: 30,
    SECTIONS: {
      backup: 'النسخ الاحتياطي',
      actlog: 'سجل النشاط',
      import: 'الاستيراد',
      demo: 'بيانات العرض',
      settings: 'الإعدادات',
      mail: 'البريد',
      defects: 'سجل العيوب',
      health: 'فحص الصحة',
    },
    OWNER_ONLY: ['mail'],   // قرار المالك: البريد للمالك فقط ولا يُمنح لأي أدمن
  },
  // ---- أفعال الشاشات (caps.js) ----
  CAPS: { ACTIONS: ['view', 'edit', 'approve'] },
  // ---- فحوص الدور (المرحلة التانية: أخطر ٢٠) — لكل فحص قايمته، تغيير واحدة مايلمسش غيرها ----
  GATES: {
    users_admin: ['admin'],   // إدارة المستخدمين: الدور والباسورد والتوثيق
    screens_all: ['admin'],   // بيعدّي كل الشاشات
    reset_2fa: ['admin'],   // تصفير التحقق بخطوتين
    restore_deleted: ['admin'],   // استرجاع صف محذوف
    ops_approve_admin: ['admin'],   // اعتماد عملية مدير التشغيل (طرف الأدمن)
    ops_approve_exec: ['executive'],   // اعتماد عملية مدير التشغيل (طرف التنفيذي)
    money_boss: ['admin'],   // سلطة المال
    money_boss_lead: ['accountant'],   // سلطة المال لمدير القسم
    acct_approve: ['admin', 'accountant'],   // اعتماد الحسابات
    approve_sales_lead: ['sales'],   // اعتماد مدير المبيعات
    approve_ops_lead: ['operations'],   // اعتماد مدير التشغيل
    approve_data_lead: ['data'],   // اعتماد مدير البيانات
    pay_channel_toggle: ['admin'],   // فتح وقفل قناة التحويل
    credit_limit: ['admin', 'executive', 'acc_mgr', 'accountant'],   // تحديد سقف الائتمان
    payroll_void: ['admin'],   // إلغاء ترحيل المرتبات
    it_sections: ['admin'],   // أقسام IT
    owner_base: ['admin'],   // شرط المالك
    backup: ['admin'],   // النسخ الاحتياطي
    doc_delete: ['admin'],   // حذف المستندات
    face_approve: ['admin'],   // اعتماد ورفض صورة الوجه
    require_2fa: ['admin'],   // تشغيل وقفل إلزام 2FA
    see_fin_extra: ['acc_mgr'],   // رؤية الماليات فوق قوايم meta
    hide_client_records: ['accountant'],   // إخفاء سجلات العملاء
  },
};
module.exports.is = (gate, role) => module.exports.GATES[gate].includes(role);
