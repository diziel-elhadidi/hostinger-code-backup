# شرح تفصيلي كامل لدورة الدفع (Payment Cycle) - بالعربي

## 📋 نظرة عامة

النظام يدعم **طريقتين** للدفع:

1. **الدفع عبر المحفظة/الإنترنت (Wallet/Online Payment)** ✅ **يعمل بشكل صحيح**
2. **الدفع النقدي (Cash Payment)** ⚠️ **غير مكتمل - الجزء الناقص**

---

## 🔄 الطريقة الأولى: الدفع عبر المحفظة/الإنترنت (Wallet/Online Payment)

### سير العمل الكامل (Complete Flow)

#### 1️⃣ إنشاء الرحلة (Trip Creation)
```
- العميل ينشئ رحلة
- base_price = سعر الرحلة الأساسي (مثال: 100 IQD)
- payment_status = unpaid
```

#### 2️⃣ قبول الرحلة من السائق (Trip Accepted)
```
- السائق يقبل الرحلة
- النظام ينشئ Transaction تلقائياً:
  ├─ status = pending
  ├─ payment_status (للرحلة) = pending
  ├─ amount = base_price = 100 IQD
  ├─ platform_fee_percentage = 15% (من config)
  ├─ platform_fee_amount = 100 × 15% = 15 IQD
  └─ driver_earnings = 100 - 15 = 85 IQD
```

**الكود المسؤول:** `TripService::acceptOffer()` → `TransactionService::createPaymentTransaction()`

#### 3️⃣ بدء عملية الدفع (Initiate Payment)

**Endpoint:** `POST /api/v1/payments/initiate`

**العميل يختار طريقة الدفع:**
- `credit_card` أو `debit_card` أو `wallet`

**ما يحدث:**
```
1. TransactionService::processPayment()
2. Transaction.status → processing
3. إرسال الطلب لبوابة الدفع (QiCard Gateway)
4. العميل يتم توجيهه لصفحة الدفع
```

**الكود المسؤول:** `PaymentController::initiate()` → `TransactionService::processPayment()`

#### 4️⃣ إتمام الدفع (Payment Completed)

**الطريقتان:**

**أ) Webhook من بوابة الدفع:**
```
POST /api/v1/payments/webhook/qicard
```

**ب) Callback بعد الدفع:**
```
GET /api/v1/payments/callback/{transaction}
```

**ما يحدث عند إتمام الدفع:**

```
✅ TransactionService::completeTransaction()
   ├─ 1. Transaction.status → completed
   ├─ 2. Trip.payment_status → paid
   ├─ 3. WalletService::creditWallet()
   │   └─ driver_wallet.balance += driver_earnings (85 IQD)
   └─ 4. CouponService::recordUsage() (إن وُجد كوبون)
```

**الكود المسؤول:** `PaymentController::webhook()` / `callback()` → `TransactionService::completeTransaction()`

#### 5️⃣ الحسابات المالية (Financial Calculations)

**مثال عملي بدون كوبون:**
```
base_price = 100 IQD
platform_fee_percentage = 15%
platform_fee_amount = 100 × 15% = 15 IQD
driver_earnings = 100 - 15 = 85 IQD
final_amount = 100 IQD (ما يدفعه العميل)

✅ العميل دفع: 100 IQD (عبر البوابة)
✅ السائق استلم في محفظته: +85 IQD
✅ النظام خصم العمولة: 15 IQD (قبل التحويل للسائق)
```

**مثال عملي مع كوبون:**
```
base_price = 100 IQD
coupon discount = 10 IQD
final_amount = 100 - 10 = 90 IQD (ما يدفعه العميل)

platform_fee_amount = 15 IQD (يُحسب من base_price، قبل الخصم)
driver_earnings = 85 IQD (يُحسب من base_price، قبل الخصم)

✅ العميل دفع: 90 IQD (عبر البوابة)
✅ السائق استلم في محفظته: +85 IQD
✅ النظام خصم العمولة: 15 IQD
```

**ملاحظة مهمة:** العمولة تُحسب دائماً من `base_price` (قبل خصم الكوبون)، والسائق يستلم دائماً `driver_earnings` المحسوبة من `base_price`.

#### 6️⃣ حالة محفظة السائق (Driver Wallet Status)

**قبل الدفع:**
```
driver_wallet.balance = 500 IQD
```

**بعد الدفع:**
```
driver_wallet.balance = 500 + 85 = 585 IQD ✅
driver_wallet.total_earnings += 85 IQD
```

**السجلات المضافة:**
```
wallet_transactions:
- type = credit
- amount = 85 IQD
- description = "Earnings from trip #123"
```

---

