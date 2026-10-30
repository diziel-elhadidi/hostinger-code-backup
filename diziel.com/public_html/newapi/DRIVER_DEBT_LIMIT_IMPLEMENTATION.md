# 💳 نظام الحد الأقصى للديون للسائقين (Driver Debt Limit System)

**التاريخ:** 2025-01-26  
**الحالة:** ✅ **مكتمل**

---

## 📋 نظرة عامة

تم إضافة نظام للحد الأقصى للديون للسائقين في حالة الدفع النقدي. النظام يسمح للسائقين بالحصول على رصيد سالب (ديون) عند استلام الدفع النقدي، لكن يمنعهم من قبول رحلات جديدة إذا تجاوزوا الحد الأقصى المسموح به.

---

## ✅ ما تم إنجازه

### 1️⃣ **إضافة Methods في SettingsService**

**الملف:** `app/Services/Settings/SettingsService.php`

**Methods المضافة:**
- `getMaxDriverDebtLimit()`: الحصول على الحد الأقصى للديون (القيمة الافتراضية: 0 = بدون حد)
- `setMaxDriverDebtLimit($limit)`: تحديث الحد الأقصى للديون

**الكود:**
```php
public function getMaxDriverDebtLimit(): float
{
    return (float) $this->get('max_driver_debt_limit', 0);
}

public function setMaxDriverDebtLimit(float $limit): Setting
{
    return $this->set(
        'max_driver_debt_limit',
        (string) $limit,
        'number',
        'Maximum allowed debt limit for drivers...'
    );
}
```

---

### 2️⃣ **إضافة Methods في DriverWallet**

**الملف:** `app/Models/DriverWallet.php`

**Methods المضافة:**
- `getOutstandingDebt()`: الحصول على مبلغ الدين (القيمة المطلقة للرصيد السالب)
- `hasOutstandingDebt()`: التحقق من وجود ديون
- `canAcceptTrips()`: التحقق من إمكانية قبول رحلات جديدة بناءً على الحد الأقصى

**الكود:**
```php
public function getOutstandingDebt(): float
{
    return $this->balance < 0 ? abs($this->balance) : 0;
}

public function hasOutstandingDebt(): bool
{
    return $this->balance < 0;
}

public function canAcceptTrips(): bool
{
    $settingsService = app(\App\Services\Settings\SettingsService::class);
    $maxDebtLimit = $settingsService->getMaxDriverDebtLimit();

    // If limit is 0, no restriction (unlimited debt allowed)
    if ($maxDebtLimit == 0) {
        return true;
    }

    // Check if driver debt exceeds the limit
    $outstandingDebt = $this->getOutstandingDebt();

    return $outstandingDebt < $maxDebtLimit;
}
```

**تعديل:**
- `getAvailableBalanceAttribute()`: تم تعديله للسماح بالقيم السالبة (لإزالة `max(0, ...)`)

---

### 3️⃣ **إضافة debitWalletForCashPayment في WalletService**

**الملف:** `app/Services/Payment/WalletService.php`

**Method الجديد:**
- `debitWalletForCashPayment()`: خصم من المحفظة للدفع النقدي (يسمح بالرصيد السالب)

**الفرق عن `debitWallet()`:**
- `debitWallet()`: يتحقق من الرصيد ويرمي exception إذا لم يكن كافياً
- `debitWalletForCashPayment()`: لا يتحقق من الرصيد ويسمح بالرصيد السالب

**الكود:**
```php
public function debitWalletForCashPayment(Driver $driver, float $amount, string $description, ?string $referenceType = null, ?int $referenceId = null): WalletTransaction
{
    return DB::transaction(function () use ($driver, $amount, $description, $referenceType, $referenceId) {
        // Lock wallet for update
        $wallet = DriverWallet::where('driver_id', $driver->id)
            ->lockForUpdate()
            ->first();

        if (! $wallet) {
            throw new WalletNotFoundException();
        }

        // Allow negative balance for cash payments
        $balanceBefore = $wallet->balance;
        $balanceAfter = $balanceBefore - $amount;

        // Update wallet
        $wallet->update([
            'balance' => $balanceAfter,
            'total_withdrawn' => $wallet->total_withdrawn + $amount,
            'last_transaction_at' => now(),
        ]);

        // Create wallet transaction
        $walletTransaction = WalletTransaction::create([
            'wallet_id' => $wallet->id,
            'type' => TransactionType::Debit,
            'amount' => $amount,
            'balance_before' => $balanceBefore,
            'balance_after' => $balanceAfter,
            'description' => $description,
            'reference_type' => $referenceType,
            'reference_id' => $referenceId,
            'status' => TransactionStatus::Completed,
        ]);

        return $walletTransaction;
    });
}
```

