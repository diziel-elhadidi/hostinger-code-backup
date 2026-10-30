# شرح تفصيلي لدورة الدفع (Payment Cycle)

## نظرة عامة

النظام الحالي يدعم طريقتين للدفع:

1. **الدفع عبر المحفظة/الإنترنت (Wallet/Online Payment)**
2. **الدفع النقدي (Cash Payment)**

---

## الطريقة الأولى: الدفع عبر المحفظة/الإنترنت

### سير العمل (Flow)

#### 1. قبول الرحلة (Trip Accepted)
- السائق يقبل الرحلة
- النظام ينشئ `Transaction` بحالة `Pending`
- `payment_status` للرحلة = `pending`

#### 2. بدء عملية الدفع (Initiate Payment)
- العميل يختار طريقة الدفع (credit_card, debit_card, wallet)
- النظام يستدعي `TransactionService::processPayment()`
- حالة الـ Transaction → `Processing`
- يتم إرسال الطلب لبوابة الدفع (Payment Gateway)
- العميل يتم توجيهه لصفحة الدفع

#### 3. إتمام الدفع (Payment Completed)
- بوابة الدفع ترسل Webhook أو Callback
- النظام يستدعي `TransactionService::completeTransaction()`
- يتم تنفيذ الخطوات التالية:
  
  ```
  ✅ Transaction.status → completed
  ✅ Trip.payment_status → paid
  ✅ Driver Wallet: يُضاف driver_earnings (balance += driver_earnings)
  ✅ Coupon Usage: يتم تسجيل استخدام الكوبون (إن وُجد)
  ```

#### 4. الحسابات (Calculations)

```
base_price = 100 IQD (سعر الرحلة الأصلي)
platform_fee_percentage = 15% (من الإعدادات)
platform_fee_amount = base_price × 15% = 15 IQD
driver_earnings = base_price - platform_fee_amount = 85 IQD

إذا كان هناك كوبون:
discount_amount = 10 IQD
final_amount = base_price - discount_amount = 90 IQD (ما يدفعه العميل)

لكن:
- platform_fee_amount = 15 IQD (يُحسب من base_price)
- driver_earnings = 85 IQD (يُحسب من base_price)
- العميل يدفع فقط 90 IQD (بعد الخصم)
```

#### 5. ما يحدث في محفظة السائق

```
قبل الدفع: balance = 500 IQD
بعد الدفع: balance = 500 + 85 = 585 IQD ✅
```

**ملاحظة مهمة:** في هذه الطريقة، النظام يضيف `driver_earnings` لمحفظة السائق لأن العميل دفع عبر البوابة، والنظام خصم العمولة من المبلغ قبل تحويله للسائق.

---

## الطريقة الثانية: الدفع النقدي (Cash Payment) ⚠️ **الجزء الناقص**

### سير العمل المطلوب (Required Flow)

#### 1. قبول الرحلة (Trip Accepted)
- السائق يقبل الرحلة
- النظام ينشئ `Transaction` بحالة `Pending`
- `payment_method` = `cash`
- `payment_status` للرحلة = `pending`

#### 2. إتمام الرحلة والدفع النقدي (Trip Completion & Cash Payment)
- العميل يدفع للسائق نقداً مباشرة
- السائق يكمل الرحلة
- **النظام يحتاج لتأكيد الدفع النقدي**

#### 3. تأكيد الدفع النقدي (Confirm Cash Payment) ⚠️ **غير موجود حالياً**

المطلوب إنشاء endpoint أو آلية لتأكيد الدفع النقدي:

```
POST /payments/cash/confirm
Body: {
  "transaction_id": 123,
  "trip_id": 456
}
```

أو يمكن أن يكون تلقائياً عند إكمال الرحلة.

#### 4. معالجة الدفع النقدي (Process Cash Payment) ⚠️ **غير موجود حالياً**

عند تأكيد الدفع النقدي، يجب تنفيذ الخطوات التالية:

```
✅ Transaction.status → completed
✅ Transaction.payment_method → cash
✅ Trip.payment_status → paid
⚠️ Driver Wallet: يُخصم platform_fee_amount (balance -= platform_fee_amount) ⚠️
✅ Coupon Usage: يتم تسجيل استخدام الكوبون (إن وُجد)
```

#### 5. الحسابات (Calculations)

```
base_price = 100 IQD
platform_fee_percentage = 15%
platform_fee_amount = 15 IQD
driver_earnings = 85 IQD

العميل دفع نقداً للسائق = 100 IQD (أو final_amount إن كان هناك كوبون)

مثال مع كوبون:
base_price = 100 IQD
discount_amount = 10 IQD
final_amount = 90 IQD (ما دفعه العميل نقداً للسائق)

platform_fee_amount = 15 IQD (يُحسب من base_price)
```

