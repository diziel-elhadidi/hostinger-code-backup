-- ============================================================================
-- ٢٠٢٦-١٢-٢٢ · UJ-PERF-01 — فهارس الأداء (٣ فهارس، كل واحد بدليل استعلام)
--
-- المصدر: قياس حقيقي على كود `release` (5cb92cf4) وقاعدة فيها أحجام برود
-- (audit ١١٤٬٥٠٨ صف · price_log ٤٬١٢٤ · ledger ١٨٬٠٠٠).
-- كل فهرس هنا مستخدم فعليًا في EXPLAIN QUERY PLAN قبل/بعد، واللي الخطة ماستخدمتوش
-- اتشال (tasks_status_id و offers_deliver_by اتعملوا في التجربة واتمسحوا).
--
-- ⚠️ ملف جاهز للتنفيذ في نافذة نشر بقرار محمد. متنفذش على برود من غير قرار.
-- ============================================================================

-- ١) audit(action, id) — شاشة «السجل» و«اللوحة» بتسأل:
--    SELECT ... FROM audit WHERE action='login_fail' AND at>?        (كل فتح لوحة)
--    SELECT ... FROM audit WHERE action='login_fail' AND lower(code)=? AND at>=?
--    قبل: SCAN audit (١١٤٬٥٠٨ صف) ٣.٩٥ms  ·  بعد: SEARCH USING INDEX ٠.٠٠٦ms
CREATE INDEX IF NOT EXISTS audit_action_id ON audit(action, id DESC);

-- ٢) audit(user, id) — «آخر نشاط للمستخدم»:
--    SELECT at,action,entity,code FROM audit WHERE user=? ORDER BY id DESC LIMIT 1
--    قبل: SCAN · بعد: SEARCH USING INDEX audit_user_id (user=?)
CREATE INDEX IF NOT EXISTS audit_user_id ON audit(user, id DESC);

-- ٣) price_log(from_place, to_place) — تجميع خطوط الأسعار:
--    SELECT from_place,to_place,COUNT(*) FROM price_log GROUP BY from_place,to_place
--    قبل: SCAN + temp B-tree ١.١٢ms · بعد: SCAN USING COVERING INDEX ٠.٢٠ms
CREATE INDEX IF NOT EXISTS price_log_route ON price_log(from_place, to_place);

-- ٤) التحقق بعد التنفيذ:
--    PRAGMA integrity_check;            -- المتوقع: ok
--    EXPLAIN QUERY PLAN SELECT COUNT(*) FROM audit WHERE action='login_fail' AND at>'2026-12-01';
--      المتوقع: SEARCH audit USING INDEX audit_action_id (action=?)
--    EXPLAIN QUERY PLAN SELECT from_place,to_place,COUNT(*) FROM price_log GROUP BY from_place,to_place;
--      المتوقع: SCAN price_log USING COVERING INDEX price_log_route
--
-- ٥) الرجوع للخلف: DROP INDEX audit_action_id; DROP INDEX audit_user_id; DROP INDEX price_log_route;
--    (الفهارس مش بتغيّر أي بيانات — الرجوع آمن في أي وقت)