## ⚠️ الطريقة الثانية: الدفع النقدي (Cash Payment) - **الجزء الناقص**

### سير العمل الحالي (Current Flow) - **غير مكتمل**

#### 1️⃣ إنشاء الرحلة (Trip Creation)
```
- نفس الخطوة الأولى ✅
```

#### 2️⃣ قبول الرحلة من السائق (Trip Accepted)
```
- نفس الخطوة الثانية ✅
- Transaction يُنشأ بنفس الطريقة ✅
```

#### 3️⃣ اختيار طريقة الدفع النقدي (Select Cash Payment)

**المشكلة الحالية:**
```
❌ النظام يحاول إرسال الدفع النقدي لبوابة الدفع (خطأ!)
❌ لا يوجد معالجة خاصة للدفع النقدي
❌ payment_method = cash موجود في Enum لكن غير مستخدم بشكل صحيح
```

#### 4️⃣ إتمام الرحلة والدفع النقدي (Trip Completion & Cash Payment)
```
- العميل يدفع للسائق نقداً مباشرة ✅
- السائق يكمل الرحلة ✅
```

**المشكلة:**
```
❌ Transaction.status يبقى pending أو processing
❌ لا يتم خصم العمولة من محفظة السائق
❌ Trip.payment_status يبقى pending
```

### سير العمل المطلوب (Required Flow) - **ما يجب أن يحدث**

#### 1️⃣ قبول الرحلة (Trip Accepted) - ✅ **موجود**
```
نفس الخطوة الحالية - لا تغيير
```

#### 2️⃣ اختيار طريقة الدفع النقدي (Select Cash Payment)

**Endpoint:** `POST /api/v1/payments/initiate`

**Request:**
```json
{
  "trip_id": 123,
  "payment_method": "cash"  // ← اختيار الدفع النقدي
}
```

**ما يجب أن يحدث:**
```
✅ Transaction.payment_method = cash
✅ Transaction.status = pending (لا يتم إرسال لبوابة الدفع!)
✅ النظام ينتظر تأكيد الدفع النقدي
```

**الكود المطلوب:**
```php
// في PaymentController::initiate()
if ($request->payment_method === PaymentMethod::Cash->value) {
    // لا يتم إرسال لبوابة الدفع
    // فقط تحديث payment_method
    // انتظار تأكيد الدفع النقدي
}
```

#### 3️⃣ إتمام الرحلة والدفع النقدي (Trip Completion & Cash Payment)

**العميل يدفع للسائق نقداً:**
```
✅ العميل يعطي السائق المبلغ نقداً
✅ السائق يستلم المبلغ كاملاً
```

**مثال:**
```
final_amount = 90 IQD (بعد خصم الكوبون إن وُجد)
العميل دفع: 90 IQD نقداً للسائق ✅
```

#### 4️⃣ تأكيد الدفع النقدي (Confirm Cash Payment) - ⚠️ **غير موجود**

**الخيارات المتاحة:**

**أ) Endpoint منفصل:**
```
POST /api/v1/payments/cash/confirm
Body: {
  "transaction_id": 123
}
```

**ب) تلقائياً عند إكمال الرحلة:**
```
POST /api/v1/trips/{trip}/complete
→ إذا payment_method = cash → تأكيد تلقائي
```

**ج) كلاهما (الأفضل):**
```
- Endpoint منفصل للسائق لتأكيد الدفع قبل إكمال الرحلة
- أو تلقائياً عند إكمال الرحلة إذا لم يتم التأكيد مسبقاً
```

#### 5️⃣ معالجة الدفع النقدي (Process Cash Payment) - ⚠️ **غير موجود**

**ما يجب أن يحدث عند تأكيد الدفع النقدي:**

```
✅ TransactionService::completeCashPayment()
   ├─ 1. التحقق: payment_method === cash
   ├─ 2. Transaction.status → completed
   ├─ 3. Trip.payment_status → paid
   ├─ 4. WalletService::debitWallet() ⚠️ **هذا الجزء الناقص!**
   │   └─ driver_wallet.balance -= platform_fee_amount (15 IQD)
   └─ 5. CouponService::recordUsage() (إن وُجد كوبون)
```

**الكود المطلوب:**
```php
// في TransactionService
public function completeCashPayment(Transaction $transaction): void
{
    // التحقق من أن طريقة الدفع = cash
    if ($transaction->payment_method !== PaymentMethod::Cash) {
        throw new InvalidArgumentException('Transaction is not a cash payment');
    }
    
    // تحديث Transaction
    $transaction->update([
        'status' => Status::Completed,
        'processed_at' => now(),
    ]);
    
    // تحديث Trip
    $transaction->trip->update([
        'payment_status' => PaymentStatus::Paid,
    ]);
    
    // ⚠️ **الجزء الناقص:** خصم العمولة من محفظة السائق
    if ($transaction->driver_id && $transaction->platform_fee_amount > 0) {
        $this->walletService->debitWallet(
            $transaction->driver,
            $transaction->platform_fee_amount,
            "Platform commission for cash payment - Trip #{$transaction->trip_id}",
            'Transaction',
            $transaction->id
        );
    }
    
    // تسجيل استخدام الكوبون (إن وُجد)
    // ...
}
```

