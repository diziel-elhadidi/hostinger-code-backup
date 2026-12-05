# 🔄 السايكل الكامل للدفع النقدي (Cash Payment Complete Cycle)

**التاريخ:** 2025-01-26  
**الحالة:** ✅ **مكتمل ومحدث**

---

## 📋 نظرة عامة

هذا الملف يوضح السايكل الكامل للدفع النقدي بعد التعديلات الأخيرة التي تسمح ببدء الرحلة للدفع النقدي حتى لو كان `payment_status = pending`.

### ✅ التعديلات الجديدة

1. **تعديل `Trip::canBeStarted()`**: يسمح ببدء الرحلة للدفع النقدي حتى لو كان `payment_status = pending`
2. **تحديث `TripService::start()`**: تحميل `primaryTransaction` قبل التحقق من إمكانية بدء الرحلة
3. **الدفع النقدي هو الافتراضي**: إذا لم يتم اختيار طريقة الدفع (`payment_method = null`)، يتم التعامل معها كدفع نقدي

---

## 🔄 السايكل الكامل بالتفصيل

### **1️⃣ إنشاء الرحلة (Trip Creation)**

**Endpoint:** `POST /api/v1/trips`

**ما يحدث:**
- العميل ينشئ رحلة جديدة
- `Trip.status` = `pending`
- `Trip.payment_status` = `unpaid`
- `Trip.base_price` = سعر الرحلة (مثال: 100 IQD)

**الحالة:**
```
Trip:
  - status: pending
  - payment_status: unpaid
  - base_price: 100 IQD
```

---

### **2️⃣ قبول العرض (Accept Offer)**

**Endpoint:** `POST /api/v1/trips/{trip}/accept-offer`

**ما يحدث:**
1. السائق يقبل الرحلة
2. **النظام ينشئ Transaction تلقائياً:**
   - `Transaction.status` = `pending`
   - `Transaction.payment_method` = `null` (لم يتم اختيار بعد)
   - `Transaction.amount` = `base_price` = 100 IQD
   - `Transaction.platform_fee_percentage` = 15% (من config)
   - `Transaction.platform_fee_amount` = 15 IQD (100 × 15%)
   - `Transaction.driver_earnings` = 85 IQD (100 - 15)
   - `Transaction.final_amount` = 100 IQD (أو أقل إن وُجد كوبون)
3. `Trip.status` = `accepted`
4. `Trip.payment_status` = `pending`

**الحالة:**
```
Trip:
  - status: accepted
  - payment_status: pending
  
Transaction:
  - status: pending
  - payment_method: null
  - amount: 100 IQD
  - platform_fee_amount: 15 IQD
  - driver_earnings: 85 IQD
  - final_amount: 100 IQD
```

**الكود المسؤول:**
```php
// في TripService::acceptOffer()
if (! $trip->primaryTransaction) {
    $this->transactionService->createPaymentTransaction($trip, $trip->coupon);
}
```

---

### **3️⃣ اختيار طريقة الدفع النقدي (اختياري)**

**Endpoint:** `POST /api/v1/payments/initiate`

**Request:**
```json
{
  "trip_id": 123,
  "payment_method": "cash"
}
```

**ملاحظة:** هذا الخطوة **اختيارية** إذا كان الدفع النقدي هو الافتراضي. يمكن تخطيها والانتقال مباشرة لبدء الرحلة.

**ما يحدث:**
- العميل يختار طريقة الدفع النقدي (أو يتم افتراضها)
- **النظام يحدث Transaction:**
  - `Transaction.payment_method` = `cash` ✅
  - `Transaction.status` = `pending` ✅
  - **لا يتم إرسال لبوابة الدفع** ✅

**الحالة:**
```
Transaction:
  - status: pending
  - payment_method: cash
  - amount: 100 IQD
  - platform_fee_amount: 15 IQD
  - driver_earnings: 85 IQD
  - final_amount: 100 IQD
```

**الكود المسؤول:**
```php
// في PaymentController::initiate()
if ($paymentMethod === \App\Enums\Payment\Method::Cash->value) {
    $transaction->update([
        'payment_method' => \App\Enums\Payment\Method::Cash,
        'status' => \App\Enums\Transaction\Status::Pending,
    ]);
}
```

---

### **4️⃣ بدء الرحلة (Start Trip)** ⭐ **التعديل الجديد**

**Endpoint:** `POST /api/v1/trips/{trip}/start`

**ما يحدث:**
- السائق يبدأ الرحلة
- **النظام يتحقق من إمكانية البدء:**
  - ✅ `Trip.status` = `accepted`
  - ✅ **للدفع النقدي:** `payment_method = cash` (أو `null`) و `payment_status = pending` → **يسمح بالبدء** ✅
  - ✅ **للدفع عبر الإنترنت:** `payment_status = paid` → يسمح بالبدء
- `Trip.status` = `started`
- `Trip.started_at` = timestamp

**الحالة:**
```
Trip:
  - status: started
  - payment_status: pending (لا يزال pending للدفع النقدي)
  - started_at: 2025-01-26 10:00:00
  
Transaction:
  - status: pending
  - payment_method: cash (أو null)
```