#### 6. ما يجب أن يحدث في محفظة السائق ⚠️

```
قبل الدفع: balance = 500 IQD
العميل دفع للسائق نقداً = 90 IQD (بعد الخصم)
بعد الدفع: balance = 500 - 15 = 485 IQD ⚠️

يتم خصم platform_fee_amount من محفظة السائق!
```

**السبب:** السائق استلم المبلغ كاملاً نقداً من العميل (90 IQD)، لذلك يجب خصم العمولة (15 IQD) من محفظة السائق.

---

## المقارنة بين الطريقتين

| العنصر | الدفع عبر المحفظة | الدفع النقدي |
|--------|-------------------|--------------|
| **ما يدفعه العميل** | final_amount (عبر البوابة) | final_amount (نقداً للسائق) |
| **platform_fee_amount** | يُخصم قبل تحويل المبلغ | **يجب خصمه من محفظة السائق** ⚠️ |
| **driver_earnings** | يُضاف لمحفظة السائق | السائق استلم المبلغ نقداً |
| **التغيير في محفظة السائق** | `balance += driver_earnings` | `balance -= platform_fee_amount` ⚠️ |
| **الحالة الحالية** | ✅ يعمل بشكل صحيح | ❌ **غير موجود/غير مكتمل** |

---

## ما يجب إضافته (Missing Implementation)

### 1. وظيفة جديدة في TransactionService

```php
/**
 * Complete cash payment transaction.
 * 
 * When customer pays driver cash, deduct platform fee from driver's wallet
 * instead of crediting driver earnings.
 */
public function completeCashPayment(Transaction $transaction): void
{
    // Check if payment method is cash
    if ($transaction->payment_method !== PaymentMethod::Cash) {
        throw new \InvalidArgumentException('Transaction is not a cash payment');
    }

    DB::transaction(function () use ($transaction) {
        // Lock transaction
        $transaction = Transaction::where('id', $transaction->id)
            ->lockForUpdate()
            ->first();

        // Check if already completed
        if ($transaction->status === Status::Completed) {
            return;
        }

        // Update transaction
        $transaction->update([
            'status' => Status::Completed,
            'processed_at' => now(),
        ]);

        // Update trip payment status
        if ($transaction->trip) {
            $transaction->trip->update([
                'payment_status' => \App\Enums\Payment\Status::Paid,
            ]);
        }

        // ⚠️ IMPORTANT: Deduct platform fee from driver's wallet
        if ($transaction->driver_id && $transaction->platform_fee_amount > 0) {
            try {
                $this->walletService->debitWallet(
                    $transaction->driver,
                    $transaction->platform_fee_amount,
                    "Platform commission for cash payment - Trip #{$transaction->trip_id}",
                    'Transaction',
                    $transaction->id
                );
            } catch (\Exception $e) {
                Log::error('Failed to deduct platform fee from driver wallet', [
                    'transaction_id' => $transaction->id,
                    'driver_id' => $transaction->driver_id,
                    'platform_fee_amount' => $transaction->platform_fee_amount,
                    'error' => $e->getMessage(),
                ]);
                throw $e; // Re-throw because this is critical
            }
        }

        // Record coupon usage if coupon was used
        if ($transaction->coupon_id && $transaction->trip) {
            try {
                app(CouponService::class)->recordUsage(
                    $transaction->user,
                    $transaction->coupon,
                    $transaction->trip,
                    $transaction->discount_amount
                );
            } catch (\Exception $e) {
                Log::error('Failed to record coupon usage', [
                    'transaction_id' => $transaction->id,
                    'coupon_id' => $transaction->coupon_id,
                    'error' => $e->getMessage(),
                ]);
                // Don't throw - coupon usage is not critical for cash payment
            }
        }
    });
}
```

### 2. Endpoint جديد في PaymentController

```php
/**
 * Confirm cash payment (called when driver confirms customer paid cash).
 */
public function confirmCashPayment(Request $request): JsonResponse
{
    $request->validate([
        'transaction_id' => 'required|exists:transactions,id',
    ]);

    $transaction = $this->transactionService->getById($request->transaction_id);

    // Check if transaction belongs to authenticated driver
    if ($transaction->driver_id !== $request->user()->driver->id) {
        return ApiResponse::error('Unauthorized', 403);
    }

    // Check if payment method is cash
    if ($transaction->payment_method !== PaymentMethod::Cash) {
        return ApiResponse::error('Transaction is not a cash payment', 422);
    }

    // Check if already completed
    if ($transaction->status === Status::Completed) {
        return ApiResponse::error('Payment already confirmed', 422);
    }

    try {
        $this->transactionService->completeCashPayment($transaction);
        
        $transaction->refresh();
        $transaction->load(['user', 'driver.user', 'trip', 'coupon']);

        return ApiResponse::success([
            'transaction' => new TransactionResource($transaction),
            'status' => $transaction->status->value,
            'payment_status' => $transaction->trip?->payment_status?->value,
        ], 'Cash payment confirmed successfully');
    } catch (\Exception $e) {
        Log::error('Failed to confirm cash payment', [
            'transaction_id' => $transaction->id,
            'error' => $e->getMessage(),
        ]);

        return ApiResponse::error('Failed to confirm cash payment: ' . $e->getMessage(), 500);
    }
}
```