#### 6️⃣ الحسابات المالية (Financial Calculations)

**مثال عملي بدون كوبون:**
```
base_price = 100 IQD
platform_fee_percentage = 15%
platform_fee_amount = 15 IQD
final_amount = 100 IQD (ما يدفعه العميل)

✅ العميل دفع: 100 IQD نقداً للسائق
✅ السائق استلم: 100 IQD (في جيبه)
⚠️ النظام يجب أن يخصم: 15 IQD (من محفظة السائق)
```

**مثال عملي مع كوبون:**
```
base_price = 100 IQD
coupon discount = 10 IQD
final_amount = 90 IQD (ما يدفعه العميل)

platform_fee_amount = 15 IQD (يُحسب من base_price)

✅ العميل دفع: 90 IQD نقداً للسائق
✅ السائق استلم: 90 IQD (في جيبه)
⚠️ النظام يجب أن يخصم: 15 IQD (من محفظة السائق)
```

#### 7️⃣ حالة محفظة السائق (Driver Wallet Status) - ⚠️ **هذا الجزء الناقص**

**قبل الدفع:**
```
driver_wallet.balance = 500 IQD
```

**بعد الدفع النقدي:**
```
driver_wallet.balance = 500 - 15 = 485 IQD ⚠️
```

**السجلات المضافة:**
```
wallet_transactions:
- type = debit
- amount = 15 IQD
- description = "Platform commission for cash payment - Trip #123"
```

**السبب:**
- السائق استلم المبلغ كاملاً نقداً من العميل (90 IQD)
- لذلك يجب خصم العمولة (15 IQD) من محفظة السائق
- **الصافي للسائق:** 90 IQD (نقداً) - 15 IQD (عمولة) = 75 IQD ✅

---

## 📊 مقارنة بين الطريقتين

| العنصر | الدفع عبر المحفظة ✅ | الدفع النقدي ⚠️ |
|--------|-------------------|--------------|
| **ما يدفعه العميل** | `final_amount` عبر البوابة | `final_amount` نقداً للسائق |
| **ما يستلمه السائق مباشرة** | لا شيء | `final_amount` نقداً |
| **platform_fee_amount** | يُخصم قبل التحويل | **يجب خصمه من محفظة السائق** ⚠️ |
| **التغيير في محفظة السائق** | `balance += driver_earnings` ✅ | `balance -= platform_fee_amount` ⚠️ |
| **driver_earnings** | يُضاف للمحفظة | السائق استلم المبلغ نقداً |
| **Gateway** | يتم إرسال لبوابة الدفع | **لا يتم إرسال لبوابة الدفع** ⚠️ |
| **Webhook/Callback** | موجود | **غير موجود - غير مطلوب** |
| **التأكيد** | تلقائي من بوابة الدفع | **يدوي أو تلقائي عند إكمال الرحلة** ⚠️ |
| **الحالة الحالية** | ✅ يعمل بشكل صحيح | ❌ **غير موجود/غير مكتمل** |

---

## 🔍 ملخص المشكلة

### ❌ المشكلة الحالية:

1. **الدفع النقدي غير مدعوم بشكل صحيح:**
   - النظام يحاول إرسال الدفع النقدي لبوابة الدفع (خطأ!)
   - لا يوجد معالجة خاصة للدفع النقدي
   - `payment_method = cash` موجود لكن غير مستخدم

2. **لا يتم خصم العمولة من محفظة السائق:**
   - عند الدفع النقدي، السائق يستلم المبلغ كاملاً
   - لكن النظام لا يخصم `platform_fee_amount` من محفظة السائق
   - هذا الجزء **مفقود تماماً**

3. **Transaction يبقى في حالة pending:**
   - لا يتم تحديث `Transaction.status` إلى `completed`
   - لا يتم تحديث `Trip.payment_status` إلى `paid`

### ✅ الحل المطلوب:

1. **إضافة معالجة خاصة للدفع النقدي:**
   - عند اختيار `payment_method = cash`، لا يتم إرسال لبوابة الدفع
   - فقط تحديث `Transaction.payment_method = cash`

