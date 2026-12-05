# شرح تفصيلي: كيف تعمل طرق الدفع والنسبة/القيمة التي تُخصم من السائق

## 📋 نظرة عامة

هذا الملف يشرح بالتفصيل:
1. كيف تعمل طريقة الدفع النقدي (Cash Payment)
2. كيف تعمل طريقة الدفع عبر الجيتواي (Gateway Payment)
3. **أين يتم تحديد النسبة/القيمة التي تُخصم من السائق**
4. كيف يتم حسابها وخصمها

---

## 🎯 الجزء الأول: أين يتم تحديد النسبة/القيمة التي تُخصم من السائق

### ⚙️ الإعدادات (Configuration)

**الملف:** `config/payment.php`

```php
return [
    /*
    |--------------------------------------------------------------------------
    | Platform Fee Configuration
    |--------------------------------------------------------------------------
    |
    | These values determine how much commission the platform takes from
    | each transaction. You can set either a percentage or a fixed amount.
    |
    */

    'platform_fee_percentage' => env('PLATFORM_FEE_PERCENTAGE', 15),
    'platform_fee_fixed' => env('PLATFORM_FEE_FIXED', 0),
    
    // ...
];
```

**الشرح:**
- `platform_fee_percentage`: النسبة المئوية للعمولة (مثال: 15 = 15%)
- `platform_fee_fixed`: القيمة الثابتة للعمولة (مثال: 10 = 10 IQD)
- **حالياً:** النظام يستخدم فقط `platform_fee_percentage` (15%)
- **المكان:** ملف `.env` أو `config/payment.php`

**ملف `.env`:**
```
PLATFORM_FEE_PERCENTAGE=15
PLATFORM_FEE_FIXED=0
```

### 📝 ملاحظة مهمة:

**حالياً النظام يستخدم فقط `platform_fee_percentage`، وليس `platform_fee_fixed`.**

**الكود الحالي:**
```php
// في TransactionService::createPaymentTransaction()
$platformFeePercentage = config('payment.platform_fee_percentage', 15);
$platformFeeAmount = ($trip->base_price * $platformFeePercentage) / 100;
```

**لإضافة دعم للقيمة الثابتة أيضاً:**
```php
// يمكن تعديل الكود ليكون:
$platformFeePercentage = config('payment.platform_fee_percentage', 15);
$platformFeeFixed = config('payment.platform_fee_fixed', 0);

if ($platformFeeFixed > 0) {
    $platformFeeAmount = $platformFeeFixed; // قيمة ثابتة
} else {
    $platformFeeAmount = ($trip->base_price * $platformFeePercentage) / 100; // نسبة مئوية
}
```

**لكن حالياً:** النظام يستخدم فقط النسبة المئوية.

---

## 🔄 الجزء الثاني: كيف يتم حساب العمولة

### 📍 المكان: `TransactionService::createPaymentTransaction()`

**الكود:**
```php
// Calculate platform fee based on base_price (before discount)
$platformFeePercentage = config('payment.platform_fee_percentage', 15);
$platformFeeAmount = ($trip->base_price * $platformFeePercentage) / 100;

// Calculate driver earnings based on base_price (before discount)
$driverEarnings = $trip->base_price - $platformFeeAmount;
```

**الشرح:**
1. يتم جلب النسبة من `config/payment.php` (افتراضي: 15%)
2. يتم حساب `platform_fee_amount` = `base_price × 15%`
3. يتم حساب `driver_earnings` = `base_price - platform_fee_amount`

**مثال:**
```
base_price = 100 IQD
platform_fee_percentage = 15%
platform_fee_amount = 100 × 15% = 15 IQD
driver_earnings = 100 - 15 = 85 IQD
```

**ملاحظة مهمة:**
- العمولة تُحسب دائماً من `base_price` (قبل خصم الكوبون)
- حتى لو كان هناك كوبون، العمولة لا تتغير
- `driver_earnings` تُحسب أيضاً من `base_price` (قبل خصم الكوبون)

---

## 💵 الطريقة الأولى: الدفع النقدي (Cash Payment)

### 📝 السايكل الكامل:

#### **1. قبول الرحلة (Trip Acceptance)**

**Endpoint:** `POST /api/v1/trips/{trip}/accept-offer`