---

### 4️⃣ **تعديل TransactionService**

**الملف:** `app/Services/Payment/TransactionService.php`

**التعديل:**
- في `completeCashPayment()`: تم تغيير `debitWallet()` إلى `debitWalletForCashPayment()`

**الكود:**
```php
// IMPORTANT: Deduct platform fee from driver's wallet (allows negative balance for cash payments)
if ($transaction->driver_id && $transaction->platform_fee_amount > 0) {
    try {
        $this->walletService->debitWalletForCashPayment(  // ← تغيير هنا
            $transaction->driver,
            $transaction->platform_fee_amount,
            "Platform commission for cash payment - Trip #{$transaction->trip_id}",
            'Transaction',
            $transaction->id
        );
    } catch (\Exception $e) {
        // ... error handling ...
    }
}
```

---

### 5️⃣ **إضافة Endpoints في SettingsController**

**الملف:** `app/Http/Controllers/Admin/SettingsController.php`

**Endpoints المضافة:**

#### **GET /api/v1/admin/settings/max-driver-debt-limit**
- الحصول على الحد الأقصى للديون الحالي

#### **PUT /api/v1/admin/settings/max-driver-debt-limit**
- تحديث الحد الأقصى للديون
- **Request Body:**
  ```json
  {
    "max_driver_debt_limit": 50000
  }
  ```
- **Validation:** `required`, `numeric`, `min:0`
- **ملاحظة:** القيمة `0` تعني بدون حد (unlimited)

---

### 6️⃣ **إضافة Routes**

**الملف:** `routes/api/v1/routes.php`

**Routes المضافة:**
```php
Route::get('/settings/max-driver-debt-limit', [SettingsController::class, 'getMaxDriverDebtLimit']);
Route::put('/settings/max-driver-debt-limit', [SettingsController::class, 'updateMaxDriverDebtLimit']);
```

---

### 7️⃣ **إضافة التحقق في StoreTripOfferRequest**

**الملف:** `app/Http/Requests/Trip/StoreTripOfferRequest.php`

**التعديل:**
- في `authorize()`: إضافة التحقق من `canAcceptTrips()`
- إضافة `failedAuthorization()` لإرجاع رسالة خطأ مخصصة

**الكود:**
```php
// Check if driver can accept trips based on debt limit
$walletService = app(\App\Services\Payment\WalletService::class);
$wallet = $driver->wallet ?? $walletService->getOrCreateWallet($driver);
if (! $wallet->canAcceptTrips()) {
    // Driver has exceeded debt limit
    $this->merge(['debt_limit_exceeded' => true]);
    return false;
}

protected function failedAuthorization(): void
{
    if ($this->input('debt_limit_exceeded')) {
        throw new \Illuminate\Http\Exceptions\HttpResponseException(
            response()->json([
                'success' => false,
                'message' => trans('messages.driver_debt_limit_exceeded'),
            ], 403)
        );
    }

    parent::failedAuthorization();
}
```

---

### 8️⃣ **إضافة رسائل الخطأ**

**الملفات:**
- `lang/ar/messages.php`
- `lang/en/messages.php`

**الرسائل المضافة:**
```php
// العربية
'driver_debt_limit_exceeded' => 'لا يمكن قبول رحلة جديدة. لقد تجاوزت الحد الأقصى المسموح به للديون. يرجى سداد ديونك أولاً.',

// الإنجليزية
'driver_debt_limit_exceeded' => 'Cannot accept new trip. You have exceeded the maximum allowed debt limit. Please settle your debt first.',
```

---

### 9️⃣ **تحديث SettingsSeeder**

**الملف:** `database/seeders/SettingsSeeder.php`

**الإضافة:**
```php
// Max driver debt limit (default: 0 = unlimited)
Setting::updateOrCreate(
    ['key' => 'max_driver_debt_limit'],
    [
        'value' => '0',
        'type' => 'number',
        'description' => 'Maximum allowed debt limit for drivers (in currency). If driver debt exceeds this limit, they cannot accept new trips. Set to 0 to disable limit.',
    ]
);
```

---

