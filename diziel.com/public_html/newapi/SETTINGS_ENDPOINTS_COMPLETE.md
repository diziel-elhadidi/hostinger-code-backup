# 📋 جميع Settings Endpoints

**التاريخ:** 2025-01-26  
**الحالة:** ✅ **مكتمل**

---

## 🔐 Authentication

جميع الـ endpoints التالية تحتاج إلى:
- ✅ **Authentication**: SuperAdmin فقط
- ✅ **Base URL**: `/api/v1/admin/settings`

---

## 📍 جميع Endpoints

### **1️⃣ GET /api/v1/admin/settings**
**الحصول على جميع الإعدادات**

**Description:** استرجاع جميع إعدادات النظام

**Authentication:** ✅ SuperAdmin فقط

**Parameters:** لا يوجد

**Response:**
```json
{
  "success": true,
  "message": "Settings retrieved successfully",
  "data": [
    {
      "id": 1,
      "key": "platform_fee_percentage",
      "value": "15",
      "type": "number",
      "description": "Platform commission percentage (e.g., 15 for 15%)",
      "created_at": "2025-01-26T10:00:00.000000Z",
      "updated_at": "2025-01-26T10:00:00.000000Z"
    },
    {
      "id": 2,
      "key": "max_driver_debt_limit",
      "value": "0",
      "type": "number",
      "description": "Maximum allowed debt limit for drivers...",
      "created_at": "2025-01-26T10:00:00.000000Z",
      "updated_at": "2025-01-26T10:00:00.000000Z"
    }
  ]
}
```

**Status Codes:**
- `200` - Success
- `403` - Forbidden (ليس SuperAdmin)

---

### **2️⃣ GET /api/v1/admin/settings/{key}**
**الحصول على إعداد معين**

**Description:** استرجاع إعداد محدد باستخدام المفتاح (key)

**Authentication:** ✅ SuperAdmin فقط

**Parameters:**
- `key` (path, required): مفتاح الإعداد
  - مثال: `platform_fee_percentage`
  - مثال: `max_driver_debt_limit`

**Example Request:**
```http
GET /api/v1/admin/settings/platform_fee_percentage
```

**Response:**
```json
{
  "success": true,
  "message": "Setting retrieved successfully",
  "data": {
    "key": "platform_fee_percentage",
    "value": 15
  }
}
```

**Status Codes:**
- `200` - Success
- `404` - Setting not found
- `403` - Forbidden

---

### **3️⃣ GET /api/v1/admin/settings/platform-fee-percentage**
**الحصول على نسبة العمولة**

**Description:** استرجاع نسبة العمولة الحالية

**Authentication:** ✅ SuperAdmin فقط

**Parameters:** لا يوجد

**Response:**
```json
{
  "success": true,
  "message": "Platform fee percentage retrieved successfully",
  "data": {
    "platform_fee_percentage": 15
  }
}
```

**Status Codes:**
- `200` - Success
- `403` - Forbidden
- `500` - Server error

---

### **4️⃣ PUT /api/v1/admin/settings/platform-fee-percentage**
**تحديث نسبة العمولة**

**Description:** تحديث نسبة العمولة (Platform Commission Percentage)

**Authentication:** ✅ SuperAdmin فقط

**Request Body:**
```json
{
  "platform_fee_percentage": 20
}
```

**Validation Rules:**
- `platform_fee_percentage`: required, numeric, min:0, max:100

**Example Request:**
```http
PUT /api/v1/admin/settings/platform-fee-percentage
Content-Type: application/json

{
  "platform_fee_percentage": 20
}
```

**Response:**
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

**Status Codes:**
- `200` - Success
- `403` - Forbidden
- `422` - Validation error

**ملاحظات:**
- القيمة يجب أن تكون بين 0 و 100
- مثال: `15` يعني 15%
- جميع المعاملات الجديدة ستستخدم النسبة الجديدة

---

### **5️⃣ GET /api/v1/admin/settings/max-driver-debt-limit**
**الحصول على الحد الأقصى للديون**

**Description:** استرجاع الحد الأقصى المسموح به للديون للسائقين

**Authentication:** ✅ SuperAdmin فقط

**Parameters:** لا يوجد

**Response:**
```json
{
  "success": true,
  "message": "Max driver debt limit retrieved successfully",
  "data": {
    "max_driver_debt_limit": 0
  }
}
```

**Status Codes:**
- `200` - Success
- `403` - Forbidden

**ملاحظات:**
- القيمة `0` تعني بدون حد (unlimited debt allowed)
- إذا كانت القيمة `> 0`، السائق لا يمكنه قبول رحلات جديدة إذا تجاوز هذا الحد

---