**الكود المسؤول:**
```php
// في Trip::canBeStarted()
public function canBeStarted(): bool
{
    if ($this->status !== Status::Accepted) {
        return false;
    }

    // For online payments, payment must be completed
    if ($this->payment_status === PaymentStatus::Paid) {
        return true;
    }

    // For cash payments, allow starting trip with pending payment status
    $transaction = $this->primaryTransaction;
    if ($transaction && $transaction->payment_method === \App\Enums\Payment\Method::Cash) {
        return $this->payment_status === PaymentStatus::Pending;
    }

    // If payment method is not set (null), treat as cash (default)
    if ($transaction && $transaction->payment_method === null) {
        return $this->payment_status === PaymentStatus::Pending;
    }

    return false;
}
```

**الفرق عن السابق:**
- ❌ **قبل التعديل:** كان يطلب `payment_status = paid` دائماً
- ✅ **بعد التعديل:** يسمح ببدء الرحلة للدفع النقدي حتى لو كان `payment_status = pending`

---

### **5️⃣ إكمال الرحلة (Complete Trip)**

**Endpoint:** `POST /api/v1/trips/{trip}/complete`

**ما يحدث:**
1. السائق يكمل الرحلة
2. `Trip.status` = `completed`
3. **النظام يتحقق تلقائياً من طريقة الدفع:**
   - إذا `payment_method` = `cash` و `status` = `pending`:
     - يتم استدعاء `TransactionService::completeCashPayment()` تلقائياً ✅

**الحالة قبل الإكمال:**
```
Trip:
  - status: started
  - payment_status: pending
  
Transaction:
  - status: pending
  - payment_method: cash
```

**الحالة بعد الإكمال:**
```
Trip:
  - status: completed
  - payment_status: paid ✅
  
Transaction:
  - status: completed ✅
  - payment_method: cash
```

**الكود المسؤول:**
```php
// في TripService::complete()
if ($trip->primaryTransaction
    && $trip->primaryTransaction->payment_method === \App\Enums\Payment\Method::Cash
    && $trip->primaryTransaction->status !== \App\Enums\Transaction\Status::Completed) {
    $this->transactionService->completeCashPayment($trip->primaryTransaction);
}
```

---

### **6️⃣ إكمال الدفع النقدي (Complete Cash Payment)**

**الوظيفة:** `TransactionService::completeCashPayment()`

**ما يحدث:**
1. ✅ `Transaction.status` = `completed`
2. ✅ `Trip.payment_status` = `paid`
3. ✅ **خصم `platform_fee_amount` من محفظة السائق** ⚠️ **هذا الجزء المهم!**
4. ✅ تسجيل استخدام الكوبون (إن وُجد)

**الكود المسؤول:**
```php
// في TransactionService::completeCashPayment()
public function completeCashPayment(Transaction $transaction): void
{
    // Check if payment method is cash
    if ($transaction->payment_method !== PaymentMethod::Cash) {
        throw new \InvalidArgumentException('Transaction is not a cash payment');
    }

    // Prevent duplicate processing
    if ($transaction->status === Status::Completed) {
        return;
    }

    DB::transaction(function () use ($transaction) {
        // Update transaction
        $transaction->update([
            'status' => Status::Completed,
            'processed_at' => now(),
        ]);

        // Update trip payment status
        $transaction->trip->update([
            'payment_status' => \App\Enums\Payment\Status::Paid,
        ]);

        // ⚠️ IMPORTANT: Deduct platform fee from driver's wallet
        if ($transaction->driver_id && $transaction->platform_fee_amount > 0) {
            $this->walletService->debitWallet(
                $transaction->driver,
                $transaction->platform_fee_amount,
                "Platform commission for cash payment - Trip #{$transaction->trip_id}",
                'Transaction',
                $transaction->id
            );
        }

        // Record coupon usage if exists
        if ($transaction->coupon_id) {
            // ... coupon usage logic ...
        }
    });
}
```

---

## 💰 الحسابات المالية النهائية

### **مثال بدون كوبون:**

```
base_price = 100 IQD
platform_fee_percentage = 15%
platform_fee_amount = 15 IQD (100 × 15%)
driver_earnings = 85 IQD (100 - 15)
final_amount = 100 IQD

✅ العميل دفع: 100 IQD نقداً للسائق
✅ السائق استلم: 100 IQD (في جيبه)
✅ النظام خصم: 15 IQD (من محفظة السائق)
```

**النتيجة:**
- العميل: دفع 100 IQD
- السائق: استلم 100 IQD نقداً، لكن تم خصم 15 IQD من محفظته
- السائق الصافي: 85 IQD (100 - 15)
- المنصة: 15 IQD (من محفظة السائق)

---

### **مثال مع كوبون:**

```
base_price = 100 IQD
discount_amount = 10 IQD
final_amount = 90 IQD (100 - 10)
platform_fee_percentage = 15%
platform_fee_amount = 15 IQD (يُحسب من base_price، وليس final_amount)
driver_earnings = 85 IQD (100 - 15)

✅ العميل دفع: 90 IQD نقداً للسائق
✅ السائق استلم: 90 IQD (في جيبه)
✅ النظام خصم: 15 IQD (من محفظة السائق)
```

