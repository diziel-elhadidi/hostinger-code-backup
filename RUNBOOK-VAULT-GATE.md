# RUNBOOK — قفل الخزنة (Vault Gate)

آخر تحديث: 2026-12-10 · الملف ده بيتكلم عن قفل `/api/secrets/*` بتطبيق مصادقة (TOTP) + أكواد استرجاع.

## الملفات

| الملف | وظيفته |
|---|---|
| `vaultgate.js` | منطق القفل: تسجيل، تحقق، جلسات، أقفال، أكواد استرجاع |
| `totp.js` | توليد السر، الكود، الـQR، هاش أكواد الاسترجاع |
| `secretsui.js` | راوتس `/api/secrets/*` + بوابة الجلسة (15 دقيقة) |
| `public/secretsview.js` | واجهة الخزنة + شاشة التسجيل + شاشة الكود |
| `reset-vault-gate.js` | مخرج الطوارئ — **من SSH بس**، مفيش راوت ويب ليه |

الإعدادات المتخزنة في جدول `settings`: `vault_gate_secret` (مشفّر بـ`DIZIEL_SECRET_KEY`، صيغة `enc:v1:`)، `vault_gate_enabled`، `vault_gate_recovery` (SHA-256 لكل كود)، `vault_gate_laststep`، `vault_gate_enroll_until`.
الجداول: `vault_gate_sessions` (الجلسات)، `vault_gate_fails` (المحاولات الفاشلة)، `vault_gate_audit` (سجل: الوقت + المستخدم + IP + نوع العملية).

## الحالة

```bash
cd ~/domains/test.diziel.app/nodejs
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
DATA_DIR=~/domains/test.diziel.app/ops-data node reset-vault-gate.js --status
```

بيطلع `{"enrolled": true/false, "enroll_open": true/false}`.

## ١) تسجيل تطبيق مصادقة جديد (أول مرة أو بعد إعادة تعيين)

```bash
DATA_DIR=~/domains/test.diziel.app/ops-data node reset-vault-gate.js --open-enroll        # ١٥ دقيقة
DATA_DIR=~/domains/test.diziel.app/ops-data node reset-vault-gate.js --open-enroll 60     # ٦٠ دقيقة
```

- **التسجيل مقفول افتراضيًا** — حتى أول مرة. لازم نافذة من السيرفر الأول، وإلا `/gate/enroll` بيرجع ٤٠٣ «التسجيل مقفول» والشاشة بتقول «افتحه من السيرفر».
- افتح الخزنة من المتصفح → هتظهر شاشة QR + السر النصي.
- امسح الكود بالتطبيق، اكتب الكود، دوس تأكيد.
- بعد التأكيد: التسجيل **بيقفل نهائيًا**. أي محاولة تأكيد تانية بترجع «التسجيل مقفول».
- الأكواد العشرة بتظهر **مرة واحدة بس** — خزّنها بره السيرفر (ورقة/مدير كلمات سر). السيرفر بيحتفظ بالهاش بس، فمفيش طريقة تسترجعهم منه.

## ٢) إعادة تعيين طارئة (فقدان الموبايل والأكواد)

```bash
cd ~/domains/test.diziel.app/nodejs
export PATH=/opt/alt/alt-nodejs22/root/bin:$PATH
DATA_DIR=~/domains/test.diziel.app/ops-data node reset-vault-gate.js          # فصل القفل + مسح الجلسات والمحاولات (النافذة بتقفل)
DATA_DIR=~/domains/test.diziel.app/ops-data node reset-vault-gate.js --open-enroll   # وفتح نافذة تسجيل جديدة (١٥ دقيقة، أو حدد الدقايق)
```

بعد كده سجّل تطبيق جديد من المتصفح. الأسرار نفسها (`DZOPS_TOKEN` وغيره) مش بتتمسح — القفل بس.

## ٣) فك قفل مؤقت (٥ محاولات غلط = ١٥ دقيقة)

القفل بينفك لوحده بعد ١٥ دقيقة. لو محتاج فورًا:

```bash
DATA_DIR=~/domains/test.diziel.app/ops-data node -e "const D=require('/home/u203575446/domains/test.diziel.app/nodejs/db.js');D.db.prepare('delete from vault_gate_fails').run();console.log('اتفك')"
```

## ٤) قواعد ثابتة

- **مفيش راوت ويب لإعادة التعيين ولا لفتح التسجيل.** الطريق الوحيد SSH.
- **البوابة المش متسجّلة مش مفتوحة:** النافذة بتحترم وقتها في الحالتين، فلو النافذة قفلت مفيش حد (ولا أدمن) يقدر يسجّل لحد ما تفتحها من SSH.
- **دخول الكونسول مش متأثر.** القفل على `/api/secrets/*` بس؛ `server.js` متلمسش.
- **السر مش بيتكتب في أي رسالة أو لوج.** بيتخزن مشفّر، وبس.
- **الأكواد العشرة كل واحد يشتغل مرة واحدة.** الاستخدام بيتسجل في `vault_gate_audit`.
- **متعملش restart غير لما تحتاج** — `touch tmp/restart.txt`، وإثبات إنه اشتغل هو pid جديد في `ps`.

## ٥) تغيير مفتاح التشفير

لو `DIZIEL_SECRET_KEY` اتغيّر، السر المتخزن مش هيتفك → القفل بيقف شغال وكل المحاولات بترجع «كود غير صحيح». الحل: رجّع المفتاح القديم من نسخة `~/backups/keys/`، أو اعمل إعادة تعيين (بند ٢) وسجّل من جديد.
