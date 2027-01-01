# دليل الصلاحيات — ديزل

النسخة: داخلية

## شاشات الكيانات

| الصلاحية | الأدوار | المصدر |
|---|---|---|
| الموظفين — عرض | privacy_officer, admin, executive, sales, accountant, fin_mgr, data, followup, reports, office, infosec | `meta.js entities.employees.read · server.js:5236` |
| الموظفين — كتابة | admin, executive | `meta.js entities.employees.create ∪ .update · server.js:5237` |
| الموظفين — إنشاء | admin, executive | `meta.js entities.employees.create` |
| الموظفين — حذف | admin | `meta.js entities.employees.del` |
| الموظفين — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| الموظفين — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| الأطراف (عملاء / موردين / بروكر / ملاك) — عرض | privacy_officer, admin, executive, sales, operations, accountant, fin_mgr, data, followup, reports, office, infosec, reviewer | `meta.js entities.parties.read · server.js:5236` |
| الأطراف (عملاء / موردين / بروكر / ملاك) — كتابة | admin, executive, data, sales, fin_mgr | `meta.js entities.parties.create ∪ .update · server.js:5237` |
| الأطراف (عملاء / موردين / بروكر / ملاك) — إنشاء | admin, executive, data, sales | `meta.js entities.parties.create` |
| الأطراف (عملاء / موردين / بروكر / ملاك) — حذف | بمنح صريح بس | `meta.js entities.parties.del` |
| الأطراف (عملاء / موردين / بروكر / ملاك) — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| الأطراف (عملاء / موردين / بروكر / ملاك) — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| العملاء المحتملون (CRM) — عرض | admin, executive, sales | `meta.js entities.leads.read · server.js:5236` |
| العملاء المحتملون (CRM) — كتابة | admin, executive, sales | `meta.js entities.leads.create ∪ .update · server.js:5237` |
| العملاء المحتملون (CRM) — إنشاء | admin, executive, sales | `meta.js entities.leads.create` |
| العملاء المحتملون (CRM) — حذف | admin | `meta.js entities.leads.del` |
| العملاء المحتملون (CRM) — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| العملاء المحتملون (CRM) — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| سجل التواصل مع العملاء — عرض | admin, executive, sales | `meta.js entities.interactions.read · server.js:5236` |
| سجل التواصل مع العملاء — كتابة | admin, executive, sales | `meta.js entities.interactions.create ∪ .update · server.js:5237` |
| سجل التواصل مع العملاء — إنشاء | admin, executive, sales | `meta.js entities.interactions.create` |
| سجل التواصل مع العملاء — حذف | admin | `meta.js entities.interactions.del` |
| سجل التواصل مع العملاء — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| سجل التواصل مع العملاء — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| المناقصات والعقود الكبيرة — عرض | admin, executive, sales, operations, reviewer | `meta.js entities.tenders.read · server.js:5236` |
| المناقصات والعقود الكبيرة — كتابة | admin, executive, sales | `meta.js entities.tenders.create ∪ .update · server.js:5237` |
| المناقصات والعقود الكبيرة — إنشاء | admin, executive, sales | `meta.js entities.tenders.create` |
| المناقصات والعقود الكبيرة — حذف | admin | `meta.js entities.tenders.del` |
| المناقصات والعقود الكبيرة — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| المناقصات والعقود الكبيرة — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| المقطورات — عرض | admin, executive, data, operations, reviewer | `meta.js entities.trailers.read · server.js:5236` |
| المقطورات — كتابة | admin, executive, data, operations | `meta.js entities.trailers.create ∪ .update · server.js:5237` |
| المقطورات — إنشاء | admin, executive, data | `meta.js entities.trailers.create` |
| المقطورات — حذف | admin | `meta.js entities.trailers.del` |
| المقطورات — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| المقطورات — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| الشاحنات — عرض | admin, executive, data, operations, reviewer | `meta.js entities.trucks.read · server.js:5236` |
| الشاحنات — كتابة | admin, executive, data, operations | `meta.js entities.trucks.create ∪ .update · server.js:5237` |
| الشاحنات — إنشاء | admin, executive, data | `meta.js entities.trucks.create` |
| الشاحنات — حذف | admin | `meta.js entities.trucks.del` |
| الشاحنات — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| الشاحنات — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| السائقين — عرض | admin, executive, data, operations, reviewer | `meta.js entities.drivers.read · server.js:5236` |
| السائقين — كتابة | admin, executive, data, operations | `meta.js entities.drivers.create ∪ .update · server.js:5237` |
| السائقين — إنشاء | admin, executive, data | `meta.js entities.drivers.create` |
| السائقين — حذف | admin | `meta.js entities.drivers.del` |
| السائقين — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| السائقين — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| الطلبات والعروض (قبل التشغيل) — عرض | admin, executive, sales, operations, reviewer | `meta.js entities.offers.read · server.js:5236` |
| الطلبات والعروض (قبل التشغيل) — كتابة | admin, executive, sales | `meta.js entities.offers.create ∪ .update · server.js:5237` |
| الطلبات والعروض (قبل التشغيل) — إنشاء | admin, executive, sales | `meta.js entities.offers.create` |
| الطلبات والعروض (قبل التشغيل) — حذف | بمنح صريح بس | `meta.js entities.offers.del` |
| الطلبات والعروض (قبل التشغيل) — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| الطلبات والعروض (قبل التشغيل) — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| العمليات المنفذة — عرض | admin, executive, sales, operations, accountant, reviewer | `meta.js entities.operations.read · server.js:5236` |
| العمليات المنفذة — كتابة | admin, executive, operations, sales, accountant | `meta.js entities.operations.create ∪ .update · server.js:5237` |
| العمليات المنفذة — إنشاء | admin, executive, operations | `meta.js entities.operations.create` |
| العمليات المنفذة — حذف | بمنح صريح بس | `meta.js entities.operations.del` |
| العمليات المنفذة — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| العمليات المنفذة — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| الحسابات (تحصيل / سداد / مستحقات يدوية) — عرض | admin, executive, accountant, fin_mgr | `meta.js entities.ledger.read · server.js:5236` |
| الحسابات (تحصيل / سداد / مستحقات يدوية) — كتابة | admin, accountant, fin_mgr | `meta.js entities.ledger.create ∪ .update · server.js:5237` |
| الحسابات (تحصيل / سداد / مستحقات يدوية) — إنشاء | admin, accountant, fin_mgr | `meta.js entities.ledger.create` |
| الحسابات (تحصيل / سداد / مستحقات يدوية) — حذف | بمنح صريح بس | `meta.js entities.ledger.del` |
| الحسابات (تحصيل / سداد / مستحقات يدوية) — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| الحسابات (تحصيل / سداد / مستحقات يدوية) — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| طلبات تغيير مورد الشاحنة — عرض | admin, executive, data | `meta.js entities.supplier_change_requests.read · server.js:5236` |
| طلبات تغيير مورد الشاحنة — كتابة | admin, executive, data | `meta.js entities.supplier_change_requests.create ∪ .update · server.js:5237` |
| طلبات تغيير مورد الشاحنة — إنشاء | admin, executive, data | `meta.js entities.supplier_change_requests.create` |
| طلبات تغيير مورد الشاحنة — حذف | بمنح صريح بس | `meta.js entities.supplier_change_requests.del` |
| طلبات تغيير مورد الشاحنة — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| طلبات تغيير مورد الشاحنة — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| المشاريع — عرض | privacy_officer, admin, executive, sales, operations, accountant, fin_mgr, data, followup, reports, office, infosec | `meta.js entities.projects.read · server.js:5236` |
| المشاريع — كتابة | privacy_officer, admin, executive, sales, operations, accountant, fin_mgr, data, followup, reports, office, infosec | `meta.js entities.projects.create ∪ .update · server.js:5237` |
| المشاريع — إنشاء | privacy_officer, admin, executive, sales, operations, accountant, fin_mgr, data, followup, reports, office, infosec | `meta.js entities.projects.create` |
| المشاريع — حذف | admin | `meta.js entities.projects.del` |
| المشاريع — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| المشاريع — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| فريق المشروع (صلاحية على مشروع) — عرض | privacy_officer, admin, executive, sales, operations, accountant, fin_mgr, data, followup, reports, office, infosec | `meta.js entities.project_members.read · server.js:5236` |
| فريق المشروع (صلاحية على مشروع) — كتابة | privacy_officer, admin, executive, sales, operations, accountant, fin_mgr, data, followup, reports, office, infosec, reviewer | `meta.js entities.project_members.create ∪ .update · server.js:5237` |
| فريق المشروع (صلاحية على مشروع) — إنشاء | privacy_officer, admin, executive, sales, operations, accountant, fin_mgr, data, followup, reports, office, infosec, reviewer | `meta.js entities.project_members.create` |
| فريق المشروع (صلاحية على مشروع) — حذف | admin | `meta.js entities.project_members.del` |
| فريق المشروع (صلاحية على مشروع) — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| فريق المشروع (صلاحية على مشروع) — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| المهام — عرض | privacy_officer, admin, executive, sales, operations, accountant, fin_mgr, data, followup, reports, office, infosec, reviewer | `meta.js entities.tasks.read · server.js:5236` |
| المهام — كتابة | privacy_officer, admin, executive, sales, operations, accountant, fin_mgr, data, followup, reports, office, infosec | `meta.js entities.tasks.create ∪ .update · server.js:5237` |
| المهام — إنشاء | privacy_officer, admin, executive, sales, operations, accountant, fin_mgr, data, followup, reports, office, infosec | `meta.js entities.tasks.create` |
| المهام — حذف | بمنح صريح بس | `meta.js entities.tasks.del` |
| المهام — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| المهام — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| مواعيد ومتابعات شخصية (المستشار) — عرض | admin, executive | `meta.js entities.advisor_deadlines.read · server.js:5236` |
| مواعيد ومتابعات شخصية (المستشار) — كتابة | admin, executive | `meta.js entities.advisor_deadlines.create ∪ .update · server.js:5237` |
| مواعيد ومتابعات شخصية (المستشار) — إنشاء | admin, executive | `meta.js entities.advisor_deadlines.create` |
| مواعيد ومتابعات شخصية (المستشار) — حذف | admin | `meta.js entities.advisor_deadlines.del` |
| مواعيد ومتابعات شخصية (المستشار) — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| مواعيد ومتابعات شخصية (المستشار) — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| المصروفات العامة — عرض | privacy_officer, admin, executive, sales, operations, accountant, fin_mgr, data, followup, reports, office, infosec | `meta.js entities.expenses.read · server.js:5236` |
| المصروفات العامة — كتابة | admin, executive, accountant, fin_mgr | `meta.js entities.expenses.create ∪ .update · server.js:5237` |
| المصروفات العامة — إنشاء | admin, executive, accountant, fin_mgr | `meta.js entities.expenses.create` |
| المصروفات العامة — حذف | بمنح صريح بس | `meta.js entities.expenses.del` |
| المصروفات العامة — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| المصروفات العامة — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| سجل العُهد — عرض | admin, executive, accountant, fin_mgr, operations | `meta.js entities.custody.read · server.js:5236` |
| سجل العُهد — كتابة | admin, executive, accountant, fin_mgr | `meta.js entities.custody.create ∪ .update · server.js:5237` |
| سجل العُهد — إنشاء | admin, executive, accountant, fin_mgr | `meta.js entities.custody.create` |
| سجل العُهد — حذف | بمنح صريح بس | `meta.js entities.custody.del` |
| سجل العُهد — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| سجل العُهد — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| فواتير الإيجار — عرض | admin, executive, accountant, fin_mgr, operations | `meta.js entities.rent_bills.read · server.js:5236` |
| فواتير الإيجار — كتابة | admin, executive, accountant, operations, fin_mgr | `meta.js entities.rent_bills.create ∪ .update · server.js:5237` |
| فواتير الإيجار — إنشاء | admin, executive, accountant, operations | `meta.js entities.rent_bills.create` |
| فواتير الإيجار — حذف | بمنح صريح بس | `meta.js entities.rent_bills.del` |
| فواتير الإيجار — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| فواتير الإيجار — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| سداد الضرايب — عرض | admin, executive, accountant, fin_mgr | `meta.js entities.tax_payments.read · server.js:5236` |
| سداد الضرايب — كتابة | admin, fin_mgr | `meta.js entities.tax_payments.create ∪ .update · server.js:5237` |
| سداد الضرايب — إنشاء | admin, fin_mgr | `meta.js entities.tax_payments.create` |
| سداد الضرايب — حذف | بمنح صريح بس | `meta.js entities.tax_payments.del` |
| سداد الضرايب — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| سداد الضرايب — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| العجز — عرض | admin, executive, accountant, operations, sales | `meta.js entities.shortages.read · server.js:5236` |
| العجز — كتابة | admin, executive, accountant, operations, sales | `meta.js entities.shortages.create ∪ .update · server.js:5237` |
| العجز — إنشاء | admin, executive, accountant, operations, sales | `meta.js entities.shortages.create` |
| العجز — حذف | بمنح صريح بس | `meta.js entities.shortages.del` |
| العجز — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| العجز — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| النزاعات والحوادث — عرض | admin, executive, accountant, operations, sales | `meta.js entities.incidents.read · server.js:5236` |
| النزاعات والحوادث — كتابة | admin, executive, accountant, operations, sales | `meta.js entities.incidents.create ∪ .update · server.js:5237` |
| النزاعات والحوادث — إنشاء | admin, executive, accountant, operations, sales | `meta.js entities.incidents.create` |
| النزاعات والحوادث — حذف | بمنح صريح بس | `meta.js entities.incidents.del` |
| النزاعات والحوادث — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| النزاعات والحوادث — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| خطط النقل — عرض | privacy_officer, admin, executive, sales, operations, accountant, fin_mgr, data, followup, reports, office, infosec | `meta.js entities.transport_plans.read · server.js:5236` |
| خطط النقل — كتابة | admin, executive, sales | `meta.js entities.transport_plans.create ∪ .update · server.js:5237` |
| خطط النقل — إنشاء | admin, executive, sales | `meta.js entities.transport_plans.create` |
| خطط النقل — حذف | admin | `meta.js entities.transport_plans.del` |
| خطط النقل — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| خطط النقل — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| سجل نقل السائقين بين الموردين — عرض | admin, executive, data | `meta.js entities.driver_moves.read · server.js:5236` |
| سجل نقل السائقين بين الموردين — كتابة | بمنح صريح بس | `meta.js entities.driver_moves.create ∪ .update · server.js:5237` |
| سجل نقل السائقين بين الموردين — إنشاء | بمنح صريح بس | `meta.js entities.driver_moves.create` |
| سجل نقل السائقين بين الموردين — حذف | بمنح صريح بس | `meta.js entities.driver_moves.del` |
| سجل نقل السائقين بين الموردين — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| سجل نقل السائقين بين الموردين — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| الشركاء — عرض | admin, executive, fin_mgr, acc_mgr, accountant | `meta.js entities.partners.read · server.js:5236` |
| الشركاء — كتابة | admin, executive, fin_mgr | `meta.js entities.partners.create ∪ .update · server.js:5237` |
| الشركاء — إنشاء | admin, executive, fin_mgr | `meta.js entities.partners.create` |
| الشركاء — حذف | admin | `meta.js entities.partners.del` |
| الشركاء — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| الشركاء — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| حركة الحصص — عرض | admin, executive, fin_mgr, acc_mgr, accountant | `meta.js entities.partner_shares.read · server.js:5236` |
| حركة الحصص — كتابة | admin, executive, fin_mgr | `meta.js entities.partner_shares.create ∪ .update · server.js:5237` |
| حركة الحصص — إنشاء | admin, executive, fin_mgr | `meta.js entities.partner_shares.create` |
| حركة الحصص — حذف | بمنح صريح بس | `meta.js entities.partner_shares.del` |
| حركة الحصص — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| حركة الحصص — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| اجتماعات الشركاء وقراراتها — عرض | admin, executive, fin_mgr, acc_mgr, accountant | `meta.js entities.partner_meetings.read · server.js:5236` |
| اجتماعات الشركاء وقراراتها — كتابة | admin, executive, fin_mgr | `meta.js entities.partner_meetings.create ∪ .update · server.js:5237` |
| اجتماعات الشركاء وقراراتها — إنشاء | admin, executive, fin_mgr | `meta.js entities.partner_meetings.create` |
| اجتماعات الشركاء وقراراتها — حذف | admin | `meta.js entities.partner_meetings.del` |
| اجتماعات الشركاء وقراراتها — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| اجتماعات الشركاء وقراراتها — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| توزيع أرباح الشركاء — عرض | admin, executive, fin_mgr, acc_mgr, accountant | `meta.js entities.partner_distributions.read · server.js:5236` |
| توزيع أرباح الشركاء — كتابة | بمنح صريح بس | `meta.js entities.partner_distributions.create ∪ .update · server.js:5237` |
| توزيع أرباح الشركاء — إنشاء | بمنح صريح بس | `meta.js entities.partner_distributions.create` |
| توزيع أرباح الشركاء — حذف | بمنح صريح بس | `meta.js entities.partner_distributions.del` |
| توزيع أرباح الشركاء — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| توزيع أرباح الشركاء — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| سحب أرباح الشركاء — عرض | admin, executive, fin_mgr, acc_mgr, accountant | `meta.js entities.partner_withdrawals.read · server.js:5236` |
| سحب أرباح الشركاء — كتابة | admin, executive, fin_mgr | `meta.js entities.partner_withdrawals.create ∪ .update · server.js:5237` |
| سحب أرباح الشركاء — إنشاء | admin, executive, fin_mgr | `meta.js entities.partner_withdrawals.create` |
| سحب أرباح الشركاء — حذف | admin | `meta.js entities.partner_withdrawals.del` |
| سحب أرباح الشركاء — تعديل | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |
| سحب أرباح الشركاء — اعتماد | بمنح صريح بس | `perms.js can() — المالك/الأدمن/منحة صريحة · بدون قايمة أدوار` |

