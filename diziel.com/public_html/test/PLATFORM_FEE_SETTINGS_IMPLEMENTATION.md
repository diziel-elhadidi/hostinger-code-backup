# 📋 توثيق نظام إعدادات نسبة العمولة (Platform Fee Settings)

## 🎯 نظرة عامة

تم إضافة نظام إعدادات (Settings) في قاعدة البيانات ليسمح للإدارة بتحديد نسبة العمولة (`platform_fee_percentage`) من خلال الداشبورد بدلاً من أن تكون ثابتة في ملف config.

---

## ✅ ما تم إنجازه

### 1️⃣ **جدول Settings**
- Migration: `database/migrations/2026_01_05_004954_create_settings_table.php`
- جدول `settings` يحتوي على:
  - `id` (primary key)
  - `key` (unique) - مفتاح الإعداد
  - `value` (text) - قيمة الإعداد
  - `type` (string) - نوع القيمة (string, number, boolean, json)
  - `description` (text, nullable) - وصف الإعداد
  - `created_at`, `updated_at`

### 2️⃣ **Model**
- `app/Models/Setting.php`
- Methods:
  - `Setting::get($key, $default)` - الحصول على قيمة
  - `Setting::set($key, $value, $type, $description)` - حفظ قيمة
  - `Setting::castValue($value, $type)` - تحويل النوع

### 3️⃣ **Service**
- `app/Services/Settings/SettingsService.php`
- Methods:
  - `get($key, $default)` - الحصول على قيمة
  - `set($key, $value, $type, $description)` - حفظ قيمة
  - `getPlatformFeePercentage()` - الحصول على نسبة العمولة
  - `setPlatformFeePercentage($percentage)` - حفظ نسبة العمولة
  - `getAll()` - جميع الإعدادات
  - `updateMultiple($settings)` - تحديث عدة إعدادات

### 4️⃣ **Controller**
- `app/Http/Controllers/Admin/SettingsController.php`
- Methods:
  - `index()` - جميع الإعدادات
  - `show($key)` - إعداد معين
  - `getPlatformFeePercentage()` - نسبة العمولة الحالية
  - `updatePlatformFeePercentage()` - تحديث نسبة العمولة

### 5️⃣ **Request**
- `app/Http/Requests/Admin/UpdateSettingsRequest.php`
- Validation:
  - `platform_fee_percentage`: nullable, numeric, min:0, max:100

### 6️⃣ **Routes**
- `GET /api/v1/admin/settings` - جميع الإعدادات
- `GET /api/v1/admin/settings/{key}` - إعداد معين
- `GET /api/v1/admin/settings/platform-fee-percentage` - نسبة العمولة الحالية
- `PUT /api/v1/admin/settings/platform-fee-percentage` - تحديث نسبة العمولة

### 7️⃣ **Seeder**
- `database/seeders/SettingsSeeder.php`
- ينشئ القيمة الافتراضية (15%) عند أول تشغيل

### 8️⃣ **تعديل TransactionService**
- تم تعديل `app/Services/Payment/TransactionService.php`
- الآن يقرأ النسبة من قاعدة البيانات بدلاً من config:
```php
$platformFeePercentage = app(\App\Services\Settings\SettingsService::class)->getPlatformFeePercentage();
```

---

## 📍 Endpoints للداشبورد

### **1. الحصول على نسبة العمولة الحالية**
```
GET /api/v1/admin/settings/platform-fee-percentage
```

**Authentication:** ✅ SuperAdmin فقط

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

### **2. تحديث نسبة العمولة**
```
PUT /api/v1/admin/settings/platform-fee-percentage
```

**Authentication:** ✅ SuperAdmin فقط

**Request Body:**
```json
{
  "platform_fee_percentage": 20
}
```

**Validation:**
- `platform_fee_percentage`: عدد (numeric)، بين 0 و 100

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

---

### **3. الحصول على جميع الإعدادات**
```
GET /api/v1/admin/settings
```

**Authentication:** ✅ SuperAdmin فقط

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

### **4. الحصول على إعداد معين**
```
GET /api/v1/admin/settings/{key}
```

**Authentication:** ✅ SuperAdmin فقط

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

---

## 🔧 الإعداد الأولي

### **1. تشغيل Migration**
```bash
php artisan migrate
```

### **2. تشغيل Seeder (للقيمة الافتراضية)**
```bash
php artisan db:seed --class=SettingsSeeder
```

أو:
```bash
php artisan migrate:fresh --seed
```

