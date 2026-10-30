# قائمة التحقق للرفع على السيرفر - Deployment Checklist

## ✅ مراجعة الدورة (Payment Cycle)

الدورة كاملة ومتكاملة ✅:
1. ✅ إنشاء رحلة
2. ✅ تطبيق كوبون (اختياري)
3. ✅ عرض السائق
4. ✅ قبول العرض → معاملة تُنشأ (reference_number)
5. ✅ بدء الدفع → payment_id يُحفظ
6. ✅ الدفع على QiCard
7. ✅ Webhook من QiCard → المعاملة تكتمل
8. ✅ Callback للعميل
9. ✅ بدء الرحلة
10. ✅ إتمام الرحلة

**الخلاصة:** الدورة كاملة ومتكاملة، لا يوجد شيء ناقص ✅

---

## 🚀 خطوات الرفع على السيرفر

### 1️⃣ إعداد قاعدة البيانات (Database Setup)

```bash
# على السيرفر
php artisan migrate
php artisan db:seed  # إذا كان لديك seeders
```

**التحقق:**
```sql
-- تأكد من وجود الجداول
SHOW TABLES LIKE 'transactions';
SHOW TABLES LIKE 'driver_wallets';
SHOW TABLES LIKE 'coupons';
```

---

### 2️⃣ إعداد متغيرات البيئة (Environment Variables)

**أضف في ملف `.env` على السيرفر:**

```env
# ========================================
# APPLICATION
# ========================================
APP_NAME=Jeeteak
APP_ENV=production
APP_DEBUG=false
APP_URL=https://your-domain.com

# ========================================
# DATABASE
# ========================================
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=your_database
DB_USERNAME=your_username
DB_PASSWORD=your_password

# ========================================
# PAYMENT CONFIGURATION
# ========================================
PLATFORM_FEE_PERCENTAGE=15
PLATFORM_FEE_FIXED=0
PAYMENT_CURRENCY=IQD
DEFAULT_PAYMENT_GATEWAY=qicard

# تاريخ إتمام التكامل (اختياري)
PAYMENT_INTEGRATION_COMPLETED_AT=2025-10-27T00:00:00Z

# ========================================
# QICARD PAYMENT GATEWAY - PRODUCTION
# ========================================
# ⚠️ مهم: استبدل هذه القيم ببيانات Production من QiCard

# Production URL (غير Sandbox)
QICARD_BASE_URL=https://api.qi.iq/api/v1

# بيانات Production (يجب الحصول عليها من QiCard)
QICARD_TERMINAL_ID=YOUR_PRODUCTION_TERMINAL_ID
QICARD_USERNAME=YOUR_PRODUCTION_USERNAME
QICARD_PASSWORD=YOUR_PRODUCTION_PASSWORD

# API Key (إذا كانت البوابة تستخدمه)
QICARD_API_KEY=

# Webhook Public Key (مهم جداً للأمان)
# ⚠️ يجب الحصول عليه من QiCard
QICARD_WEBHOOK_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA...
-----END PUBLIC KEY-----"

# Webhook Secret (إذا كان مطلوباً)
QICARD_WEBHOOK_SECRET=

# التحقق من توقيع Webhook (يجب أن يكون true في Production)
QICARD_VERIFY_WEBHOOK_SIGNATURE=true
```

**بعد تعديل `.env`:**
```bash
php artisan config:cache
php artisan route:cache
php artisan view:cache
```

---

### 3️⃣ إعداد Webhook URL في QiCard Dashboard

**⚠️ مهم جداً:** يجب إعداد Webhook URL في لوحة تحكم QiCard

**Webhook URL المطلوب:**
```
https://your-domain.com/api/v1/payments/webhook/qicard
```

**خطوات الإعداد:**
1. سجل دخول إلى لوحة تحكم QiCard
2. اذهب إلى Settings → Webhooks
3. أضف Webhook URL: `https://your-domain.com/api/v1/payments/webhook/qicard`
4. احفظ Webhook Public Key (ستحتاجه في `.env`)

---

### 4️⃣ التحقق من Callback URL

**Callback URL يتم إنشاؤه تلقائياً:**
```
https://your-domain.com/api/v1/payments/callback/{transaction_id}
```

**التحقق:**
- تأكد من أن `APP_URL` في `.env` صحيح
- تأكد من أن HTTPS مفعّل (QiCard يتطلب HTTPS)

---

### 5️⃣ إعداد SSL/HTTPS

**⚠️ مهم:** QiCard يتطلب HTTPS للـ Webhook و Callback

**التحقق:**
```bash
# تأكد من أن الموقع يعمل على HTTPS
curl -I https://your-domain.com/api/v1/payments/webhook/qicard
```

