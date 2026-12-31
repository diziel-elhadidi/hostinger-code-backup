-- ============================================================================
-- trips-without-truck.sql — قراءة فقط (SELECT بس). ممنوع أي كتابة.
-- سؤال محمد: النقلات اللي اتعملت من غير عربية — على مين من العملاء؟ وفيها سواق؟ ومقطورة؟ وفلوس؟
-- ملاحظة: operations.client حقل محسوب من العرض (compute.js:310) — مش عمود. العميل = العرض.
-- ============================================================================

-- ١) كل نقلة من غير عربية: الكود · العميل · العربية · السواق · المقطورة · الحالة · الفلوس · مين أنشأ
SELECT o.code                                   AS trip,
       COALESCE(NULLIF(TRIM(f.client), ''), '<بدون عرض/عميل>') AS client_code,
       COALESCE(p.name, '<بدون اسم>')           AS client_name,
       COALESCE(NULLIF(TRIM(o.truck), ''), 'لا') AS truck,
       COALESCE(NULLIF(TRIM(o.driver), ''), 'لا') AS driver_code,
       COALESCE(d.name, 'لا')                   AS driver_name,
       COALESCE(NULLIF(TRIM(o.trailer_plate), ''), NULLIF(TRIM(o.trailer_code), ''), 'لا') AS trailer,
       COALESCE(NULLIF(TRIM(o.status), ''), '<بدون حالة>') AS status,
       (SELECT COUNT(*) FROM invoices i WHERE i.op_code = o.code AND COALESCE(i.status,'') <> 'ملغاة') AS invoices,
       (SELECT COALESCE(SUM(bp.amount), 0) FROM bol_payments bp WHERE bp.operation = o.code AND COALESCE(bp.status,'') = 'مدفوعة') AS payments,
       (SELECT COUNT(*) FROM ledger l WHERE l.operation = o.code AND COALESCE(l.void,'') <> 'نعم') AS ledger_rows,
       COALESCE(o.created_by, '<بدون>')         AS created_by,
       COALESCE(o.created_at, '')               AS created_at,
       COALESCE(o.source, '')                   AS source
FROM operations o
LEFT JOIN offers f  ON f.code = o.offer
LEFT JOIN parties p ON p.code = f.client
LEFT JOIN drivers d ON d.code = o.driver
WHERE COALESCE(TRIM(o.truck), '') = ''
ORDER BY o.created_at DESC;

-- ٢) مجموعة على العميل
SELECT COALESCE(NULLIF(TRIM(f.client), ''), '<بدون عرض/عميل>') AS client_code,
       COALESCE(MAX(p.name), '<بدون اسم>') AS client_name,
       COUNT(*) AS trips,
       SUM(CASE WHEN COALESCE(TRIM(o.driver), '') = '' THEN 1 ELSE 0 END) AS no_driver
FROM operations o
LEFT JOIN offers f  ON f.code = o.offer
LEFT JOIN parties p ON p.code = f.client
WHERE COALESCE(TRIM(o.truck), '') = ''
GROUP BY 1 ORDER BY trips DESC;

-- ٣) الأخطر: من غير عربية **ومن غير سواق**
SELECT COUNT(*) AS no_truck_no_driver,
       SUM(CASE WHEN EXISTS (SELECT 1 FROM invoices i WHERE i.op_code = o.code AND COALESCE(i.status,'') <> 'ملغاة') THEN 1 ELSE 0 END) AS of_them_with_invoice,
       SUM(CASE WHEN EXISTS (SELECT 1 FROM bol_payments bp WHERE bp.operation = o.code) THEN 1 ELSE 0 END) AS of_them_with_payment
FROM operations o
WHERE COALESCE(TRIM(o.truck), '') = '' AND COALESCE(TRIM(o.driver), '') = '';

-- ٤) من غير عربية ومن غير سواق — الصفوف نفسها
SELECT o.code AS trip, COALESCE(o.status,'<بدون>') AS status,
       COALESCE(NULLIF(TRIM(f.client),''), '<بدون عرض/عميل>') AS client_code,
       (SELECT COUNT(*) FROM invoices i WHERE i.op_code=o.code AND COALESCE(i.status,'')<>'ملغاة') AS invoices,
       (SELECT COALESCE(SUM(bp.amount),0) FROM bol_payments bp WHERE bp.operation=o.code) AS payments,
       COALESCE(o.created_by,'<بدون>') AS created_by, COALESCE(o.created_at,'') AS created_at
FROM operations o LEFT JOIN offers f ON f.code = o.offer
WHERE COALESCE(TRIM(o.truck),'')='' AND COALESCE(TRIM(o.driver),'')=''
ORDER BY o.created_at DESC;

-- ٥) الأرقام الكلية
SELECT (SELECT COUNT(*) FROM operations) AS all_trips,
       (SELECT COUNT(*) FROM operations WHERE COALESCE(TRIM(truck),'')='') AS no_truck,
       (SELECT COUNT(*) FROM operations WHERE COALESCE(TRIM(offer),'')='') AS no_offer,
       (SELECT COUNT(*) FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE COALESCE(TRIM(o.truck),'')='' AND COALESCE(TRIM(f.client),'')='') AS no_truck_and_no_client,
       (SELECT COUNT(*) FROM operations WHERE TRIM(COALESCE(status,''))='طلب') AS status_talab;

-- ٦) مين أنشأها
SELECT COALESCE(o.created_by,'<بدون>') AS created_by, COALESCE(o.source,'') AS source, COUNT(*) AS trips
FROM operations o WHERE COALESCE(TRIM(o.truck),'')='' GROUP BY 1,2 ORDER BY trips DESC;