## أقسام IT

| الصلاحية | الأدوار | المصدر |
|---|---|---|
| IT — النسخ الاحتياطي | admin | `itperms.js SECTIONS + OWNER_ONLY · has()` |
| IT — سجل النشاط | admin | `itperms.js SECTIONS + OWNER_ONLY · has()` |
| IT — الاستيراد | admin | `itperms.js SECTIONS + OWNER_ONLY · has()` |
| IT — بيانات العرض | admin | `itperms.js SECTIONS + OWNER_ONLY · has()` |
| IT — الإعدادات | admin | `itperms.js SECTIONS + OWNER_ONLY · has()` |
| IT — البريد | بمنح صريح بس | `itperms.js SECTIONS + OWNER_ONLY · has()` |
| IT — سجل العيوب | admin | `itperms.js SECTIONS + OWNER_ONLY · has()` |
| IT — فحص الصحة | admin | `itperms.js SECTIONS + OWNER_ONLY · has()` |

## الصلاحيات المالية

| الصلاحية | الأدوار | المصدر |
|---|---|---|
| مالية — paylink | admin, executive, accountant, fin_mgr | `finpermit.js roleAllowed + permitRow + TOTP · check()` |
| مالية — installments | admin, executive, accountant, fin_mgr | `finpermit.js roleAllowed + permitRow + TOTP · check()` |
| مالية — custody | admin, executive, accountant, fin_mgr | `finpermit.js roleAllowed + permitRow + TOTP · check()` |
| مالية — credit | admin, executive, accountant, fin_mgr | `finpermit.js roleAllowed + permitRow + TOTP · check()` |
| مالية — cheques | admin, executive, accountant, fin_mgr | `finpermit.js roleAllowed + permitRow + TOTP · check()` |
| مالية — payments | admin, executive, accountant, fin_mgr | `finpermit.js roleAllowed + permitRow + TOTP · check()` |
| مالية — كل الصلاحيات | admin, executive, accountant, fin_mgr | `finpermit.js ALL · check()` |