**إذا لم يكن HTTPS مفعّل:**
- استخدم Let's Encrypt
- أو استخدم Cloudflare
- أو استخدم SSL Certificate من مزود الاستضافة

---

### 6️⃣ اختبار الدورة الكاملة

#### أ) اختبار إنشاء معاملة:
```bash
POST https://your-domain.com/api/v1/payments/initiate
{
  "trip_id": 1,
  "payment_method": "credit_card",
  "payment_gateway": "qicard"
}
```

**التحقق:**
- ✅ Response يحتوي على `form_url`
- ✅ `payment_gateway_transaction_id` موجود في قاعدة البيانات

#### ب) اختبار Webhook (يدوياً):
```bash
POST https://your-domain.com/api/v1/payments/webhook/qicard
Content-Type: application/json
X-Signature: [signature from QiCard]

{
  "paymentId": "PAY-TEST-123",
  "requestId": "TXN-20250127-ABC12345",
  "status": "SUCCESS",
  "amount": 10000
}
```

**التحقق:**
- ✅ Webhook يتم استقباله بنجاح
- ✅ المعاملة تكتمل في قاعدة البيانات
- ✅ محفظة السائق تُحدث

#### ج) اختبار Callback:
```bash
GET https://your-domain.com/api/v1/payments/callback/100?status=SUCCESS&paymentId=PAY-TEST-123
```

**التحقق:**
- ✅ Callback يعمل بنجاح
- ✅ الحالة صحيحة

---

### 7️⃣ مراقبة السجلات (Logs)

**راقب السجلات بعد الرفع:**
```bash
tail -f storage/logs/laravel.log
```

**ابحث عن:**
- ✅ Webhook received successfully
- ✅ Transaction completed
- ❌ أي أخطاء في معالجة الدفع

---

### 8️⃣ إعداد Cron Jobs (إذا لزم الأمر)

**إذا كان لديك Polling للدفع:**
```bash
# في crontab
* * * * * cd /path-to-project && php artisan schedule:run >> /dev/null 2>&1
```

---

## ✅ Checklist النهائي

### قبل الرفع:
- [ ] قاعدة البيانات جاهزة
- [ ] Migrations تم تشغيلها
- [ ] `.env` تم إعداده ببيانات Production
- [ ] `APP_URL` صحيح
- [ ] HTTPS مفعّل

### بعد الرفع:
- [ ] Webhook URL تم إعداده في QiCard Dashboard
- [ ] Webhook Public Key تم إضافته في `.env`
- [ ] تم اختبار إنشاء معاملة
- [ ] تم اختبار Webhook
- [ ] تم اختبار Callback
- [ ] السجلات لا تحتوي على أخطاء
- [ ] تم اختبار دورة كاملة (من البداية للنهاية)

---

## 🔍 حل المشاكل الشائعة

### مشكلة 1: Webhook لا يصل

**الحل:**
1. تأكد من أن Webhook URL صحيح في QiCard Dashboard
2. تأكد من أن HTTPS مفعّل
3. تأكد من أن Firewall يسمح بطلبات POST من QiCard
4. راجع السجلات: `storage/logs/laravel.log`

### مشكلة 2: Webhook Signature Verification Fails

**الحل:**
```env
# للتطوير (مؤقتاً)
QICARD_VERIFY_WEBHOOK_SIGNATURE=false

# للإنتاج - تأكد من Public Key صحيح
QICARD_WEBHOOK_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----..."
```

### مشكلة 3: Callback لا يعمل

**الحل:**
1. تأكد من أن `APP_URL` صحيح في `.env`
2. تأكد من أن HTTPS مفعّل
3. راجع السجلات

### مشكلة 4: payment_id لا يُحفظ

**الحل:**
1. تأكد من أن QiCard API credentials صحيحة
2. راجع السجلات للتحقق من الأخطاء
3. تأكد من أن `payment_gateway_transaction_id` موجود في migration

---

## 📞 بيانات الاتصال

**للحصول على بيانات Production من QiCard:**
- Terminal ID
- Username & Password
- Webhook Public Key
- Production API URL

---

## 🎯 الخلاصة

### الدورة:
✅ **كاملة ومتكاملة** - لا يوجد شيء ناقص

### عند الرفع على السيرفر:
1. ✅ إعداد قاعدة البيانات
2. ✅ إعداد `.env` ببيانات Production
3. ✅ إعداد Webhook URL في QiCard Dashboard
4. ✅ التحقق من HTTPS
5. ✅ اختبار الدورة الكاملة
6. ✅ مراقبة السجلات

**مهم:** تأكد من الحصول على بيانات Production من QiCard قبل الرفع!

---

**آخر تحديث:** 2025-01-27


