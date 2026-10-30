# إعداد Twilio WhatsApp للاختبار - خطوات مفصلة

## 📋 الخطوات

### الخطوة 1: الحصول على Account SID و Auth Token من Twilio Console

1. **اذهب إلى Twilio Console:**
   - افتح [https://console.twilio.com/](https://console.twilio.com/)
   - سجل الدخول إلى حسابك

2. **من الصفحة الرئيسية (Dashboard):**
   - ستجد **Account SID** في أعلى الصفحة (مثل: `ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`)
   - **Auth Token** موجود أسفله (اضغط على "View" لإظهاره) (مثل: `xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`)
   - **انسخهما** - ستحتاجهما في الخطوة 3

### الخطوة 2: الانضمام إلى WhatsApp Sandbox

من الصورة التي أرسلتها:
- **رقم WhatsApp Sandbox:** `+1 415 523 8886`
- **كود الانضمام:** `join beautiful-receive`

**للانضمام (خطوات مفصلة):**

#### الطريقة الأولى: عبر WhatsApp على الهاتف (الأسهل)

1. **افتح WhatsApp على هاتفك** 📱
   - تأكد أن هاتفك متصل بالإنترنت

2. **أضف رقم Twilio كجهة اتصال جديدة:**
   - اضغط على أيقونة "المحادثات" أو "Chats" في الأسفل
   - اضغط على أيقونة "رسالة جديدة" (New Chat) في الزاوية اليمنى
   - اختر "جهة اتصال جديدة" أو "New Contact"
   - في حقل "الاسم" (Name): اكتب أي اسم مثل "Twilio" أو "Test"
   - في حقل "رقم الهاتف" (Phone): اكتب الرقم بالضبط: `+14155238886`
     - ⚠️ **مهم:** اكتب الرقم بدون مسافات: `+14155238886`
     - تأكد من وجود علامة `+` في البداية
   - احفظ الجهة (Save)

3. **أرسل الرسالة:**
   - ارجع إلى قائمة المحادثات
   - افتح المحادثة مع الرقم الذي أضفته (`+14155238886`)
   - اكتب بالضبط (بدون علامات تنصيص): `join beautiful-receive`
   - اضغط إرسال ✅

4. **انتظر رسالة التأكيد:**
   - ستصلك رسالة من Twilio بعد ثوانٍ قليلة مثل:
     - "You are now registered with Twilio WhatsApp Sandbox. Reply STOP to opt out."
     - أو: "تم تسجيلك بنجاح في Twilio WhatsApp Sandbox"
   - ✅ **تهانينا!** أنت الآن منضم إلى Sandbox

#### الطريقة الثانية: عبر QR Code (من صفحة Twilio)

إذا كان لديك QR Code من صفحة Twilio Console:
1. افتح WhatsApp على هاتفك
2. اضغط على "الإعدادات" (Settings) → "الأجهزة المرتبطة" (Linked Devices)
3. اضغط على "ربط جهاز" (Link a Device)
4. امسح QR Code من صفحة Twilio

**⚠️ مهم جداً:**
- يجب أن تنضم إلى Sandbox **قبل** إرسال OTP من التطبيق
- إذا لم تنضم، لن تستلم الرسائل
- هذه الخطوة **مرة واحدة فقط** - بعد الانضمام لن تحتاج لتكرارها

### الخطوة 3: إضافة المفاتيح في ملف .env

افتح ملف `.env` في مجلد المشروع وأضف المفاتيح التالية:

```env
# Twilio Configuration
TWILIO_ACCOUNT_SID=your_account_sid_here
TWILIO_AUTH_TOKEN=your_auth_token_here
TWILIO_FROM_NUMBER=+14155238886
TWILIO_USE_WHATSAPP=true
```

**ملاحظات:**
- استبدل `your_account_sid_here` بـ **Account SID** من الخطوة 1
- استبدل `your_auth_token_here` بـ **Auth Token** من الخطوة 1
- `TWILIO_FROM_NUMBER` هو رقم WhatsApp Sandbox: `+14155238886`
- `TWILIO_USE_WHATSAPP=true` لتفعيل إرسال WhatsApp (بدلاً من SMS)

**مثال:**

```env
TWILIO_ACCOUNT_SID=AC4260c13e74d17a4adb3921d1ff75563a
TWILIO_AUTH_TOKEN=29bcea80144b4e256470cd533e0f82cd
TWILIO_FROM_NUMBER=+14155238886
TWILIO_USE_WHATSAPP=true
```

### الخطوة 4: مسح Cache الإعدادات

بعد إضافة المفاتيح في `.env`، شغّل الأمر التالي:

```bash
php artisan config:clear
```

هذا يضمن أن Laravel يقرأ القيم الجديدة من `.env`.

### الخطوة 5: اختبار إرسال OTP

#### أ. اختبار باستخدام Postman أو أي أداة أخرى

**Endpoint:** `POST /api/v1/auth/send-otp`

**Headers:**
```
Content-Type: application/json
Accept: application/json
```

**Body:**
```json
{
  "phone": "01234567890"
}
```

**ملاحظة:** استبدل `01234567890` برقم هاتفك الشخصي (يجب أن يكون **مضافاً في WhatsApp Sandbox** من الخطوة 2).

#### ب. التحقق من النتيجة

1. **تحقق من Response:**
   ```json
   {
     "success": true,
     "message": "OTP sent successfully",
     "data": {
       "phone": "01234567890"
     }
   }
   ```

2. **تحقق من WhatsApp:**
   - افتح WhatsApp على هاتفك
   - يجب أن تستلم رسالة من رقم Twilio (`+1 415 523 8886`)
   - الرسالة تحتوي على رمز OTP مكون من 4 أرقام

#### ج. استخدام OTP

بعد استلام OTP، استخدمه للتحقق:

**Endpoint:** `POST /api/v1/auth/verify-otp`

**Body:**
```json
{
  "phone": "01234567890",
  "otp_code": "1234"
}
```

(استبدل `1234` برمز OTP الذي استلمته)

### الخطوة 6: التحقق من Logs (إذا لم يعمل)

إذا لم تستلم الرسالة، تحقق من ملف Logs:

```bash
tail -f storage/logs/laravel.log
```

أو في Windows PowerShell:
```powershell
Get-Content storage/logs/laravel.log -Tail 100 | Select-String -Pattern "Twilio|OTP|WhatsApp" -Context 2
```

**ابحث عن:**
- ✅ `OTP sent via Twilio` - يعني الإرسال نجح
- ❌ `Twilio credentials not configured` - يعني المفاتيح غير موجودة في `.env`
- ❌ `Failed to send OTP via Twilio` - يعني هناك مشكلة في الإرسال

---

## ⚠️ ملاحظات مهمة

1. **WhatsApp Sandbox محدود:**
   - يمكنك فقط إرسال رسائل إلى الأرقام التي انضمت إلى Sandbox
   - الرسائل تصل فقط إذا كان رقمك **مضافاً في Sandbox**

2. **تنسيق رقم الهاتف:**
   - النظام يحول تلقائياً الأرقام التي تبدأ بـ `0` إلى `+20` (مصر)
   - تأكد من أن رقمك في Sandbox بنفس التنسيق

3. **للإنتاج:**
   - ستحتاج إلى ترقية حساب Twilio من Trial إلى Paid
   - ستحتاج إلى رقم WhatsApp Business معتمد من Twilio
   - يمكنك الترقية من [Twilio Console](https://console.twilio.com/) → **Billing** → **Upgrade**

4. **للتبديل بين SMS و WhatsApp:**
   - ضع `TWILIO_USE_WHATSAPP=false` لإرسال SMS
   - ضع `TWILIO_USE_WHATSAPP=true` لإرسال WhatsApp
   - شغّل `php artisan config:clear` بعد التغيير

---

## 🔍 استكشاف الأخطاء

### المشكلة: "Twilio credentials not configured"
**الحل:**
- تأكد من إضافة جميع المفاتيح في `.env`
- شغّل `php artisan config:clear`
- تأكد من عدم وجود مسافات إضافية في `.env`

### المشكلة: "Failed to send OTP via Twilio"
**الحل:**
- تحقق من Twilio Console → **Logs** → **Debugger**
- تأكد من أن رقمك **منضم إلى WhatsApp Sandbox**
- تأكد من صحة Account SID و Auth Token

### المشكلة: لم أستلم الرسالة
**الحل:**
- تأكد من الانضمام إلى WhatsApp Sandbox (الخطوة 2)
- تحقق من Twilio Console → **Messaging** → **Logs**
- تأكد من أن رقمك مضاف في Sandbox

---

## ✅ Checklist

قبل الاختبار، تأكد من:

- [ ] لديك Account SID و Auth Token من Twilio Console
- [ ] انضممت إلى WhatsApp Sandbox (`join beautiful-receive`)
- [ ] أضفت المفاتيح في `.env`
- [ ] شغّلت `php artisan config:clear`
- [ ] رقمك الشخصي مضاف في WhatsApp Sandbox
- [ ] أرسلت طلب `POST /api/v1/auth/send-otp`
- [ ] استلمت OTP على WhatsApp
- [ ] اختبرت التحقق من OTP

---

## 📞 للمساعدة

إذا واجهت مشاكل:
1. تحقق من ملف `storage/logs/laravel.log`
2. تحقق من [Twilio Console → Logs → Debugger](https://console.twilio.com/us1/monitor/logs/debugger)
3. تأكد من اتباع جميع الخطوات بالترتيب