## صلاحيات الطرف (تطبيق الشريك والبوابة)

| الصلاحية | الأدوار | المصدر |
|---|---|---|
| رؤية تليفون السائق أثناء الرحلة | client, owner, agent, broker | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| رؤية موقع الشاحنة على الخريطة أثناء الرحلة | client, owner, supplier, agent, broker, driver | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| طلب نقل جديد | client, owner, supplier, agent, broker | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| الموافقة على السيارة المرشّحة أو رفضها | client | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| إضافة شاحنات وسائقين | owner, supplier, agent | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| الرد على طلبات عروض الأسعار | supplier, agent, broker | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| اختيار عرض السعر على الطلب (قبول أو رفض) | client, agent, broker | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| محفظة الوقود: تسجيل الشحن ورؤية رصيد المحفظة | owner, supplier, agent | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| يوافق على الشحنة (بدء الرحلة) | owner, supplier, agent | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| محاسب: يسجل قيود ومصروفات ودفعات صيانة ويشوف الحسابات | owner, supplier, agent | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| مراجع: يقرا كل الماليات من غير أي كتابة | owner, supplier, agent | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| رؤية الحسابات والأسعار | client, owner, supplier, agent, broker | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| عميل موثوق: يقدر يطلب آجل أو قسط | client | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |
| شخص مفوَّض: يضيف موظفي مؤسسته ويحدد صلاحياتهم | owner, agent | `partyroles.js MATRIX + ACCOUNT_LEVEL + permsFor() · portal.js PERM_LABELS` |

