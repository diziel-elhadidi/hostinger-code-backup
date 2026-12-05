# 🧪 اختبار Broadcasting Auth على Postman

## 📍 معلومات الـ Endpoint

**Method:** `POST`  
**URL:** `http://your-domain.com/api/v1/broadcasting/auth`

أو إذا كان لديك base URL:
```
POST {{base_url}}/api/v1/broadcasting/auth
```

---

## 📋 Headers المطلوبة

```
Authorization: Bearer {your_auth_token}
Content-Type: application/json
Accept: application/json
```

---

## 📦 Body (JSON)

```json
{
  "socket_id": "12345.67890",
  "channel_name": "private-trip.1"
}
```

### شرح الحقول:

- **`socket_id`**: معرف الاتصال (يمكنك استخدام أي قيمة للاختبار، مثل: `"12345.67890"`)
- **`channel_name`**: اسم القناة (مثال: `"private-trip.1"` للرحلة رقم 1)

---

## 🔧 خطوات الاختبار على Postman

### 1. إنشاء Request جديد

1. افتح Postman
2. اضغط على **New** → **HTTP Request**
3. اختر **POST** من القائمة المنسدلة
4. أدخل URL:
   ```
   http://your-domain.com/api/v1/broadcasting/auth
   ```
   (استبدل `your-domain.com` بالرابط الصحيح)

### 2. إضافة Headers

اذهب إلى تبويب **Headers** وأضف:

| Key | Value |
|-----|-------|
| `Authorization` | `Bearer {your_token}` |
| `Content-Type` | `application/json` |
| `Accept` | `application/json` |

**مثال:**
```
Authorization: Bearer eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9...
Content-Type: application/json
Accept: application/json
```

### 3. إضافة Body

1. اذهب إلى تبويب **Body**
2. اختر **raw**
3. اختر **JSON** من القائمة المنسدلة
4. أدخل:

```json
{
  "socket_id": "12345.67890",
  "channel_name": "private-trip.1"
}
```

### 4. إرسال الطلب

اضغط على **Send**

---

## ✅ Response المتوقع (نجاح)

**Status Code:** `200 OK`

**Response Body:**
```json
{
  "auth": "your-app-key:signature-hash"
}
```

أو قد يكون:
```json
{
  "auth": "5df556bdc27b6a0cd285:signature-hash"
}
```

---

## ❌ Response المتوقع (فشل)

### 1. غير مصادق (401 Unauthorized)

**Status Code:** `401`

**Response:**
```json
{
  "message": "Unauthenticated."
}
```

**الحل:** تأكد من إرسال `Authorization` header مع token صحيح

---

### 2. غير مصرح (403 Forbidden)

**Status Code:** `403`

**Response:**
```json
{
  "message": "You are not authorized to access this channel."
}
```

**الحل:** تأكد من أن المستخدم لديه صلاحية للوصول للرحلة (مالك الرحلة أو السائق المقبول)

---

### 3. خطأ في البيانات (422 Unprocessable Entity)

**Status Code:** `422`

**Response:**
```json
{
  "message": "The given data was invalid.",
  "errors": {
    "socket_id": ["The socket id field is required."],
    "channel_name": ["The channel name field is required."]
  }
}
```

**الحل:** تأكد من إرسال `socket_id` و `channel_name` في Body

---

## 🧪 أمثلة للاختبار

### مثال 1: رحلة موجودة ومستخدم مصرح له

```json
{
  "socket_id": "12345.67890",
  "channel_name": "private-trip.1"
}
```

**Expected:** `200 OK` مع auth token

---

### مثال 2: رحلة غير موجودة

```json
{
  "socket_id": "12345.67890",
  "channel_name": "private-trip.99999"
}
```

**Expected:** `403 Forbidden` (إذا لم تكن الرحلة موجودة أو المستخدم غير مصرح له)

---

### مثال 3: بدون token

**Headers:** بدون `Authorization`

**Expected:** `401 Unauthorized`

---

### مثال 4: بيانات ناقصة

```json
{
  "socket_id": "12345.67890"
}
```

**Expected:** `422 Unprocessable Entity` (ناقص `channel_name`)

---

## 📝 Postman Collection (JSON)

يمكنك حفظ هذا كـ Postman Collection:

```json
{
  "info": {
    "name": "Broadcasting Auth",
    "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  "item": [
    {
      "name": "Broadcasting Auth - Test",
      "request": {
        "method": "POST",
        "header": [
          {
            "key": "Authorization",
            "value": "Bearer {{auth_token}}",
            "type": "text"
          },
          {
            "key": "Content-Type",
            "value": "application/json",
            "type": "text"
          },
          {
            "key": "Accept",
            "value": "application/json",
            "type": "text"
          }
        ],
        "body": {
          "mode": "raw",
          "raw": "{\n  \"socket_id\": \"12345.67890\",\n  \"channel_name\": \"private-trip.1\"\n}",
          "options": {
            "raw": {
              "language": "json"
            }
          }
        },
        "url": {
          "raw": "{{base_url}}/api/v1/broadcasting/auth",
          "host": ["{{base_url}}"],
          "path": ["api", "v1", "broadcasting", "auth"]
        }
      }
    }
  ],
  "variable": [
    {
      "key": "base_url",
      "value": "http://your-domain.com",
      "type": "string"
    },
    {
      "key": "auth_token",
      "value": "your-token-here",
      "type": "string"
    }
  ]
}
```

**كيفية الاستخدام:**
1. انسخ الكود أعلاه
2. في Postman: **Import** → **Raw text** → الصق الكود
3. حدث المتغيرات:
   - `base_url`: رابط الـ API
   - `auth_token`: token المستخدم

---

## 🔍 نصائح للاختبار

1. **احصل على token صحيح أولاً:**
   - سجل دخول عبر `/api/v1/auth/login`
   - أو استخدم token موجود

2. **استخدم trip_id موجود:**
   - تأكد من وجود رحلة في قاعدة البيانات
   - تأكد من أن المستخدم المصادق عليه لديه صلاحية للوصول للرحلة

3. **اختبر سيناريوهات مختلفة:**
   - رحلة موجودة ومستخدم مصرح له ✅
   - رحلة موجودة ومستخدم غير مصرح له ❌
   - رحلة غير موجودة ❌
   - بدون token ❌

---

## 🎯 مثال كامل على Postman

### Request:

```
POST http://your-domain.com/api/v1/broadcasting/auth

Headers:
Authorization: Bearer eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9...
Content-Type: application/json
Accept: application/json

Body (raw JSON):
{
  "socket_id": "12345.67890",
  "channel_name": "private-trip.1"
}
```

### Response (نجاح):

```json
{
  "auth": "5df556bdc27b6a0cd285:abc123def456..."
}
```

---

**بالتوفيق في الاختبار! 🚀**


