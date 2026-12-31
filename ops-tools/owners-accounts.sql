-- ============================================================================
-- owners-accounts.sql — قراءة فقط. ممنوع أي كتابة.
-- سؤال محمد: الـ٢٣ صاحب عربية عندهم حسابات مسجلة في النظام ولا لأ؟
-- تعريف «عنده حساب» في الكود: صف في users بـ role='portal' و active=1 و party = كود المالك
--   (notify.js:461 — notify.party(code) بيدوّر بالظبط على الشرط ده، ولو رجع [] مفيش إشعار جوه النظام).
-- ============================================================================

-- ١) الأرقام الكلية
WITH owners AS (
  SELECT DISTINCT p.code FROM parties p
  WHERE p.type IN ('مالك فرد', 'مالك سيارة', 'مالك')
  UNION
  SELECT DISTINCT TRIM(t.owner1) FROM trucks t WHERE COALESCE(TRIM(t.owner1),'') <> ''
  UNION
  SELECT DISTINCT TRIM(t.owner2) FROM trucks t WHERE COALESCE(TRIM(t.owner2),'') <> ''
)
SELECT (SELECT COUNT(*) FROM owners) AS owners_total,
       (SELECT COUNT(*) FROM owners o WHERE EXISTS (SELECT 1 FROM users u WHERE u.role='portal' AND u.active=1 AND u.party=o.code)) AS with_account,
       (SELECT COUNT(*) FROM owners o WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.role='portal' AND u.active=1 AND u.party=o.code)) AS without_account;

-- ٢) التفصيل: كل مالك — عنده حساب؟ عنده عربيات؟ رخصته منتهية؟ وثايقه ناقصة؟
WITH owners AS (
  SELECT DISTINCT p.code FROM parties p WHERE p.type IN ('مالك فرد','مالك سيارة','مالك')
  UNION SELECT DISTINCT TRIM(t.owner1) FROM trucks t WHERE COALESCE(TRIM(t.owner1),'')<>''
  UNION SELECT DISTINCT TRIM(t.owner2) FROM trucks t WHERE COALESCE(TRIM(t.owner2),'')<>''
)
SELECT o.code AS owner_code,
       COALESCE(p.name, '<بدون اسم>') AS owner_name,
       COALESCE(p.type, '<بدون صف طرف>') AS party_type,
       CASE WHEN EXISTS (SELECT 1 FROM users u WHERE u.role='portal' AND u.active=1 AND u.party=o.code) THEN 'نعم' ELSE 'لا' END AS has_account,
       (SELECT COUNT(*) FROM users u WHERE u.role='portal' AND u.party=o.code) AS portal_users,
       (SELECT COUNT(*) FROM trucks t WHERE COALESCE(TRIM(t.owner1),'')=o.code OR COALESCE(TRIM(t.owner2),'')=o.code) AS trucks,
       (SELECT COUNT(*) FROM trucks t WHERE (COALESCE(TRIM(t.owner1),'')=o.code OR COALESCE(TRIM(t.owner2),'')=o.code) AND COALESCE(t.license_exp,'') <> '' AND t.license_exp < date('now')) AS expired_licences,
       COALESCE(p.phone,'') AS phone
FROM owners o LEFT JOIN parties p ON p.code = o.code
ORDER BY has_account DESC, trucks DESC;

-- ٣) المالكين اللي من غير حساب — دول اللي محتاجين واتساب/رسايل
WITH owners AS (
  SELECT DISTINCT p.code FROM parties p WHERE p.type IN ('مالك فرد','مالك سيارة','مالك')
  UNION SELECT DISTINCT TRIM(t.owner1) FROM trucks t WHERE COALESCE(TRIM(t.owner1),'')<>''
  UNION SELECT DISTINCT TRIM(t.owner2) FROM trucks t WHERE COALESCE(TRIM(t.owner2),'')<>''
)
SELECT o.code, COALESCE(p.name,'<بدون اسم>') AS name, COALESCE(p.phone,'<بدون موبايل>') AS phone,
       (SELECT COUNT(*) FROM trucks t WHERE COALESCE(TRIM(t.owner1),'')=o.code OR COALESCE(TRIM(t.owner2),'')=o.code) AS trucks
FROM owners o LEFT JOIN parties p ON p.code=o.code
WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.role='portal' AND u.active=1 AND u.party=o.code)
ORDER BY trucks DESC;