## أدوار الفريق

| الصلاحية | الأدوار | المصدر |
|---|---|---|
| مسؤول المتابعة — followups | followup | `teamroles.js DEFS.followup.screens` |
| مسؤول المتابعة — clients | followup | `teamroles.js DEFS.followup.screens` |
| مسؤول المتابعة — leads | followup | `teamroles.js DEFS.followup.screens` |
| مسؤول المتابعة — تقرير مجدول | followup | `teamroles.js DEFS.followup.at` |
| مسؤول التقارير — reports | reports | `teamroles.js DEFS.reports.screens` |
| مسؤول التقارير — tasks | reports | `teamroles.js DEFS.reports.screens` |
| مسؤول التقارير — operations | reports | `teamroles.js DEFS.reports.screens` |
| مسؤول التقارير — تقرير مجدول | reports | `teamroles.js DEFS.reports.at` |
| مساعدة المكتب — tasks | office | `teamroles.js DEFS.office.screens` |
| مساعدة المكتب — docs | office | `teamroles.js DEFS.office.screens` |
| مساعدة المكتب — notes | office | `teamroles.js DEFS.office.screens` |
| مساعدة المكتب — تقرير مجدول | office | `teamroles.js DEFS.office.at` |
| مديرة أمن المعلومات — audit | infosec | `teamroles.js DEFS.infosec.screens` |
| مديرة أمن المعلومات — sessions | infosec | `teamroles.js DEFS.infosec.screens` |
| مديرة أمن المعلومات — devices | infosec | `teamroles.js DEFS.infosec.screens` |
| مديرة أمن المعلومات — security | infosec | `teamroles.js DEFS.infosec.screens` |
| مديرة أمن المعلومات — تقرير مجدول | infosec | `teamroles.js DEFS.infosec.at` |