---

## 🔄 كيف يعمل النظام الآن

### **1. عند إنشاء Transaction:**

**المكان:** `TransactionService::createPaymentTransaction()`

**الكود:**
```php
// Calculate platform fee based on base_price (before discount)
$platformFeePercentage = app(\App\Services\Settings\SettingsService::class)->getPlatformFeePercentage();
$platformFeeAmount = ($trip->base_price * $platformFeePercentage) / 100;
```

**الخطوات:**
1. يتم استدعاء `SettingsService::getPlatformFeePercentage()`
2. يتم البحث في قاعدة البيانات عن `platform_fee_percentage`
3. إذا تم العثور عليه، يتم استخدامه
4. إذا لم يتم العثور عليه، يتم استخدام القيمة الافتراضية من config (15)
5. يتم حساب `platform_fee_amount` بناءً على هذه النسبة

---

### **2. عند تحديث النسبة من الداشبورد:**

**المكان:** `SettingsController::updatePlatformFeePercentage()`

**الكود:**
```php
$percentage = $request->validated()['platform_fee_percentage'];
$setting = $this->settingsService->setPlatformFeePercentage($percentage);
```

**الخطوات:**
1. يتم التحقق من القيمة (يجب أن تكون بين 0 و 100)
2. يتم حفظ القيمة في قاعدة البيانات (`settings` table)
3. **من الآن فصاعداً، جميع المعاملات الجديدة ستستخدم هذه النسبة**

---

## 📊 مثال عملي

### **السيناريو:**
- النسبة الحالية: 15%
- الإدارة تريد تغييرها إلى 20%

### **الخطوات:**

#### **1. الحصول على النسبة الحالية:**
```bash
GET /api/v1/admin/settings/platform-fee-percentage
```

**Response:**
```json
{
  "data": {
    "platform_fee_percentage": 15
  }
}
```

---

#### **2. تحديث النسبة:**
```bash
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

---

#### **3. التأثير على المعاملات الجديدة:**

**قبل التحديث:**
```
base_price = 100 IQD
platform_fee_percentage = 15% (من قاعدة البيانات)
platform_fee_amount = 100 × 15% = 15 IQD
driver_earnings = 100 - 15 = 85 IQD
```

**بعد التحديث:**
```
base_price = 100 IQD
platform_fee_percentage = 20% (من قاعدة البيانات - القيمة الجديدة)
platform_fee_amount = 100 × 20% = 20 IQD
driver_earnings = 100 - 20 = 80 IQD
```

**ملاحظة مهمة:**
- المعاملات القديمة: لا تتغير (تبقى كما هي)
- المعاملات الجديدة: تستخدم النسبة الجديدة (20%)

---

## 🎯 الخلاصة

### **الميزات الجديدة:**

1. ✅ **جدول Settings** في قاعدة البيانات
2. ✅ **Model Setting** للتعامل مع الإعدادات
3. ✅ **SettingsService** لقراءة وكتابة الإعدادات
4. ✅ **SettingsController** للداشبورد (Admin)
5. ✅ **Endpoints** للحصول على وتحديث نسبة العمولة
6. ✅ **TransactionService** يستخدم النسبة من قاعدة البيانات
7. ✅ **Seeder** للقيمة الافتراضية

### **الملفات المُنشأة:**

1. `database/migrations/2026_01_05_004954_create_settings_table.php`
2. `app/Models/Setting.php`
3. `app/Services/Settings/SettingsService.php`
4. `app/Http/Controllers/Admin/SettingsController.php`
5. `app/Http/Requests/Admin/UpdateSettingsRequest.php`
6. `database/seeders/SettingsSeeder.php`
7. `SETTINGS_ENDPOINTS_GUIDE.md` (هذا الملف)

### **الملفات المُعدلة:**

1. `routes/api/v1/routes.php` - إضافة routes للإعدادات
2. `app/Services/Payment/TransactionService.php` - استخدام SettingsService
3. `database/seeders/DatabaseSeeder.php` - إضافة SettingsSeeder

### **Endpoints المضافة:**

1. `GET /api/v1/admin/settings` - جميع الإعدادات
2. `GET /api/v1/admin/settings/{key}` - إعداد معين
3. `GET /api/v1/admin/settings/platform-fee-percentage` - نسبة العمولة الحالية
4. `PUT /api/v1/admin/settings/platform-fee-percentage` - تحديث نسبة العمولة

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-26
**آخر تحديث:** 2025-01-26



