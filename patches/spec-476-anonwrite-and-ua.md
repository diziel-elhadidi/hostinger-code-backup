# ⛔ موقوف — 2026-12-18 04:55Z (main): محمد أكد إن العميل `diziel-ai-staff/1` بتاعه، فحجب الـUA اتلغى. البند 476 بيكمّل بالـ`DZ_ACTOR` + قفل الدخول (IP+حساب) بس. القسم (١) تحت **مش هيتنفّذ**.

# مواصفة: قفل UA القديم + منع الكتابة المجهولة (main 2026-12-18 04:52Z)

## ١) 403 على `/api/login` للـUA `diziel-ai-staff/1` — server.js
داخل `apiInner` قبل أي معالجة لـ`p[0]==="login"` (وبعد قراءة الـbody بس قبل أي فحص كلمة سر):
```
const _ua = String(req.headers["user-agent"] || "");
if (/^diziel-ai-staff\/1\b/.test(_ua)) { try { D.audit("system", "login_blocked_old_client", "users", "", { ua: _ua.slice(0, 40) }); } catch (e) {} throw new HttpErr(403, "النسخة دي من التطبيق قديمة ومش مسموحة بالدخول. حدّث التطبيق."); }
```
- الـ403 على مسار الدخول بس — باقي الموقع زي ما هو.
- مفيش حجب IP (شبكة المالك على CGNAT).
- اختبار بعد النشر: `curl -s -o /dev/null -w "%{http_code}" -A "diziel-ai-staff/1" -X POST https://dashboard.diziel.app/api/login` = 403 · ونفس الطلب بـUA متصفح = 401/400 (مش 403).

## ٢) منع الكتابة المجهولة على قاعدة برود — db.js
الوضع الحالي: `ACTOR = process.env.DZ_ACTOR || ""`، ولو فاضي كل الصفوف بتتكتب باسم `system:sql`. آخر ٣ أيام: **1,691 صف مجهول**، منهم **9 حذف على `users`** و216 على `sessions` و1,368 على جداول الربط.
**المطلوب (منع، مش تحذير):**
```
- const ACTOR = (process.env.DZ_ACTOR || "").trim();
+ const ACTOR = (process.env.DZ_ACTOR || "").trim();
+ const ALLOW_ANON = process.env.DZ_ALLOW_ANON === "1";
+ function actorOf(){ if (ACTOR) return ACTOR; if (ALLOW_ANON) return "system:sql"; throw new Error("كتابة مرفوضة: العملية دي مش معرّفة نفسها. مرّر DZ_ACTOR=<اسم الأداة>."); }
```
وتستبدل كل استخدام بيرجّع `system:sql` بـ`actorOf()`.
**الترحيل قبل التشغيل:** كل سكربت/cron بيكتب لازم يتظبط فيه `DZ_ACTOR=<اسمه>`، وإلا هيفشل بصوت عالي (وده المطلوب). الخطوة الأولى: `grep -rl "app.db" ~/.dz-security/*.sh` وحصر اللي بيكتب فعلًا (مش بيقرا).
**التحقق:** بعد النشر، `SELECT count(*) FROM action_log WHERE username=system:sql AND at>=<وقت النشر>` = **0** خلال 24 ساعة.