## أدوار المورد والتاجر

| الصلاحية | الأدوار | المصدر |
|---|---|---|
| مزود — quote | admin, executive, data, supplier | `vendorroles.js ROLES.supplier.perms` |
| مزود — fleet | admin, executive, data, supplier | `vendorroles.js ROLES.supplier.perms` |
| مزود — fuel_wallet | admin, executive, data, supplier | `vendorroles.js ROLES.supplier.perms` |
| مزود — map | admin, executive, data, supplier | `vendorroles.js ROLES.supplier.perms` |
| مزود — doc_requests | admin, executive, data, supplier | `vendorroles.js ROLES.supplier.perms` |
| مزود — orders | admin, executive, data, supplier | `vendorroles.js ROLES.supplier.perms` |
| مزود — invoices | admin, executive, data, supplier | `vendorroles.js ROLES.supplier.perms` |
| تاجر — catalog | admin, executive, data, merchant | `vendorroles.js ROLES.merchant.perms` |
| تاجر — orders | admin, executive, data, merchant | `vendorroles.js ROLES.merchant.perms` |
| تاجر — invoices | admin, executive, data, merchant | `vendorroles.js ROLES.merchant.perms` |
| تاجر — map | admin, executive, data, merchant | `vendorroles.js ROLES.merchant.perms` |
| تاجر — stock | admin, executive, data, merchant | `vendorroles.js ROLES.merchant.perms` |