**ما يحدث:**
- السائق يقبل الرحلة
- **النظام ينشئ Transaction تلقائياً:**
  - `status` = `pending`
  - `amount` = `base_price` = 100 IQD (مثال)
  - `platform_fee_percentage` = 15% (من config)
  - `platform_fee_amount` = 15 IQD (100 × 15%)
  - `driver_earnings` = 85 IQD (100 - 15)
  - `final_amount` = 100 IQD (أو أقل إن وُجد كوبون)
  - `payment_method` = `null` (لم يتم اختيار بعد)
  - `payment_status` (للرحلة) = `pending`

**الكود المسؤول:**
```php
// في TripService::acceptOffer()
$this->transactionService->createPaymentTransaction($trip, $trip->coupon);

// في TransactionService::createPaymentTransaction()
$platformFeePercentage = config('payment.platform_fee_percentage', 15);
$platformFeeAmount = ($trip->base_price * $platformFeePercentage) / 100;
$driverEarnings = $trip->base_price - $platformFeeAmount;
```

---

#### **2. اختيار طريقة الدفع النقدي**

**Endpoint:** `POST /api/v1/payments/initiate`

**Request:**
```json
{
  "trip_id": 123,
  "payment_method": "cash"
}
```

**ما يحدث:**
- العميل يختار طريقة الدفع النقدي
- **النظام يحدث Transaction:**
  - `payment_method` = `cash` ✅
  - `status` = `pending` ✅
  - **لا يتم إرسال لبوابة الدفع** ✅

**الكود المسؤول:**
```php
// في PaymentController::initiate()
if ($paymentMethod === \App\Enums\Payment\Method::Cash->value) {
    $transaction->update([
        'payment_method' => \App\Enums\Payment\Method::Cash,
        'status' => \App\Enums\Transaction\Status::Pending,
    ]);
    
    return ApiResponse::success([...], 'Cash payment method selected...');
}
```

---

#### **3. بدء الرحلة (Start Trip)**

**Endpoint:** `POST /api/v1/trips/{trip}/start`

**ما يحدث:**
- السائق يبدأ الرحلة
- `Trip.status` = `started`
- لا تغيير في الدفع

---

#### **4. إكمال الرحلة (Complete Trip)**

**Endpoint:** `POST /api/v1/trips/{trip}/complete`

**ما يحدث:**
- السائق يكمل الرحلة
- **النظام يتحقق تلقائياً:**
  - إذا `payment_method` = `cash` و `status` = `pending`:
    - يتم استدعاء `TransactionService::completeCashPayment()` ✅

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

#### **5. إكمال الدفع النقدي (Complete Cash Payment)**

**الوظيفة:** `TransactionService::completeCashPayment()`

**ما يحدث:**
1. `Transaction.status` = `completed` ✅
2. `Trip.payment_status` = `paid` ✅
3. **خصم `platform_fee_amount` من محفظة السائق** ⚠️ **هذا الجزء المهم!**
4. تسجيل استخدام الكوبون (إن وُجد) ✅

**الكود المسؤول:**
```php
// في TransactionService::completeCashPayment()
// IMPORTANT: Deduct platform fee from driver's wallet
if ($transaction->driver_id && $transaction->platform_fee_amount > 0) {
    $this->walletService->debitWallet(
        $transaction->driver,
        $transaction->platform_fee_amount,  // ← هذا المبلغ يُخصم من المحفظة
        "Platform commission for cash payment - Trip #{$transaction->trip_id}",
        'Transaction',
        $transaction->id
    );
}
```

**الشرح:**
- `$transaction->platform_fee_amount` = 15 IQD (تم حسابها عند إنشاء Transaction)
- يتم استدعاء `WalletService::debitWallet()` لخصم هذا المبلغ من محفظة السائق
- **المبلغ المُخصم = `platform_fee_amount` = `base_price × platform_fee_percentage / 100`**

---

#### **6. الحسابات النهائية للدفع النقدي**

**مثال بدون كوبون:**
```
base_price = 100 IQD
platform_fee_percentage = 15% (من config)
platform_fee_amount = 100 × 15% = 15 IQD

✅ العميل دفع: 100 IQD نقداً للسائق
✅ السائق استلم: 100 IQD (في جيبه)
✅ النظام خصم: 15 IQD (من محفظة السائق)
```

**محفظة السائق:**
```
قبل الدفع: balance = 500 IQD
بعد الدفع: balance = 500 - 15 = 485 IQD ✅
```

**سجل معاملة المحفظة:**
```
wallet_transactions:
- type = debit
- amount = 15 IQD  ← هذا هو platform_fee_amount
- description = "Platform commission for cash payment - Trip #123"
- balance_before = 500 IQD
- balance_after = 485 IQD
```