**النتيجة:**
- العميل: دفع 90 IQD (بعد خصم الكوبون)
- السائق: استلم 90 IQD نقداً، لكن تم خصم 15 IQD من محفظته
- السائق الصافي: 75 IQD (90 - 15)
- المنصة: 15 IQD (من محفظة السائق)

**ملاحظة مهمة:** `platform_fee_amount` يُحسب من `base_price` وليس من `final_amount`، حتى لو كان هناك كوبون.

---

## 📊 جدول الحالات (State Table)

| المرحلة | Trip.status | Trip.payment_status | Transaction.status | Transaction.payment_method | يمكن البدء؟ |
|---------|-------------|---------------------|-------------------|---------------------------|-------------|
| 1. إنشاء الرحلة | `pending` | `unpaid` | - | - | ❌ |
| 2. قبول العرض | `accepted` | `pending` | `pending` | `null` | ✅ (نقدي افتراضي) |
| 3. اختيار الدفع النقدي | `accepted` | `pending` | `pending` | `cash` | ✅ |
| 4. بدء الرحلة | `started` | `pending` | `pending` | `cash` | - |
| 5. إكمال الرحلة | `completed` | `paid` | `completed` | `cash` | - |

---

## 🔍 الفرق بين الدفع النقدي والدفع عبر الإنترنت

| الميزة | الدفع عبر الإنترنت | الدفع النقدي |
|--------|-------------------|--------------|
| **بدء الرحلة** | يتطلب `payment_status = paid` | يسمح بـ `payment_status = pending` ✅ |
| **إتمام الدفع** | عند الدفع عبر البوابة | عند إكمال الرحلة ✅ |
| **Gateway** | يتم إرسال لبوابة الدفع | لا يتم إرسال ✅ |
| **Webhook** | موجود | غير موجود ✅ |
| **العمولة** | تُضاف للمحفظة | **تُخصم من المحفظة** ⚠️ |

---

## ✅ ملخص التعديلات

### **1. تعديل `Trip::canBeStarted()`**

**قبل:**
```php
public function canBeStarted(): bool
{
    if ($this->status !== Status::Accepted) {
        return false;
    }
    return $this->payment_status === PaymentStatus::Paid;
}
```

**بعد:**
```php
public function canBeStarted(): bool
{
    if ($this->status !== Status::Accepted) {
        return false;
    }

    // For online payments, payment must be completed
    if ($this->payment_status === PaymentStatus::Paid) {
        return true;
    }

    // For cash payments, allow starting trip with pending payment status
    $transaction = $this->primaryTransaction;
    if ($transaction && $transaction->payment_method === \App\Enums\Payment\Method::Cash) {
        return $this->payment_status === PaymentStatus::Pending;
    }

    // If payment method is not set (null), treat as cash (default)
    if ($transaction && $transaction->payment_method === null) {
        return $this->payment_status === PaymentStatus::Pending;
    }

    return false;
}
```

### **2. تحديث `TripService::start()`**

**قبل:**
```php
public function start(Trip $trip, ?User $user = null): Trip
{
    if (! $trip->start()) {
        throw new TripStateException(trans('messages.trip_cannot_be_started'));
    }
    // ...
}
```

**بعد:**
```php
public function start(Trip $trip, ?User $user = null): Trip
{
    // Load primaryTransaction before checking if trip can be started
    if (! $trip->relationLoaded('primaryTransaction')) {
        $trip->load('primaryTransaction');
    }

    if (! $trip->start()) {
        throw new TripStateException(trans('messages.trip_cannot_be_started'));
    }

    $trip = $trip->fresh(['user', 'acceptedDriver.user', 'acceptedVehicle', 'offers', 'primaryTransaction']);
    // ...
}
```

---

## 🎯 النتيجة النهائية

✅ **الآن يمكن للسائق بدء الرحلة للدفع النقدي حتى لو كان `payment_status = pending`**

✅ **الدفع النقدي هو الافتراضي** - إذا لم يتم اختيار طريقة الدفع (`payment_method = null`)، يتم التعامل معها كدفع نقدي

✅ **الدفع يُكمل تلقائياً عند إكمال الرحلة**

✅ **العمولة تُخصم من محفظة السائق تلقائياً**

---

## 📝 ملاحظات مهمة

1. **الدفع النقدي هو الافتراضي**: إذا لم يتم اختيار طريقة الدفع، يتم افتراض أنها نقدية
2. **لا حاجة لاختيار طريقة الدفع**: يمكن تخطي خطوة `/payments/initiate` والانتقال مباشرة لبدء الرحلة
3. **العمولة تُخصم من المحفظة**: عند الدفع النقدي، العمولة تُخصم من محفظة السائق وليس تُضاف
4. **الدفع يُكمل تلقائياً**: عند إكمال الرحلة، يتم إكمال الدفع النقدي تلقائياً

---

**آخر تحديث:** 2025-01-26




