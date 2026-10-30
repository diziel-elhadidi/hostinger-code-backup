# دليل استخدام Session Cookie في Postman

## 🔍 **اسم Cookie الصحيح:**

اسم Cookie في هذا المشروع هو: **`laravel-session`** (بشرطة `-`)

---

## ✅ **الطريقة الصحيحة في Postman:**

### **الخطوة 1: بعد Register أو Login**

1. افتح Response من Register/Login
2. اذهب إلى تبويب **Cookies** في Response
3. ستجد:
   ```
   Name: laravel-session
   Value: 2s3YumZPEzcVjSWGTz... (long string)
   Domain: 127.0.0.1
   Path: /
   ```

### **الخطوة 2: في Request الجديد**

#### **الطريقة الأسهل - استخدام Cookies Tab:**

1. في Request الجديد (مثل `/trips`)
2. **لا حاجة لإضافة Headers يدوياً!**
3. Postman سيستخدم Cookie تلقائياً من Cookies Manager

#### **كيفية التحقق:**

1. في Postman، اضغط على زر **Cookies** في الأسفل (بجانب Postbot, Runner)
2. أو في Request نفسه، افتح تبويب **Cookies** (إن وجد)
3. تأكد أن `laravel-session` موجود ومفعّل (✅)

---

## 🔧 **إذا Cookie غير موجود:**

### **الحل 1: إعادة Register/Login**

1. أرسل Request جديد:
   ```
   POST http://127.0.0.1:8002/api/v1/auth/register
   ```
2. Body:
   ```json
   {
     "name": "Test User",
     "phone": "01012345678",
     "otp_code": "1234",
     "email": "test@example.com"
   }
   ```
3. بعد Response، افتح Cookies tab
4. تحقق من وجود `laravel-session`

### **الحل 2: إضافة Cookie يدوياً**

إذا Cookie موجود في Cookies tab لكن لا يُرسل:

1. افتح Cookies tab في Postman
2. انسخ قيمة `laravel-session`
3. في Request → Headers → أضف:
   ```
   Key: Cookie
   Value: laravel-session=القيمة_المنسوخة
   ```

---

## ⚠️ **مشاكل شائعة:**

### **مشكلة 1: Response HTML بدلاً من JSON**

**السبب:** Cookie غير موجود أو غير صحيح

**الحل:**
1. تأكد من وجود Cookie في Cookies tab
2. أعد Register/Login
3. تأكد من إرسال Cookie في Request

### **مشكلة 2: "Invalid character in header content"**

**السبب:** Cookie value يحتوي على أحرف غير صالحة

**الحل:**
1. انسخ Cookie value من Cookies tab مباشرة
2. لا تضيف مسافات أو أحرف زائدة
3. استخدم Cookies tab بدلاً من إضافة يدوياً

### **مشكلة 3: Cookie موجود لكن لا يعمل**

**السبب:** Cookie expired أو Domain/Path غير صحيح

**الحل:**
1. أعد Register/Login
2. تأكد من Domain: `127.0.0.1`
3. تأكد من Path: `/`

---

## 📋 **خطوات اختبار كاملة:**

### **1. Register:**
```
POST http://127.0.0.1:8002/api/v1/auth/register
Body: { "name": "...", "phone": "...", "otp_code": "1234" }
```

### **2. تحقق من Cookie:**
- Response → Cookies tab
- يجب أن ترى: `laravel-session`

### **3. Create Trip:**
```
POST http://127.0.0.1:8002/api/v1/trips
Body: { "pickup_address": "...", ... }
```

**لا حاجة لإضافة Cookie يدوياً** - Postman سيرسله تلقائياً!

### **4. تحقق من Response:**
- يجب أن يكون JSON، ليس HTML
- يجب أن يحتوي على `success: true`

---

## 🎯 **ملخص:**

1. ✅ Cookie name: `laravel-session` (بشرطة)
2. ✅ استخدم Cookies tab في Postman (الأسهل)
3. ✅ لا حاجة لإضافة Headers يدوياً
4. ✅ إذا Response HTML = Cookie غير موجود

---

**آخر تحديث:** 2025-01-XX