**مثال مع كوبون:**
```
base_price = 100 IQD
coupon discount = 10 IQD
final_amount = 90 IQD (ما يدفعه العميل)
platform_fee_amount = 15 IQD (يُحسب من base_price، قبل الخصم)

✅ العميل دفع: 90 IQD نقداً للسائق
✅ السائق استلم: 90 IQD (في جيبه)
✅ النظام خصم: 15 IQD (من محفظة السائق)
```

**ملاحظة مهمة:**
- العمولة تُحسب دائماً من `base_price` (100 IQD)
- حتى لو كان هناك كوبون، العمولة لا تتغير (15 IQD)
- السائق استلم 90 IQD نقداً، والنظام خصم 15 IQD من محفظته

---

## 💳 الطريقة الثانية: الدفع عبر الجيتواي (Gateway Payment)

### 📝 السايكل الكامل:

#### **1-2. نفس الخطوات (قبول الرحلة، اختيار طريقة الدفع)**

**لكن:** `payment_method` = `credit_card` أو `debit_card` أو `wallet`

---

#### **3. اختيار طريقة الدفع عبر الجيتواي**

**Endpoint:** `POST /api/v1/payments/initiate`

**Request:**
```json
{
  "trip_id": 123,
  "payment_method": "credit_card",
  "payment_gateway": "qicard"
}
```

**ما يحدث:**
- العميل يختار طريقة الدفع عبر الإنترنت
- **النظام يحدث Transaction:**
  - `payment_method` = `credit_card`
  - `status` = `processing`
  - يتم إرسال الطلب لبوابة الدفع
  - يتم إرجاع `form_url` للتوجيه

**الكود المسؤول:**
```php
// في PaymentController::initiate()
$paymentInitiation = $this->transactionService->processPayment($transaction, $paymentData);

// في TransactionService::processPayment()
$transaction->update([
    'status' => Status::Processing,
    'payment_method' => $paymentData['payment_method'],
    'payment_gateway' => $gatewayName,
]);

$gatewayService = $this->getGatewayService($gatewayName);
$gatewayResponse = $gatewayService->createPayment($transaction, [...]);
```

---

#### **4. العميل يتم توجيهه لصفحة الدفع**

- العميل يتم توجيهه لـ `form_url`
- العميل يدخل بيانات الدفع
- العميل يؤكد الدفع

---

#### **5. Callback من بوابة الدفع**

**Endpoint:** `GET /api/v1/payments/callback/{transaction}?status=SUCCESS&paymentId=PAY123`

**ما يحدث:**
- بوابة الدفع توجه العميل للـ callback URL
- **النظام يتحقق من حالة الدفع:**
  - إذا `status` = `SUCCESS`:
    - يتم استدعاء `TransactionService::completeTransaction()`

**الكود المسؤول:**
```php
// في PaymentController::callback()
if ($mappedStatus === 'completed') {
    $this->transactionService->completeTransaction($transaction, $gatewayStatus);
}
```

---

#### **6. إكمال الدفع عبر الجيتواي (Complete Transaction)**

**الوظيفة:** `TransactionService::completeTransaction()`

**ما يحدث:**
1. `Transaction.status` = `completed` ✅
2. `Trip.payment_status` = `paid` ✅
3. **إضافة `driver_earnings` لمحفظة السائق** ⚠️ **هذا الجزء المهم!**
4. تسجيل استخدام الكوبون (إن وُجد) ✅

**الكود المسؤول:**
```php
// في TransactionService::completeTransaction()
// Credit driver wallet if driver exists and not already credited
if ($transaction->driver_id && $transaction->driver_earnings > 0) {
    $this->walletService->creditWallet(
        $transaction->driver,
        $transaction,
        $transaction->driver_earnings  // ← هذا المبلغ يُضاف للمحفظة
    );
}
```

**الشرح:**
- `$transaction->driver_earnings` = 85 IQD (تم حسابها عند إنشاء Transaction)
- يتم استدعاء `WalletService::creditWallet()` لإضافة هذا المبلغ لمحفظة السائق
- **المبلغ المُضاف = `driver_earnings` = `base_price - platform_fee_amount`**

---

#### **7. Webhook من بوابة الدفع (كاحتياطي)**

**Endpoint:** `POST /api/v1/payments/webhook/{gateway}`

**ما يحدث:**
- بوابة الدفع ترسل webhook لتأكيد الدفع
- يتم نفس المعالجة كما في Callback

---

#### **8. الحسابات النهائية للدفع عبر الجيتواي**

