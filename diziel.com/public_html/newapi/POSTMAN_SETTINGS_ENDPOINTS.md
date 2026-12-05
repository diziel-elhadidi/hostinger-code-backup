# 📮 Postman Testing Guide - Settings Endpoints

## 🔐 Authentication

جميع الـ endpoints تحتاج إلى:
- **Session Cookie** للـ authentication
- المستخدم يجب أن يكون **SuperAdmin**

---

## 📍 Endpoints

### **1. الحصول على نسبة العمولة الحالية**

**Method:** `GET`  
**URL:** `http://localhost:4002/api/v1/admin/settings/platform-fee-percentage`

**Headers:**
```
Content-Type: application/json
Accept: application/json
```

**Cookies:**
- يجب إضافة session cookie من المتصفح بعد تسجيل الدخول

**Expected Response (200):**
```json
{
  "success": true,
  "message": "Platform fee percentage retrieved successfully",
  "data": {
    "platform_fee_percentage": 5
  }
}
```

---

### **2. تحديث نسبة العمولة**

**Method:** `PUT`  
**URL:** `http://localhost:4002/api/v1/admin/settings/platform-fee-percentage`

**Headers:**
```
Content-Type: application/json
Accept: application/json
```

**Body (raw JSON):**
```json
{
  "platform_fee_percentage": 20
}
```

**Cookies:**
- يجب إضافة session cookie من المتصفح بعد تسجيل الدخول

**Expected Response (200):**
```json
{
  "success": true,
  "message": "Platform fee percentage updated successfully",
  "data": {
    "key": "platform_fee_percentage",
    "value": 20
  }
}
```

**Error Response (422 - Validation Error):**
```json
{
  "success": false,
  "message": "The given data was invalid.",
  "errors": {
    "platform_fee_percentage": [
      "The platform fee percentage must be between 0 and 100."
    ]
  }
}
```

---

### **3. الحصول على جميع الإعدادات**

**Method:** `GET`  
**URL:** `http://localhost:4002/api/v1/admin/settings`

**Headers:**
```
Content-Type: application/json
Accept: application/json
```

**Cookies:**
- يجب إضافة session cookie من المتصفح بعد تسجيل الدخول

**Expected Response (200):**
```json
{
  "success": true,
  "message": "Settings retrieved successfully",
  "data": [
    {
      "id": 1,
      "key": "platform_fee_percentage",
      "value": "5",
      "type": "number",
      "description": "Platform commission percentage (e.g., 15 for 15%)",
      "created_at": "2026-01-05T00:54:23.000000Z",
      "updated_at": "2026-01-05T01:32:56.000000Z"
    }
  ]
}
```

---

### **4. الحصول على إعداد معين**

**Method:** `GET`  
**URL:** `http://localhost:4002/api/v1/admin/settings/{key}`

**Example:** `http://localhost:4002/api/v1/admin/settings/platform_fee_percentage`

**Headers:**
```
Content-Type: application/json
Accept: application/json
```

**Cookies:**
- يجب إضافة session cookie من المتصفح بعد تسجيل الدخول

**Expected Response (200):**
```json
{
  "success": true,
  "message": "Setting retrieved successfully",
  "data": {
    "key": "platform_fee_percentage",
    "value": 5
  }
}
```

**Error Response (404):**
```json
{
  "success": false,
  "message": "Setting not found"
}
```

---

## 🔧 كيفية الحصول على Session Cookie

### **الطريقة 1: من المتصفح (Chrome/Edge)**

1. افتح المتصفح واذهب إلى `http://localhost:4002`
2. سجل دخول كـ SuperAdmin
3. اضغط `F12` لفتح Developer Tools
4. اذهب إلى **Application** tab (أو **Storage** في Firefox)
5. في القائمة الجانبية، اختر **Cookies** → `http://localhost:4002`
6. ابحث عن cookie اسمه `laravel_session` أو `jeeteak_session`
7. انسخ **Value** الخاص به

