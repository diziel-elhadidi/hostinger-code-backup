# تشغيل تثبيت سياسة الخصوصية على برود — بالترتيب

**كل الأوامر من جذر الشجرة.** الافتراضي في كل خطوة قراءة أو مسودة، والنشر فلاج صريح لوحده.

## ١ · اقرا الحالة (قراءة بس، ما بيكتبش)
```
node scripts/seed-legal-privacy.js .
```
بيقوله فيه كام نسخة، أنهي منشورة، وحجم كل واحدة. لو مفيش أي نسخة، ده المتوقع أول مرة.

## ٢ · اعمل المسودة
```
node scripts/seed-legal-privacy.js . --draft
```
بيعمل صف واحد في `legal_docs`: `kind='privacy'` · `audience='all'` · `required=1` · `status='draft'` · النسخة = أعلى نسخة موجودة + ١ (يعني **١** لو مفيش حاجة قبلها) · النص من `legal/privacy-policy.md`.
**ما بينشرش، وما بيلمسش المنشور القديم، وما بيكررش** لو المسودة بنفس النص موجودة.

## ٣ · أكّد التطابق قبل النشر
```
node scripts/verify-legal-privacy.js .
```
هيرفض على الفحص ١ و٢ لأنه لسه مسودة — **ده المتوقع**. المهم هنا الفحص **٣**: «نص المسودة مطابق للملف». لو ٣ PASS يبقى النص اللي هينشر هو بالظبط المستخرج من الصفحة.

## ٤ · انشر
```
node scripts/seed-legal-privacy.js . --publish
```

## ٥ · تحقق بعد النشر
```
node scripts/verify-legal-privacy.js . --url https://diziel.app
```
لازم الخمسة PASS: نسخة منشورة واحدة · بتاريخ نفاذ وإجبارية · النص مطابق · الصفحة ما اتلمستش · `/legal/privacy` بيرجّع النص و`/privacy` بترجع 200.

---

## `--publish` بيعمل إيه بالظبط في الداتابيز

جوه معاملة واحدة (`D.tx`):
1. `UPDATE legal_docs SET status='superseded' WHERE kind='privacy' AND audience='all' AND status='published'` — أي نسخة منشورة قديمة بتتحول «نسخة قديمة» (مش بتتمسح).
2. `UPDATE legal_docs SET status='published', published_at=<الوقت الحالي UTC> WHERE id=<آخر مسودة>` — المسودة تبقى المنشورة، وتاريخ النفاذ = وقت التنفيذ.
3. سطر في `audit`: `legal_publish` على `legal_docs/<id>` بالنسخة والنسخ اللي اتحولت لقديمة.

**اللي مش بيعمله:** ما بيلمسش `public/privacy.html` · ما بيمسحش أي نص قديم · ما بيبعتش إشعارات · ما بيسجلش قبول لحد. القبول بيتسجل بعد كده لما المستخدم يدخل، لأن النص `required=1` فبيظهرله في `pendingFor` ويقبل عليه.

**الرجوع:** لو النشر اتحط غلط — `UPDATE legal_docs SET status='draft' WHERE id=<id>` و`UPDATE legal_docs SET status='published' WHERE id=<القديم>`. النسخ القديمة موجودة بنصها، مفيش فقدان.
