# دليل متغيرات Environment Variables المطلوبة

## 📋 **المتغيرات المطلوبة في ملف `.env`**

### **1. متغيرات الدفع (Payment Gateway - QiCard)**

```env
# ========================================
# PAYMENT CONFIGURATION
# ========================================

# Platform Fee (رسوم المنصة)
PLATFORM_FEE_PERCENTAGE=15
PLATFORM_FEE_FIXED=0

# Payment Currency (عملة الدفع الافتراضية)
PAYMENT_CURRENCY=USD

# Default Payment Gateway (البوابة الافتراضية)
DEFAULT_PAYMENT_GATEWAY=qicard

# ========================================
# QICARD PAYMENT GATEWAY
# ========================================

# Base URL (رابط البوابة)
# Sandbox (للتطوير والاختبار):
QICARD_BASE_URL=https://uat-sandbox-3ds-api.qi.iq/api/v1

# Production (للإنتاج - بعد الحصول على بيانات الإنتاج):
# QICARD_BASE_URL=https://api.qi.iq/api/v1

# Terminal ID (معرف المحطة)
# ⚠️ يجب الحصول عليه من QiCard
QICARD_TERMINAL_ID=237984

# Username (اسم المستخدم)
# ⚠️ يجب الحصول عليه من QiCard
QICARD_USERNAME=paymentgatewaytest

# Password (كلمة المرور)
# ⚠️ يجب الحصول عليه من QiCard
QICARD_PASSWORD=WHaNFE5C3qlChqNbAzH4

# API Key (اختياري - إذا كانت البوابة تستخدم API Key)
# إذا كانت البوابة تستخدم Basic Auth، اتركه فارغاً
QICARD_API_KEY=

# Webhook Public Key (مفتاح التحقق من Webhook)
# ⚠️ مهم جداً للأمان - يجب الحصول عليه من QiCard
# الصيغة: -----BEGIN PUBLIC KEY-----...-----END PUBLIC KEY-----
QICARD_WEBHOOK_PUBLIC_KEY=

# Webhook Secret (اختياري - للمستقبل)
QICARD_WEBHOOK_SECRET=

# Verify Webhook Signature (التحقق من توقيع Webhook)
# true = مفعّل (موصى به للإنتاج)
# false = معطّل (للتطوير فقط)
QICARD_VERIFY_WEBHOOK_SIGNATURE=true
```

---

## 📝 **ملاحظات مهمة:**

### **1. بيانات Sandbox (للتطوير):**

```env
QICARD_BASE_URL=https://uat-sandbox-3ds-api.qi.iq/api/v1
QICARD_TERMINAL_ID=237984
QICARD_USERNAME=paymentgatewaytest
QICARD_PASSWORD=WHaNFE5C3qlChqNbAzH4
```

**بطاقة اختبار:**
- Card Number: `5213720304238582`
- CVV: `642`
- Expiry: `01/2032`

### **2. بيانات Production (للإنتاج):**

⚠️ **يجب الحصول على هذه البيانات من QiCard:**
- Terminal ID
- Username
- Password
- Webhook Public Key

```env
QICARD_BASE_URL=https://api.qi.iq/api/v1
QICARD_TERMINAL_ID=YOUR_PRODUCTION_TERMINAL_ID
QICARD_USERNAME=YOUR_PRODUCTION_USERNAME
QICARD_PASSWORD=YOUR_PRODUCTION_PASSWORD
QICARD_WEBHOOK_PUBLIC_KEY=-----BEGIN PUBLIC KEY-----...-----END PUBLIC KEY-----
QICARD_VERIFY_WEBHOOK_SIGNATURE=true
```

---

## 🔒 **الأمان:**

### **1. Webhook Public Key:**

```env
# مثال على Webhook Public Key:
QICARD_WEBHOOK_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA...
-----END PUBLIC KEY-----"
```

⚠️ **ملاحظة:** إذا كان الـ Key طويلاً، يمكنك وضعه في عدة أسطر:
```env
QICARD_WEBHOOK_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA...\n-----END PUBLIC KEY-----"
```

### **2. التحقق من التوقيع:**

```env
# للتطوير - يمكن تعطيله للاختبار
QICARD_VERIFY_WEBHOOK_SIGNATURE=false

# للإنتاج - يجب تفعيله دائماً
QICARD_VERIFY_WEBHOOK_SIGNATURE=true
```

---

## 🎯 **مثال كامل لملف `.env`:**

```env
# ========================================
# APPLICATION SETTINGS
# ========================================
APP_NAME=Jeeteak
APP_ENV=local
APP_KEY=base64:YOUR_APP_KEY_HERE
APP_DEBUG=true
APP_URL=http://localhost:8000

# ========================================
# DATABASE
# ========================================
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=jeeteak
DB_USERNAME=root
DB_PASSWORD=

# ========================================
# PAYMENT CONFIGURATION
# ========================================
PLATFORM_FEE_PERCENTAGE=15
PLATFORM_FEE_FIXED=0
PAYMENT_CURRENCY=USD
DEFAULT_PAYMENT_GATEWAY=qicard

# ========================================
# QICARD PAYMENT GATEWAY
# ========================================
QICARD_BASE_URL=https://uat-sandbox-3ds-api.qi.iq/api/v1
QICARD_TERMINAL_ID=237984
QICARD_USERNAME=paymentgatewaytest
QICARD_PASSWORD=WHaNFE5C3qlChqNbAzH4
QICARD_API_KEY=
QICARD_WEBHOOK_PUBLIC_KEY=
QICARD_WEBHOOK_SECRET=
QICARD_VERIFY_WEBHOOK_SIGNATURE=false
```

---

## ✅ **خطوات الإعداد:**

### **1. إضافة المتغيرات إلى `.env`:**

```bash
# افتح ملف .env
# أضف جميع المتغيرات المذكورة أعلاه
```

### **2. تشغيل Config Cache:**

```bash
php artisan config:cache
```

⚠️ **مهم:** بعد تعديل أي متغير في `.env`، يجب تشغيل:
```bash
php artisan config:cache
```

### **3. التحقق من الإعدادات:**

```bash
php artisan tinker
```

```php
// التحقق من إعدادات الدفع
config('payment.gateways.qicard.terminal_id');
config('payment.gateways.qicard.base_url');
config('payment.default_gateway');
```

---

## 🔍 **التحقق من الأخطاء:**

### **مشكلة: Terminal ID is not configured**

**الحل:**
```env
QICARD_TERMINAL_ID=237984
```

### **مشكلة: Base URL error**

**الحل:**
```env
# تأكد من عدم وجود / في النهاية
QICARD_BASE_URL=https://uat-sandbox-3ds-api.qi.iq/api/v1
# ❌ خطأ: https://uat-sandbox-3ds-api.qi.iq/api/v1/
```

### **مشكلة: Webhook verification fails**

**الحل:**
```env
# للتطوير - عطل التحقق مؤقتاً
QICARD_VERIFY_WEBHOOK_SIGNATURE=false

# للإنتاج - تأكد من إضافة Public Key الصحيح
QICARD_WEBHOOK_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----..."
```

---

## 📞 **للحصول على بيانات Production:**

اتصل بـ QiCard للحصول على:
1. Terminal ID
2. Username & Password
3. Webhook Public Key
4. Production API URL

---

**آخر تحديث:** 2025-01-XX




