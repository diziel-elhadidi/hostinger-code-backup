# schema/proposed — ملفات مستنية قرار ونافذة

مفيش كيت بيلقط حاجة من هنا. كل ملف هنا مكتوب ومتجرّب على نسخة، **وما اتشغّلش على أي بيئة**.

## 2026-12-17 · إنشاء `schema_migrations` + تسجيل already-applied

موافقة محمد (2026-12-17 04:46 القاهرة): الإنشاء على برود بالشروط دي. التنفيذ في نافذة عندهم، مش من هنا.

| # | الشرط | الأمر | لازم يطلع |
|---|---|---|---|
| ١ | نسخة احتياطية قبل أي حاجة | `sqlite3 <app.db> ".backup '<app.db>.bak-schema-migrations-$(date +%Y%m%d-%H%M%S)'"` ثم `sqlite3 <bak> 'PRAGMA integrity_check'` | `ok` |
| ٢ | فحص (١) قبل التشغيل | `sqlite3 -readonly <app.db> < schema/checks/2026-12-17-trucks-insurance-driverphoto.sql` | `3` في أول سطر. **أقل من ٣ = وقّف.** |
| ٣ | معاملة واحدة | `sqlite3 -bail <app.db> < schema/proposed/2026-12-17-record-insurance-driverphoto-applied.sql` (الملف كله `BEGIN … COMMIT`) | مفيش خرج، rc=0 |
| ٤ | صفوف action_log | `SELECT action, entity_id FROM action_log WHERE action LIKE 'schema.%' ORDER BY id;` | `schema.create_table / schema_migrations` و`schema.migration.record / 2026-12-17-trucks-insurance-driverphoto` (+ صف `auth_tokens` لو العمودين موجودين) |
| ٥ | الجدول | `SELECT name, status FROM schema_migrations;` | `2026-12-17-trucks-insurance-driverphoto already-applied` (+ `2026-12-16-auth_tokens-columns` لو موجودين) |
| ٦ | الرجوع لو حاجة طلعت غلط | `sqlite3 -bail <app.db> < schema/proposed/2026-12-17-record-insurance-driverphoto-ROLLBACK.sql` | `schema_migrations` مش موجود، وصف `schema.rollback` في action_log |

- **`-bail` إلزامي**: من غيره sqlite3 بيكمّل بعد أي خطأ، و`COMMIT` في الآخر بيثبّت نص التغيير. بيه: أول خطأ يقف والمعاملة ما بتتثبتش.
- التشغيل مرتين: مفيش صفوف مكررة (متجرّب). الرجوع مرتين: آمن (متجرّب).
- الرجوع ما بيمسحش من action_log (append-only)؛ بيسيب صف تعويضي.
- بعد التشغيل الناجح: `schema_migrations` يتضاف للقطة برود، و**أي ترحيل جديد بعد كده لازم يسيب صف فيه** (قرار محمد 17-12).
