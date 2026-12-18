# مواصفة توصيل بنود 338/339/340/341 — لوكيل النشر
المنطق كله في `sec2fa.js` (كوميت 47d0438، فرع security/2fa-341-20261218) ومختبر بـ`test/sec-338-341.test.js` → `~/.dz-security/verify-sec.sh` = YES (32 فحص).
المطلوب منك توصيل ٤ ملفات مش ملفاتي. **مفيش أي تغيير على برود مني.**

## ١) twofa.js — بند 341 + ٣٣٨
داخل `policy()`:
```
-  const mandatory = asList(S.twofa_mandatory_roles, DEFAULT_MANDATORY);
+  const SEC2 = require("./sec2fa");
+  const mandatory = SEC2.onlySensitive(asList(S.twofa_mandatory_roles, DEFAULT_MANDATORY));   // 341: الإجبار على الأدوار الحساسة بس
```
`enforcedRow` مش محتاج تعديل: سطر `if (sensitiveWrite(row.role)) return true;` الموجود بيدي 338 (إجباري فورًا، مفيش مهلة).
وفي نهاية بلوك الـschema (مرة واحدة عند الإقلاع، idempotent):
```
+  try { const n = require("./sec2fa").verifyLegacyEmails(D.db); if (n) D.audit("النظام", "email_verified_migrated", "users", String(n), { why: "بند 339" }); } catch (e) {}
```
(ده بيعلّم `email_verified=1` للحسابات اللي عندها دليل كود إيميل في التدقيق بس — على البرود: ٢ حسابات.)

## ٢) server.js — بند 339 (بوابة الإيميل غير المتحقق) وبند 340 (مفتاح الطوارئ)
الهانكس جاهزة في `patches/patch-338-339-340-341-login-security.patch` (نفس المجلد) — ٤ مواضع في server.js + `channels.js` + `public/app.js`.
تعديل واحد مطلوب فوقها: بوابة ٣٣٩ تستخدم `sec2fa.emailGate` بدل الشرط المكرر:
```
+  const _eg = require("./sec2fa").emailGate(u);
+  const _unverifiedEmail = _eg.reason === "email_unverified";
```
وبند ٣٤٠: التحقق من المدى يستخدم `require("./sec2fa").setBreakglass(raw)` و`breakglassActive(D.getSettings())` بدل حساب التواريخ المكرر.

## ٣) الاختبار بعد الدمج
```
node test/sec-338-341.test.js      # لازم يطبع: OK SEC-338-341 32 checks
~/.dz-security/verify-sec.sh       # لازم يطبع: YES
```

## ٤) تحقق بعد النشر (بالأوامر، مش بالقراءة)
1. `curl -s -o /dev/null -w "%{http_code}" https://dashboard.diziel.app/api/health` = 200.
2. دخول حساب موظف عادي (hr) بكلمة سر صح: **مش** بيتقفل على شاشة التفعيل.
3. دخول `accountant.esraa`: بيتقفل لحد التفعيل، ومفيش مهلة.
4. `sqlite3 app.db "SELECT username,email_verified FROM users WHERE email LIKE \"%@%\" AND role NOT IN (\"portal\",\"driver\",\"agent\")"` → dev.manager/accountant.esraa = 0 (متوقع)، elhadidi/review.staff مستثنيين من البوابة بالكود.
5. `otp_breakglass_until` بفترة ٧ ساعات → لازم يترفض برسالة.

## ٥) الرجوع
`git revert` للكوميت المدموج. مفيش أي تغيير في البيانات غير عمود `email_verified` (بيتزاد للأمام بس، ومفيش تصفير).
