# schema/proposed — ملفات مستنية قرار ونافذة

مفيش كيت بيلقط حاجة من هنا. كل ملف هنا مكتوب ومتجرّب على نسخة، **وما اتشغّلش على أي بيئة**.

## ✅ اتنفّذ على برود — 2026-12-17 04:54 القاهرة (محمد)

- الملف اللي اتشغّل: `2026-12-17-record-insurance-driverphoto-applied.sql` بـmd5 `03929644720f527bce15702780ccd459` (commit `3fa5328`).
- النتيجة: صفين في `schema_migrations`:
  - `2026-12-16-auth_tokens-columns | already-applied | 2026-12-17T02:54:07Z` — **اتسجّل بس، الترحيل نفسه ما اتنفّذش** (العمودين كانوا موجودين).
  - `2026-12-17-trucks-insurance-driverphoto | already-applied | 2026-12-17T00:50:00Z` — صف برود القديم، ما اتغيرش بالحرف.
- `action_log` مكتمل: #2788 إنشاء الجدول · #2789 تسجيل صف التأمين · #2793 تسجيل التوكنات. الشكل ما اتغيرش، `integrity_check = ok`.
- **مفيش rollback** — قرار محمد: الحالة على برود صح كما هي.
- النسخة الحالية من الملف بعد كده = نفس السلوك + طباعة «موجود بالفعل» لكل صف موجود. تشغيلها تاني على برود ما بيغيّرش حاجة.

## 2026-12-17 · تسجيل already-applied في `schema_migrations` الموجود على برود

الجدول اتعمل على برود بإيد 17-12 وفيه صف للترحيل اليدوي. الملف **ما بينشئوش ولا بيغيّر شكله**؛ بيضيف الصف الناقص بالاسم بس.
الشروط كلها **جوه الملف نفسه** (رأسه + حراس G1–G4 + `.bail on` أول سطر). التنفيذ على برود: محمد، في نافذته.

| خطوة | الأمر | لازم يطلع |
|---|---|---|
| ١ نسخة احتياطية | `sqlite3 <app.db> ".backup '<app.db>.bak-rec-$(date +%Y%m%d-%H%M%S)'"` ثم `sqlite3 <bak> 'PRAGMA integrity_check'` | `ok` |
| ٢ قراءة قبل | `sqlite3 -readonly <app.db> '.schema schema_migrations' 'SELECT * FROM schema_migrations;'` | تتبعت قبل التشغيل |
| ٣ التشغيل | `sqlite3 -bail <app.db> < schema/proposed/2026-12-17-record-insurance-driverphoto-applied.sql` | rc=0. وقوف = `CHECK constraint failed: G<n>_…` ومفيش تغيير |
| ٤ التحقق | `SELECT name,status,note FROM schema_migrations ORDER BY name;` و`SELECT action,entity_id FROM action_log WHERE action LIKE 'schema.%' ORDER BY id;` | صف auth_tokens جديد (note `[rec-20261217]`) + صف action_log ليه |
| ٥ الرجوع | `sqlite3 -bail <app.db> < schema/proposed/2026-12-17-record-insurance-driverphoto-ROLLBACK.sql` | صفوف `[rec-20261217]` اتشالت، الجدول وصفّكم باقيين، صف `schema.rollback` لكل صف |

**⚠️ `schema/migrations/2026-12-16-auth_tokens-columns.sql` ما يتشغّلش على برود**: العمودين موجودين (قراءتكم الحية)، فهيقف بـ`duplicate column name`. بيتسجل already-applied بالملف ده بدل التنفيذ.