## 🔄 كيف يعمل النظام

### **1. الدفع النقدي:**

```
1. العميل يدفع 100 IQD نقداً للسائق
2. السائق يستلم 100 IQD (في جيبه)
3. النظام يخصم 15 IQD (العمولة) من محفظة السائق
4. محفظة السائق: balance = -15 IQD (سالب)
```

### **2. التحقق من الحد:**

```
1. السائق يحاول قبول رحلة جديدة
2. النظام يتحقق من canAcceptTrips()
3. إذا كان debt < maxDebtLimit → يسمح
4. إذا كان debt >= maxDebtLimit → يمنع
```

### **3. مثال عملي:**

```
max_driver_debt_limit = 50000 IQD

السائق 1:
- balance = -30000 IQD
- canAcceptTrips() = true ✅ (30000 < 50000)

السائق 2:
- balance = -55000 IQD
- canAcceptTrips() = false ❌ (55000 >= 50000)
```

---

## 📊 API Endpoints

### **1. الحصول على الحد الأقصى للديون**

```http
GET /api/v1/admin/settings/max-driver-debt-limit
Authorization: Bearer {admin_token}
```

**Response:**
```json
{
  "success": true,
  "message": "Max driver debt limit retrieved successfully",
  "data": {
    "max_driver_debt_limit": 50000
  }
}
```

---

### **2. تحديث الحد الأقصى للديون**

```http
PUT /api/v1/admin/settings/max-driver-debt-limit
Authorization: Bearer {admin_token}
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

**ملاحظات:**
- القيمة `0` تعني بدون حد (unlimited debt allowed)
- القيمة يجب أن تكون `>= 0`

---

### **3. محاولة قبول رحلة (عند تجاوز الحد)**

```http
POST /api/v1/trips/{trip}/offers
Authorization: Bearer {driver_token}
Content-Type: application/json

{
  "offered_price": 100,
  "vehicle_id": 1
}
```

**Response (إذا تجاوز الحد):**
```json
{
  "success": false,
  "message": "Cannot accept new trip. You have exceeded the maximum allowed debt limit. Please settle your debt first."
}
```

**Status Code:** `403 Forbidden`

---

## 🎯 الإعدادات

### **القيمة الافتراضية:**
- `max_driver_debt_limit = 0` (بدون حد - unlimited)

### **كيفية التغيير:**
1. من خلال API: `PUT /api/v1/admin/settings/max-driver-debt-limit`
2. من خلال الداشبورد (إذا كان متوفراً)

---

## 📝 ملاحظات مهمة

1. **الرصيد السالب مسموح:** النظام يسمح بالرصيد السالب للدفع النقدي فقط
2. **الحد قابل للتعديل:** الأدمن يمكنه تعديل الحد من خلال API
3. **القيمة 0 = بدون حد:** إذا كانت القيمة `0`، لا يوجد قيود على الديون
4. **التحقق عند قبول العرض:** يتم التحقق فقط عند محاولة قبول رحلة جديدة
5. **الدفع عبر الإنترنت:** لا يتأثر بهذا النظام (يستخدم `debitWallet()` العادي)

---

## 🔍 الاختبار

### **سيناريو 1: بدون حد (unlimited)**
```
max_driver_debt_limit = 0
balance = -100000 IQD
canAcceptTrips() = true ✅
```

### **سيناريو 2: مع حد**
```
max_driver_debt_limit = 50000 IQD
balance = -30000 IQD
canAcceptTrips() = true ✅ (30000 < 50000)
```

### **سيناريو 3: تجاوز الحد**
```
max_driver_debt_limit = 50000 IQD
balance = -55000 IQD
canAcceptTrips() = false ❌ (55000 >= 50000)
```

---

## ✅ الملفات المعدلة

1. ✅ `app/Services/Settings/SettingsService.php`
2. ✅ `app/Models/DriverWallet.php`
3. ✅ `app/Services/Payment/WalletService.php`
4. ✅ `app/Services/Payment/TransactionService.php`
5. ✅ `app/Http/Controllers/Admin/SettingsController.php`
6. ✅ `routes/api/v1/routes.php`
7. ✅ `app/Http/Requests/Trip/StoreTripOfferRequest.php`
8. ✅ `lang/ar/messages.php`
9. ✅ `lang/en/messages.php`
10. ✅ `database/seeders/SettingsSeeder.php`

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-26  
**آخر تحديث:** 2025-01-26




