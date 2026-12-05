# 📋 دليل Endpoints الإعدادات (Settings) للداشبورد

## 🎯 نظرة عامة

تم إضافة نظام إعدادات (Settings) في قاعدة البيانات ليسمح للإدارة بتحديد النسبة المئوية للعمولة (`platform_fee_percentage`) من خلال الداشبورد بدلاً من أن تكون ثابتة في ملف config.

---

## 📍 Endpoints المتاحة (Admin Only)

### 1️⃣ **الحصول على جميع الإعدادات**
```
GET /api/v1/admin/settings
```

**الوصف:** الحصول على جميع إعدادات النظام.

**Authentication:** ✅ مطلوب (SuperAdmin فقط)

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
    }
  ]
}
```

---

### 2️⃣ **الحصول على إعداد معين**
```
GET /api/v1/admin/settings/{key}
```

**الوصف:** الحصول على إعداد معين باستخدام key.

**Authentication:** ✅ مطلوب (SuperAdmin فقط)

**Parameters:**
- `key` (path): مفتاح الإعداد (مثال: `platform_fee_percentage`)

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

**Error (404):**
```json
{
  "success": false,
  "message": "Setting not found"
}
```

---

### 3️⃣ **الحصول على نسبة العمولة (Platform Fee Percentage)**
```
GET /api/v1/admin/settings/platform-fee-percentage
```

**الوصف:** الحصول على نسبة العمولة الحالية.

**Authentication:** ✅ مطلوب (SuperAdmin فقط)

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

---

### 4️⃣ **تحديث نسبة العمولة (Platform Fee Percentage)**
```
PUT /api/v1/admin/settings/platform-fee-percentage
```

**الوصف:** تحديث نسبة العمولة من خلال الداشبورد.

**Authentication:** ✅ مطلوب (SuperAdmin فقط)

**Request Body:**
```json
{
  "platform_fee_percentage": 20
}
```

**Validation Rules:**
- `platform_fee_percentage`: مطلوب (nullable)، عدد (numeric)، بين 0 و 100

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

**Error (422):**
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

## 🔧 كيفية الاستخدام في الداشبورد

### **مثال: الحصول على نسبة العمولة الحالية**

```javascript
// GET /api/v1/admin/settings/platform-fee-percentage
const response = await fetch('/api/v1/admin/settings/platform-fee-percentage', {
  method: 'GET',
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    // Include authentication headers (session cookie, etc.)
  },
});

const data = await response.json();
console.log(data.data.platform_fee_percentage); // 15
```

---

### **مثال: تحديث نسبة العمولة**

```javascript
// PUT /api/v1/admin/settings/platform-fee-percentage
const response = await fetch('/api/v1/admin/settings/platform-fee-percentage', {
  method: 'PUT',
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    // Include authentication headers (session cookie, etc.)
  },
  body: JSON.stringify({
    platform_fee_percentage: 20  // تحديث النسبة إلى 20%
  }),
});