**مثال بدون كوبون:**
```
base_price = 100 IQD
platform_fee_percentage = 15% (من config)
platform_fee_amount = 100 × 15% = 15 IQD
driver_earnings = 100 - 15 = 85 IQD
final_amount = 100 IQD (ما يدفعه العميل)

✅ العميل دفع: 100 IQD (عبر البوابة)
✅ السائق استلم: +85 IQD (في محفظته)
✅ النظام خصم: 15 IQD (قبل التحويل للسائق)
```

**محفظة السائق:**
```
قبل الدفع: balance = 500 IQD
بعد الدفع: balance = 500 + 85 = 585 IQD ✅
```

**سجل معاملة المحفظة:**
```
wallet_transactions:
- type = credit
- amount = 85 IQD  ← هذا هو driver_earnings
- description = "Earnings from trip #123"
- balance_before = 500 IQD
- balance_after = 585 IQD
```

**مثال مع كوبون:**
```
base_price = 100 IQD
coupon discount = 10 IQD
final_amount = 90 IQD (ما يدفعه العميل)
platform_fee_amount = 15 IQD (يُحسب من base_price، قبل الخصم)
driver_earnings = 85 IQD (يُحسب من base_price، قبل الخصم)

✅ العميل دفع: 90 IQD (عبر البوابة)
✅ السائق استلم: +85 IQD (في محفظته)
✅ النظام خصم: 15 IQD (قبل التحويل للسائق)
```

**ملاحظة مهمة:**
- العمولة تُحسب دائماً من `base_price` (100 IQD)
- `driver_earnings` تُحسب أيضاً من `base_price` (85 IQD)
- العميل يدفع فقط `final_amount` (90 IQD بعد الخصم)
- لكن السائق يستلم دائماً `driver_earnings` (85 IQD)

---

## 📊 مقارنة بين الطريقتين

### الحسابات:

| العنصر | الدفع النقدي | الدفع عبر الجيتواي |
|--------|-------------|-------------------|
| **base_price** | 100 IQD | 100 IQD |
| **platform_fee_percentage** | 15% (من config) | 15% (من config) |
| **platform_fee_amount** | 15 IQD (100 × 15%) | 15 IQD (100 × 15%) |
| **driver_earnings** | 85 IQD (100 - 15) | 85 IQD (100 - 15) |
| **final_amount** | 100 IQD (أو 90 IQD مع كوبون) | 100 IQD (أو 90 IQD مع كوبون) |
| **ما يدفعه العميل** | final_amount نقداً | final_amount عبر البوابة |
| **ما يستلمه السائق مباشرة** | final_amount نقداً | لا شيء (كل شيء في المحفظة) |
| **التغيير في المحفظة** | `balance -= 15 IQD` | `balance += 85 IQD` |
| **المبلغ المُخصم/المُضاف** | `platform_fee_amount` (15 IQD) | `driver_earnings` (85 IQD) |

---

## 🎯 الخلاصة

### أين يتم تحديد النسبة/القيمة:

1. **الملف:** `config/payment.php` أو `.env`
2. **المتغيرات:**
   - `PLATFORM_FEE_PERCENTAGE` = 15 (النسبة المئوية)
   - `PLATFORM_FEE_FIXED` = 0 (القيمة الثابتة - غير مستخدمة حالياً)

### متى يتم حسابها:

1. **عند قبول الرحلة:** في `TransactionService::createPaymentTransaction()`
   - `platform_fee_amount` = `base_price × platform_fee_percentage / 100`
   - `driver_earnings` = `base_price - platform_fee_amount`

### كيف يتم خصمها/إضافتها:

1. **للدفع النقدي:** في `TransactionService::completeCashPayment()`
   - يتم خصم `platform_fee_amount` من محفظة السائق
   - `WalletService::debitWallet()` → `balance -= platform_fee_amount`

2. **للدفع عبر الجيتواي:** في `TransactionService::completeTransaction()`
   - يتم إضافة `driver_earnings` لمحفظة السائق
   - `WalletService::creditWallet()` → `balance += driver_earnings`

### ملاحظات مهمة:

1. **العمولة تُحسب دائماً من `base_price`** (قبل خصم الكوبون)
2. **النسبة الحالية:** 15% (من config)
3. **القيمة الثابتة:** غير مستخدمة حالياً
4. **للتغيير:** عدل `PLATFORM_FEE_PERCENTAGE` في `.env`

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-26
**آخر تحديث:** 2025-01-26