## سقوف التعويضات

| الصلاحية | الأدوار | المصدر |
|---|---|---|
| سقوف التعويضات — تعديل | admin, executive | `compcaps.js ROLES` |

## قوائم الأدوار المالية

| الصلاحية | الأدوار | المصدر |
|---|---|---|
| مالية — اعتماد فلوس | admin, acc_mgr, fin_mgr | `permissions.js MONEY_LISTS (كانت moneyroles.js APPROVE)` |
| مالية — قراءة الماليات | admin, acc_mgr, fin_mgr, executive | `permissions.js MONEY_LISTS (كانت moneyroles.js READ)` |
| مالية — سلطة التسعير والخصومات | admin, fin_mgr | `permissions.js MONEY_LISTS (كانت moneyroles.js PRICING)` |
| مالية — رؤية كل الماليات | admin, executive, accountant, fin_mgr | `permissions.js MONEY_LISTS (كانت moneyroles.js FINANCE)` |
| مالية — اعتماد تحويل | admin, executive, accountant, acc_mgr | `permissions.js MONEY_LISTS (كانت moneyroles.js TRANSFER_APPROVE)` |
| مالية — رؤية التحويلات | admin, executive, accountant, acc_mgr, operations, ops_mgr | `permissions.js MONEY_LISTS (كانت moneyroles.js TRANSFER_SEE)` |
| مالية — قناة دفع | admin, executive, accountant, acc_mgr, sales_mgr | `permissions.js MONEY_LISTS (كانت moneyroles.js PAY_CHANNEL)` |

