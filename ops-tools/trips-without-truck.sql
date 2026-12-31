-- ============================================================================
-- trips-without-truck.sql — قراءة فقط (SELECT بس). ممنوع أي كتابة.
-- سؤال محمد: النقلات اللي اتعملت من غير عربية — بتتسجل على مين من العملاء؟
-- العميل مش مخزّن على النقلة: operations.client حقل محسوب من العرض (compute.js:310)،
-- فالسؤال الحقيقي = النقلة مربوطة بعرض؟ والعرض على أي عميل؟
-- ============================================================================

-- ١) كل نقلة من غير عربية: الكود · العميل · التاريخ · الحالة · مين أنشأها
SELECT o.code                AS trip,
       COALESCE(NULLIF(TRIM(f.client), ''), '<بدون عرض/عميل>') AS client_code,
       COALESCE(p.name, '<بدون اسم>') AS client_name,
       o.created_at          AS created_at,
       COALESCE(o.status, '') AS status,
       COALESCE(o.created_by, '<بدون>') AS created_by,
       COALESCE(o.offer, '<بدون عرض>') AS offer,
       COALESCE(o.source, '') AS source
FROM operations o
LEFT JOIN offers f ON f.code = o.offer
LEFT JOIN parties p ON p.code = f.client
WHERE COALESCE(TRIM(o.truck), '') = ''
ORDER BY o.created_at DESC;

-- ٢) مجموعة على العميل
SELECT COALESCE(NULLIF(TRIM(f.client), ''), '<بدون عرض/عميل>') AS client_code,
       COALESCE(MAX(p.name), '<بدون اسم>') AS client_name,
       COUNT(*) AS trips
FROM operations o
LEFT JOIN offers f ON f.code = o.offer
LEFT JOIN parties p ON p.code = f.client
WHERE COALESCE(TRIM(o.truck), '') = ''
GROUP BY 1
ORDER BY trips DESC;

-- ٣) مين أنشأها
SELECT COALESCE(o.created_by, '<بدون>') AS created_by, COUNT(*) AS trips
FROM operations o
WHERE COALESCE(TRIM(o.truck), '') = ''
GROUP BY 1 ORDER BY trips DESC;

-- ٤) الأرقام الكلية (نسبة اللي من غير عربية من إجمالي النقلات)
SELECT (SELECT COUNT(*) FROM operations) AS all_trips,
       (SELECT COUNT(*) FROM operations WHERE COALESCE(TRIM(truck), '') = '') AS no_truck,
       (SELECT COUNT(*) FROM operations WHERE COALESCE(TRIM(offer), '') = '') AS no_offer,
       (SELECT COUNT(*) FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE COALESCE(TRIM(o.truck),'')='' AND COALESCE(TRIM(f.client),'')='') AS no_truck_and_no_client;

-- ٥) نفس السؤال للنقلات اللي حالتها «طلب» (حالة مش من الست المعتمدة)
SELECT o.code, COALESCE(o.created_by,'<بدون>') AS created_by, COALESCE(o.offer,'<بدون عرض>') AS offer, o.created_at
FROM operations o WHERE TRIM(COALESCE(o.status,'')) = 'طلب' ORDER BY o.created_at DESC;