const data = await response.json();
console.log(data.data.value); // 20
```

---

## 📊 كيف يعمل النظام الآن

### **1. عند إنشاء Transaction:**

**المكان:** `TransactionService::createPaymentTransaction()`

**الكود:**
```php
// Calculate platform fee based on base_price (before discount)
$platformFeePercentage = app(\App\Services\Settings\SettingsService::class)->getPlatformFeePercentage();
$platformFeeAmount = ($trip->base_price * $platformFeePercentage) / 100;
```

**الشرح:**
1. يتم استدعاء `SettingsService::getPlatformFeePercentage()`
2. يتم البحث في قاعدة البيانات عن `platform_fee_percentage`
3. إذا لم يتم العثور عليه، يتم استخدام القيمة الافتراضية من config (15)
4. يتم حساب `platform_fee_amount` بناءً على النسبة

---

### **2. عند تحديث النسبة من الداشبورد:**

**المكان:** `SettingsController::updatePlatformFeePercentage()`

**الكود:**
```php
$percentage = $request->validated()['platform_fee_percentage'];
$setting = $this->settingsService->setPlatformFeePercentage($percentage);
```

**الشرح:**
1. يتم التحقق من القيمة (يجب أن تكون بين 0 و 100)
2. يتم حفظ القيمة في قاعدة البيانات
3. **من الآن فصاعداً، جميع المعاملات الجديدة ستستخدم هذه النسبة**

---

## 📝 ملاحظات مهمة

### **1. التخزين:**

- القيمة تُخزن في جدول `settings` في قاعدة البيانات
- Key: `platform_fee_percentage`
- Type: `number`
- Value: قيمة النسبة (مثال: `"15"` للـ 15%)

---

### **2. القيمة الافتراضية:**

- عند أول تشغيل، يتم إنشاء القيمة الافتراضية (15%) من خلال `SettingsSeeder`
- إذا لم يتم العثور على القيمة في قاعدة البيانات، يتم استخدام `config('payment.platform_fee_percentage', 15)` كقيمة احتياطية

---

### **3. التحديث:**

- عند تحديث النسبة من الداشبورد:
  - **المعاملات القديمة:** لا تتغير (تبقى كما هي)
  - **المعاملات الجديدة:** تستخدم النسبة الجديدة

---

### **4. التحقق (Validation):**

- النسبة يجب أن تكون بين 0 و 100
- يجب أن تكون قيمة رقمية (numeric)

---

## 🔄 السايكل الكامل

### **1. إعداد النظام (أول مرة):**

```bash
php artisan migrate
php artisan db:seed --class=SettingsSeeder
```

هذا سيُنشئ القيمة الافتراضية (15%) في قاعدة البيانات.

---

### **2. الحصول على النسبة الحالية (من الداشبورد):**

```
GET /api/v1/admin/settings/platform-fee-percentage
```

---

### **3. تحديث النسبة (من الداشبورد):**

```
PUT /api/v1/admin/settings/platform-fee-percentage
Body: {
  "platform_fee_percentage": 20
}
```

---

### **4. استخدام النسبة (تلقائي):**

عند إنشاء معاملة جديدة:
- النظام يقرأ النسبة من قاعدة البيانات
- يتم حساب `platform_fee_amount` بناءً على هذه النسبة
- يتم استخدامها في جميع الحسابات

---

## ✅ الخلاصة

### **الميزات الجديدة:**

1. ✅ **جدول Settings** في قاعدة البيانات
2. ✅ **Model Setting** للتعامل مع الإعدادات
3. ✅ **SettingsService** لقراءة وكتابة الإعدادات
4. ✅ **SettingsController** للداشبورد (Admin)
5. ✅ **Endpoints** للحصول على وتحديث نسبة العمولة
6. ✅ **TransactionService** يستخدم النسبة من قاعدة البيانات
7. ✅ **Seeder** للقيمة الافتراضية

### **Endpoints المضافة:**

1. `GET /api/v1/admin/settings` - جميع الإعدادات
2. `GET /api/v1/admin/settings/{key}` - إعداد معين
3. `GET /api/v1/admin/settings/platform-fee-percentage` - نسبة العمولة الحالية
4. `PUT /api/v1/admin/settings/platform-fee-percentage` - تحديث نسبة العمولة

### **الملفات المُنشأة:**

1. `database/migrations/2026_01_05_004954_create_settings_table.php`
2. `app/Models/Setting.php`
3. `app/Services/Settings/SettingsService.php`
4. `app/Http/Controllers/Admin/SettingsController.php`
5. `app/Http/Requests/Admin/UpdateSettingsRequest.php`
6. `database/seeders/SettingsSeeder.php`

### **الملفات المُعدلة:**

1. `routes/api/v1/routes.php` - إضافة routes للإعدادات
2. `app/Services/Payment/TransactionService.php` - استخدام SettingsService
3. `database/seeders/DatabaseSeeder.php` - إضافة SettingsSeeder

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-26
**آخر تحديث:** 2025-01-26