### **الطريقة 2: من Network Tab**

1. افتح Developer Tools (`F12`)
2. اذهب إلى **Network** tab
3. سجل دخول في الموقع
4. ابحث عن أي request (مثل `/api/v1/auth/me`)
5. اضغط على الـ request
6. اذهب إلى **Headers** tab
7. في **Request Headers**، ابحث عن `Cookie:`
8. انسخ قيمة الـ cookie

---

## 📝 خطوات الاستخدام في Postman

### **خطوة 1: إضافة Cookie**

1. افتح Postman
2. اختر الـ request
3. اذهب إلى **Cookies** tab (أسفل الـ URL)
4. أو أضف Cookie في **Headers**:
   ```
   Cookie: laravel_session=YOUR_SESSION_COOKIE_VALUE
   ```

### **خطوة 2: إضافة Headers**

في **Headers** tab:
```
Content-Type: application/json
Accept: application/json
```

### **خطوة 3: إضافة Body (للـ PUT فقط)**

للـ PUT request:
1. اختر **Body** tab
2. اختر **raw**
3. اختر **JSON** من القائمة المنسدلة
4. أدخل:
```json
{
  "platform_fee_percentage": 20
}
```

---

## 🧪 أمثلة Postman Collection

### **Example 1: GET Platform Fee Percentage**

```
GET http://localhost:4002/api/v1/admin/settings/platform-fee-percentage
Headers:
  Content-Type: application/json
  Accept: application/json
  Cookie: laravel_session=YOUR_SESSION_COOKIE
```

### **Example 2: PUT Platform Fee Percentage**

```
PUT http://localhost:4002/api/v1/admin/settings/platform-fee-percentage
Headers:
  Content-Type: application/json
  Accept: application/json
  Cookie: laravel_session=YOUR_SESSION_COOKIE
Body (raw JSON):
{
  "platform_fee_percentage": 20
}
```

### **Example 3: GET All Settings**

```
GET http://localhost:4002/api/v1/admin/settings
Headers:
  Content-Type: application/json
  Accept: application/json
  Cookie: laravel_session=YOUR_SESSION_COOKIE
```

---

## ⚠️ ملاحظات مهمة

### **1. Authentication**
- يجب أن تكون مسجل دخول كـ **SuperAdmin**
- Session cookie يجب أن يكون صحيح وليس منتهي الصلاحية

### **2. Port Number**
- تأكد من أن الـ port صحيح (`4002` في المثال)
- قد يكون مختلف في بيئتك

### **3. Validation**
- `platform_fee_percentage` يجب أن يكون بين 0 و 100
- يجب أن يكون رقم (number)

### **4. Error Codes**
- `400` - Bad Request (خطأ في الـ request)
- `401` - Unauthorized (غير مسجل دخول)
- `403` - Forbidden (ليس SuperAdmin)
- `404` - Not Found (الإعداد غير موجود)
- `422` - Validation Error (خطأ في البيانات)

---

## 🔍 Troubleshooting

### **مشكلة: 401 Unauthorized**
**الحل:** تأكد من أنك مسجل دخول وأن الـ session cookie صحيح

### **مشكلة: 403 Forbidden**
**الحل:** تأكد من أن المستخدم هو SuperAdmin

### **مشكلة: 400 Bad Request**
**الحل:** 
- تأكد من أن الـ URL صحيح
- تأكد من أن الـ headers صحيحة
- تأكد من أن الـ body (للـ PUT) صحيح

### **مشكلة: 422 Validation Error**
**الحل:** 
- تأكد من أن `platform_fee_percentage` بين 0 و 100
- تأكد من أن القيمة رقم (number)

---

## 📋 Quick Test Checklist

- [ ] Session cookie موجود وصحيح
- [ ] المستخدم SuperAdmin
- [ ] Headers صحيحة (`Content-Type`, `Accept`)
- [ ] URL صحيح
- [ ] Body (للـ PUT) صحيح و JSON valid
- [ ] Port number صحيح

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-26