## بوابات إدارية

| الصلاحية | الأدوار | المصدر |
|---|---|---|
| إدارة — إدارة منح الصلاحيات (caps) | بمنح صريح بس | `caps.js route — المالك وحده` |
| إدارة — منح وسحب صلاحيات الشاشات | بمنح صريح بس | `perms.js grant/revoke — المالك وحده` |
| إدارة — حفظ إعدادات النظام | بمنح صريح بس | `server.js PUT /settings` |
| إدارة — حد الائتمان وأيام السماح | بمنح صريح بس | `server.js:723` |
| إدارة — وعاء الضريبة على النقلة | بمنح صريح بس | `server.js:813` |
| إدارة — تغيير تصنيف مورد عليه حركات مالية | بمنح صريح بس | `server.js:946` |
| إدارة — تعديل نقلة مقفلة ماليًا | بمنح صريح بس | `server.js:1140` |
| إدارة — بدء الرحلة وتحريكها للسائق | بمنح صريح بس | `server.js:1151` |
| إدارة — تصدير سجل التدقيق | بمنح صريح بس | `server.js audit-export` |
| إدارة — النسخة الداخلية من دليل الصلاحيات | بمنح صريح بس | `permdocs.js route` |
| إدارة — إدارة أدوار حسابات الموردين والتجار | بمنح صريح بس | `vendorroles.js STAFF` |