### 3. تعديل PaymentController::initiate()

```php
public function initiate(InitiatePaymentRequest $request): JsonResponse
{
    // ... existing code ...

    // If payment method is cash, complete immediately without gateway
    if ($request->payment_method === PaymentMethod::Cash->value) {
        try {
            $this->transactionService->completeCashPayment($transaction);
            
            $transaction->refresh();
            $transaction->load(['user', 'driver.user', 'trip', 'coupon']);

            return ApiResponse::success([
                'transaction' => new TransactionResource($transaction),
                'payment_data' => [
                    'transaction_id' => $transaction->id,
                    'status' => 'completed',
                ],
            ], 'Cash payment completed successfully');
        } catch (\Exception $e) {
            return ApiResponse::error('Failed to process cash payment: ' . $e->getMessage(), 500);
        }
    }

    // Continue with gateway payment for non-cash methods
    // ... existing code ...
}
```

### 4. أو: ربط تلقائي عند إكمال الرحلة

يمكن أن يكون التأكيد تلقائياً عند إكمال السائق للرحلة (في TripService::completeTrip):

```php
public function completeTrip(Trip $trip, Driver $driver): Trip
{
    // ... existing code to complete trip ...

    // If payment method is cash and not yet confirmed, confirm it
    if ($trip->primaryTransaction 
        && $trip->primaryTransaction->payment_method === PaymentMethod::Cash
        && $trip->primaryTransaction->status !== Status::Completed) {
        try {
            $this->transactionService->completeCashPayment($trip->primaryTransaction);
        } catch (\Exception $e) {
            Log::error('Failed to auto-confirm cash payment on trip completion', [
                'trip_id' => $trip->id,
                'transaction_id' => $trip->primaryTransaction->id,
                'error' => $e->getMessage(),
            ]);
        }
    }

    return $trip;
}
```

---

## ملخص المشكلة

### المشكلة الحالية:
❌ **الدفع النقدي غير مدعوم بشكل صحيح**
- لا يوجد معالجة خاصة للدفع النقدي
- النظام يحاول إرسال الدفع النقدي لبوابة الدفع (وهذا خطأ)
- لا يتم خصم العمولة من محفظة السائق

### الحل المطلوب:
✅ **إضافة معالجة خاصة للدفع النقدي**
1. عند اختيار طريقة الدفع "cash"، لا يتم إرسال الطلب لبوابة الدفع
2. يتم إنشاء Transaction مع `payment_method = cash`
3. عند تأكيد الدفع النقدي (يدوياً أو تلقائياً عند إكمال الرحلة):
   - Transaction.status → completed
   - Trip.payment_status → paid
   - **خصم platform_fee_amount من محفظة السائق** ⚠️
   - تسجيل استخدام الكوبون (إن وُجد)

---

## مثال عملي كامل

### السيناريو:
- سعر الرحلة: 100 IQD
- العمولة: 15%
- كوبون خصم: 10 IQD
- طريقة الدفع: نقدي (Cash)

### الحسابات:
```
base_price = 100 IQD
platform_fee_percentage = 15%
platform_fee_amount = 15 IQD
discount_amount = 10 IQD
final_amount = 90 IQD (ما يدفعه العميل)
```

### ما يحدث:
1. العميل يدفع 90 IQD نقداً للسائق ✅
2. السائق يكمل الرحلة ✅
3. النظام يؤكد الدفع النقدي ✅
4. **النظام يخصم 15 IQD من محفظة السائق** ⚠️

### النتيجة:
```
محفظة السائق قبل: 500 IQD
العميل دفع للسائق: +90 IQD (نقداً)
النظام خصم العمولة: -15 IQD (من المحفظة)
محفظة السائق بعد: 500 - 15 = 485 IQD
```

**إجمالي ما استلمه السائق:** 90 IQD (نقداً) - 15 IQD (عمولة) = 75 IQD صافي ✅

---

## الخلاصة

الجزء الناقص هو **معالجة الدفع النقدي** حيث يجب:
1. عدم إرسال الدفع النقدي لبوابة الدفع
2. تأكيد الدفع النقدي (يدوياً أو تلقائياً)
3. **خصم platform_fee_amount من محفظة السائق** (وليس إضافة driver_earnings)

البقية من النظام يعمل بشكل صحيح! ✅
