# دليل اختبار إرسال OTP عبر Broadnet

## الخطوات المطلوبة قبل الاختبار

### 1. تثبيت المكتبات
```bash
composer install
```

### 2. التأكد من الإعدادات في `.env`
```env
BROADNET_SMS_METHOD=http_api
BROADNET_SYSTEM_ID=DizelAPI
BROADNET_PASSWORD=Diz@1234
BROADNET_MASTER_ID=SuperBR
BROADNET_API_ACCESS_KEY=TwEcWGTkiQbxdD4
BROADNET_WEB_INTERFACE=https://gwe2s.broadnet.me:8443/websmpp/
```

### 3. مسح الكاش
```bash
php artisan config:clear
php artisan cache:clear
```

---

## طرق الاختبار

### الطريقة 1: استخدام cURL (من Terminal)

#### إرسال OTP:
```bash
curl -X POST http://your-domain.com/api/v1/auth/send-otp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json" \
  -d '{
    "phone": "01234567890"
  }'
```

#### التحقق من OTP:
```bash
curl -X POST http://your-domain.com/api/v1/auth/verify-otp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json" \
  -d '{
    "phone": "01234567890",
    "otp_code": "1234"
  }'
```

---

### الطريقة 2: استخدام Postman

#### 1. إرسال OTP
- **Method:** `POST`
- **URL:** `http://your-domain.com/api/v1/auth/send-otp`
- **Headers:**
  - `Content-Type: application/json`
  - `Accept: application/json`
- **Body (JSON):**
```json
{
  "phone": "01234567890"
}
```

#### 2. التحقق من OTP
- **Method:** `POST`
- **URL:** `http://your-domain.com/api/v1/auth/verify-otp`
- **Headers:**
  - `Content-Type: application/json`
  - `Accept: application/json`
- **Body (JSON):**
```json
{
  "phone": "01234567890",
  "otp_code": "1234"
}
```

---

### الطريقة 3: فحص الـ Logs

بعد إرسال OTP، تحقق من الـ logs:

```bash
# عرض آخر 50 سطر من الـ logs
tail -50 storage/logs/laravel.log

# البحث عن رسائل SMS
grep -i "sms\|broadnet" storage/logs/laravel.log | tail -20
```

ستجد رسائل مثل:
- `SMS sent successfully via Broadnet HTTP API`
- `Failed to send SMS via Broadnet HTTP API`
- `SMS send exception`

---

## التحقق من النتائج

### 1. تحقق من قاعدة البيانات
```sql
SELECT phone, otp_code, otp_expires_at 
FROM users 
WHERE phone = '01234567890' 
ORDER BY updated_at DESC 
LIMIT 1;
```

### 2. تحقق من وصول الرسالة
- تحقق من هاتف المستخدم
- تحقق من لوحة تحكم Broadnet (https://gwe2s.broadnet.me:8443/websmpp/)

---

## استكشاف الأخطاء

### المشكلة: SMS لا يُرسل

1. **تحقق من الـ Logs:**
```bash
tail -100 storage/logs/laravel.log | grep -i "sms\|error\|exception"
```

2. **تحقق من الإعدادات:**
```bash
php artisan tinker
>>> config('sms.broadnet.api_access_key')
>>> config('sms.default')
```

---

## التبديل بين HTTP API و SMPP

### استخدام HTTP API (افتراضي):
```env
BROADNET_SMS_METHOD=http_api
```

### استخدام SMPP مباشر:
```env
BROADNET_SMS_METHOD=smpp
```