2. **إضافة وظيفة `completeCashPayment()`:**
   - في `TransactionService`
   - تحديث `Transaction.status = completed`
   - تحديث `Trip.payment_status = paid`
   - **خصم `platform_fee_amount` من محفظة السائق** ⚠️
   - تسجيل استخدام الكوبون (إن وُجد)

3. **إضافة آلية التأكيد:**
   - Endpoint منفصل: `POST /payments/cash/confirm`
   - أو تلقائياً عند إكمال الرحلة
   - أو كلاهما (الأفضل)

---

## 📝 مثال عملي كامل للدفع النقدي

### السيناريو:
```
- سعر الرحلة: 100 IQD
- العمولة: 15% (15 IQD)
- كوبون خصم: 10 IQD
- طريقة الدفع: نقدي (Cash)
```

### الخطوات:

#### 1. إنشاء الرحلة
```
Trip:
- base_price = 100 IQD
- payment_status = unpaid
```

#### 2. قبول الرحلة
```
Transaction:
- status = pending
- amount = 100 IQD
- platform_fee_amount = 15 IQD
- driver_earnings = 85 IQD
- final_amount = 90 IQD (بعد الخصم)
```

#### 3. اختيار الدفع النقدي
```
POST /api/v1/payments/initiate
{
  "trip_id": 123,
  "payment_method": "cash"
}

Transaction:
- payment_method = cash ✅
- status = pending (لا يتم إرسال لبوابة الدفع)
```

#### 4. العميل يدفع للسائق
```
العميل → السائق: 90 IQD نقداً ✅
```

#### 5. السائق يكمل الرحلة
```
POST /api/v1/trips/123/complete

→ النظام يستدعي completeCashPayment() تلقائياً
```

#### 6. معالجة الدفع النقدي
```
✅ Transaction.status → completed
✅ Trip.payment_status → paid
⚠️ driver_wallet.balance -= 15 IQD
```

### النتيجة النهائية:

```
محفظة السائق قبل: 500 IQD
العميل دفع للسائق: +90 IQD (نقداً)
النظام خصم العمولة: -15 IQD (من المحفظة)
──────────────────────────────────────
محفظة السائق بعد: 500 - 15 = 485 IQD

إجمالي ما استلمه السائق:
= 90 IQD (نقداً) - 15 IQD (عمولة)
= 75 IQD صافي ✅
```

**ملاحظة:** السائق استلم 90 IQD نقداً، وخصم النظام 15 IQD من محفظته، فالصافي = 75 IQD. هذا صحيح لأن العمولة تُحسب من `base_price` (100 IQD) وليس من `final_amount` (90 IQD).

---

## 🎯 الخلاصة

### ✅ ما يعمل بشكل صحيح:
1. الدفع عبر المحفظة/الإنترنت يعمل بشكل كامل
2. حسابات العمولة والأرباح صحيحة
3. إضافة المبالغ لمحفظة السائق تعمل بشكل صحيح
4. تسجيل استخدام الكوبون يعمل

### ❌ ما هو ناقص:
1. **معالجة الدفع النقدي:**
   - لا يوجد معالجة خاصة عند اختيار `payment_method = cash`
   - النظام يحاول إرسال لبوابة الدفع (خطأ!)

2. **خصم العمولة من محفظة السائق:**
   - عند الدفع النقدي، يجب خصم `platform_fee_amount` من محفظة السائق
   - هذا الجزء **مفقود تماماً**

3. **تأكيد الدفع النقدي:**
   - لا يوجد endpoint أو آلية لتأكيد الدفع النقدي
   - Transaction يبقى في حالة `pending`

### 🔧 ما يجب إضافته:

1. **في `PaymentController::initiate()`:**
   - إضافة معالجة خاصة لـ `payment_method = cash`
   - عدم إرسال لبوابة الدفع عند الدفع النقدي

2. **في `TransactionService`:**
   - إضافة وظيفة `completeCashPayment()`
   - خصم `platform_fee_amount` من محفظة السائق

3. **في `PaymentController` أو `TripService`:**
   - إضافة endpoint لتأكيد الدفع النقدي
   - أو ربط تلقائي عند إكمال الرحلة

4. **في `TripService::complete()`:**
   - إذا `payment_method = cash` ولم يتم التأكيد → تأكيد تلقائي

---

## 📌 الملفات التي يجب تعديلها:

1. `app/Services/Payment/TransactionService.php`
   - إضافة `completeCashPayment()` method

2. `app/Http/Controllers/Payment/PaymentController.php`
   - تعديل `initiate()` method
   - إضافة `confirmCashPayment()` method (اختياري)

3. `app/Services/Trip/TripService.php`
   - تعديل `complete()` method (للتأكيد التلقائي)

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-26
**آخر تحديث:** 2025-01-26



