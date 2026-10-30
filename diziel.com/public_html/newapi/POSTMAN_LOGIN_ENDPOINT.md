# 🔐 Postman Testing Guide - Login Endpoint

## 📍 Login Endpoint للداشبورد

### **Method:** `POST`  
### **URL:** `http://localhost:4002/api/v1/auth/login`

---

## 📋 Headers

```
Content-Type: application/json
Accept: application/json
```

---

## 📦 Request Body

**Body Type:** `raw` → `JSON`

```json
{
  "phone": "01234567890",
  "password": "password123",
  "remember": false
}
```

**أو باستخدام Email:**

```json
{
  "email": "superadmin@example.com",
  "password": "password",
  "remember": false
}
```

---

## ✅ Response (200 - Success)

```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "id": 1,
    "name": "Super Admin",
    "email": "superadmin@example.com",
    "phone": "+1234567890",
    "type": "superAdmin",
    "email_verified_at": "2025-01-01T00:00:00.000000Z",
    "created_at": "2025-01-01T00:00:00.000000Z",
    "updated_at": "2025-01-01T00:00:00.000000Z"
  }
}
```

**ملاحظة مهمة:** بعد تسجيل الدخول الناجح، سيتم إرجاع **Session Cookie** في الـ response headers. يجب حفظ هذا الـ cookie لاستخدامه في الـ requests التالية.

---

## ❌ Error Responses

### **422 - Validation Error (Invalid Credentials)**

```json
{
  "message": "The given data was invalid.",
  "errors": {
    "phone": [
      "The provided credentials are incorrect."
    ]
  }
}
```

### **429 - Too Many Requests (Rate Limit)**

```json
{
  "message": "Too many requests. Please try again later."
}
```

---

## 🔧 خطوات الاستخدام في Postman

### **خطوة 1: إنشاء Request جديد**

1. افتح Postman
2. اضغط **New** → **HTTP Request**
3. اختر **POST** من القائمة المنسدلة
4. أدخل URL: `http://localhost:4002/api/v1/auth/login`

---

### **خطوة 2: إضافة Headers**

1. اذهب إلى **Headers** tab
2. أضف:
   - `Content-Type`: `application/json`
   - `Accept`: `application/json`

---

### **خطوة 3: إضافة Body**

1. اذهب إلى **Body** tab
2. اختر **raw**
3. اختر **JSON** من القائمة المنسدلة
4. أدخل:

```json
{
  "phone": "01234567890",
  "password": "password123",
  "remember": false
}
```

---

### **خطوة 4: إرسال Request**

1. اضغط **Send**
2. إذا كان الـ login ناجح، ستجد **Session Cookie** في **Cookies** tab أو في **Response Headers**

---

### **خطوة 5: حفظ Session Cookie**

**الطريقة 1: من Cookies Tab**
1. بعد الـ login الناجح، اذهب إلى **Cookies** tab (أسفل الـ URL)
2. ستجد `laravel_session` أو `jeeteak_session`
3. انسخ الـ Value

**الطريقة 2: من Response Headers**
1. بعد الـ login الناجح، اذهب إلى **Headers** tab في الـ Response
2. ابحث عن `Set-Cookie:`
3. انسخ قيمة الـ cookie

---

## 📝 مثال كامل في Postman

### **Request:**

```
POST http://localhost:4002/api/v1/auth/login

Headers:
  Content-Type: application/json
  Accept: application/json

Body (raw JSON):
{
  "phone": "01234567890",
  "password": "password123",
  "remember": false
}
```

### **Response (Success):**

```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "id": 1,
    "name": "Super Admin",
    "email": "superadmin@example.com",
    "phone": "+1234567890",
    "type": "superAdmin"
  }
}
```

**Response Headers:**
```
Set-Cookie: laravel_session=YOUR_SESSION_COOKIE_VALUE; path=/; httponly
```

---

## 🔄 استخدام Session Cookie في Requests التالية

بعد الحصول على Session Cookie من الـ login، استخدمه في جميع الـ requests التالية:

### **الطريقة 1: في Headers**

```
Cookie: laravel_session=YOUR_SESSION_COOKIE_VALUE
```

### **الطريقة 2: في Cookies Tab**

1. في Postman، اذهب إلى **Cookies** tab
2. أضف:
   - **Name:** `laravel_session`
   - **Value:** `YOUR_SESSION_COOKIE_VALUE`
   - **Domain:** `localhost`

---

## ⚠️ ملاحظات مهمة

### **1. Rate Limiting**
- الـ endpoint محدود بـ **5 requests per minute** لكل IP
- إذا تجاوزت الحد، ستحصل على خطأ 429

### **2. Phone/Email Format**
- يمكن استخدام **phone** أو **email** للوجين
- Phone يمكن أن يحتوي على country code، مسافات، أو رموز خاصة

### **3. Remember Me**
- `remember` هو اختياري (default: `false`)
- إذا كان `true`، الـ session سيبقى لفترة أطول

### **4. Session Cookie**
- الـ cookie مهم جداً للـ authentication
- بدون الـ cookie، لن تتمكن من الوصول إلى الـ endpoints المحمية

---

## 🧪 Test Cases

### **Test 1: Login with Phone (Success)**
```json
{
  "phone": "01234567890",
  "password": "password123"
}
```

### **Test 2: Login with Email (Success)**
```json
{
  "email": "superadmin@example.com",
  "password": "password"
}
```

### **Test 3: Invalid Credentials**
```json
{
  "phone": "01234567890",
  "password": "wrongpassword"
}
```
**Expected:** 422 Error

### **Test 4: Missing Password**
```json
{
  "phone": "01234567890"
}
```
**Expected:** 422 Validation Error

---

## 🔍 Troubleshooting

### **مشكلة: 422 Validation Error**
**الحل:** 
- تأكد من أن `phone` أو `email` صحيح
- تأكد من أن `password` صحيح
- تأكد من أن الـ JSON format صحيح

### **مشكلة: 429 Too Many Requests**
**الحل:** 
- انتظر دقيقة واحدة
- أو استخدم IP مختلف

### **مشكلة: Session Cookie لا يعمل**
**الحل:** 
- تأكد من نسخ الـ cookie بشكل صحيح
- تأكد من إضافة الـ cookie في كل request
- تأكد من أن الـ cookie لم ينتهي صلاحيته

---

## 📋 Quick Checklist

- [ ] Method: `POST`
- [ ] URL: `http://localhost:4002/api/v1/auth/login`
- [ ] Headers: `Content-Type: application/json`, `Accept: application/json`
- [ ] Body: JSON مع `phone`/`email` و `password`
- [ ] Session Cookie محفوظ للاستخدام في الـ requests التالية

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-26