### **6️⃣ PUT /api/v1/admin/settings/max-driver-debt-limit**
**تحديث الحد الأقصى للديون**

**Description:** تحديث الحد الأقصى المسموح به للديون للسائقين

**Authentication:** ✅ SuperAdmin فقط

**Request Body:**
```json
{
  "max_driver_debt_limit": 50000
}
```

**Validation Rules:**
- `max_driver_debt_limit`: required, numeric, min:0

**Example Request:**
```http
PUT /api/v1/admin/settings/max-driver-debt-limit
Content-Type: application/json

{
  "max_driver_debt_limit": 50000
}
```

**Response:**
```json
{
  "success": true,
  "message": "Max driver debt limit updated successfully",
  "data": {
    "key": "max_driver_debt_limit",
    "value": 50000
  }
}
```

**Status Codes:**
- `200` - Success
- `403` - Forbidden
- `422` - Validation error

**ملاحظات:**
- القيمة `0` تعني بدون حد (unlimited)
- القيمة يجب أن تكون `>= 0`
- إذا تجاوز السائق هذا الحد، لا يمكنه قبول رحلات جديدة حتى يسدد الدين

---

## 📊 ملخص جميع Endpoints

| Method | Endpoint | الوصف | Status |
|--------|----------|-------|--------|
| `GET` | `/api/v1/admin/settings` | الحصول على جميع الإعدادات | ✅ |
| `GET` | `/api/v1/admin/settings/{key}` | الحصول على إعداد معين | ✅ |
| `GET` | `/api/v1/admin/settings/platform-fee-percentage` | الحصول على نسبة العمولة | ✅ |
| `PUT` | `/api/v1/admin/settings/platform-fee-percentage` | تحديث نسبة العمولة | ✅ |
| `GET` | `/api/v1/admin/settings/max-driver-debt-limit` | الحصول على الحد الأقصى للديون | ✅ |
| `PUT` | `/api/v1/admin/settings/max-driver-debt-limit` | تحديث الحد الأقصى للديون | ✅ |

---

## 🔧 أمثلة الاستخدام

### **مثال 1: الحصول على جميع الإعدادات**

```bash
curl -X GET "http://localhost:8000/api/v1/admin/settings" \
  -H "Accept: application/json" \
  -H "Cookie: laravel_session=..."
```

---

### **مثال 2: تحديث نسبة العمولة إلى 20%**

```bash
curl -X PUT "http://localhost:8000/api/v1/admin/settings/platform-fee-percentage" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json" \
  -H "Cookie: laravel_session=..." \
  -d '{
    "platform_fee_percentage": 20
  }'
```

---

### **مثال 3: تحديث الحد الأقصى للديون إلى 50000 IQD**

```bash
curl -X PUT "http://localhost:8000/api/v1/admin/settings/max-driver-debt-limit" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json" \
  -H "Cookie: laravel_session=..." \
  -d '{
    "max_driver_debt_limit": 50000
  }'
```

---

### **مثال 4: الحصول على إعداد معين**

```bash
curl -X GET "http://localhost:8000/api/v1/admin/settings/platform_fee_percentage" \
  -H "Accept: application/json" \
  -H "Cookie: laravel_session=..."
```

---

## 📝 ملاحظات مهمة

1. **Authentication:** جميع الـ endpoints تحتاج إلى SuperAdmin فقط
2. **Base URL:** جميع الـ endpoints تبدأ بـ `/api/v1/admin/settings`
3. **Response Format:** جميع الـ responses تستخدم نفس التنسيق:
   ```json
   {
     "success": true/false,
     "message": "...",
     "data": {...}
   }
   ```
4. **Error Responses:** في حالة الخطأ:
   ```json
   {
     "success": false,
     "message": "Error message"
   }
   ```

---

## 🎯 الإعدادات المتاحة حالياً

### **1. platform_fee_percentage**
- **النوع:** number
- **القيمة الافتراضية:** 15
- **الوصف:** نسبة العمولة (Platform Commission Percentage)
- **Range:** 0-100
- **الوحدات:** نسبة مئوية (%)

### **2. max_driver_debt_limit**
- **النوع:** number
- **القيمة الافتراضية:** 0 (unlimited)
- **الوصف:** الحد الأقصى المسموح به للديون للسائقين
- **Range:** >= 0
- **الوحدات:** العملة (IQD, USD, etc.)

---

## 📚 Related Documentation

- **Settings Service:** `app/Services/Settings/SettingsService.php`
- **Settings Controller:** `app/Http/Controllers/Admin/SettingsController.php`
- **Settings Model:** `app/Models/Setting.php`
- **Routes:** `routes/api/v1/routes.php`

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-26  
**آخر تحديث:** 2025-01-26



