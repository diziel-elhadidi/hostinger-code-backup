# شرح دورة الدفع بالكامل - Payment Cycle

## 📋 نظرة عامة

دورة الدفع تبدأ من إنشاء الرحلة وتنتهي بإتمام الدفع واعتماد السائق. خليني أشرحلك كل خطوة بالتفصيل.

---

## 🔄 الدورة الكاملة - خطوة بخطوة

### الخطوة 1️⃣: العميل ينشئ رحلة (Trip Creation)

```
العميل → POST /api/v1/trips
{
  "pickup_address": "شارع الرشيد",
  "destination_address": "المطار",
  "base_price": 10000
}

النتيجة:
- رحلة جديدة (trip) بتم إنشاؤها
- status = "pending" (في انتظار عروض السائقين)
- payment_status = "unpaid" (لم يتم الدفع بعد)
- transaction_id = null (لا توجد معاملة بعد)
```

**مثال:**
- الرحلة رقم: `1`
- السعر: `10000` دينار
- الحالة: `pending`

---

### الخطوة 2️⃣: العميل يطبق كوبون (اختياري) - Coupon Application

```
العميل → POST /api/v1/trips/1/apply-coupon
{
  "code": "SAVE20"
}

النتيجة:
- كوبون خصم 20% يطبق
- final_price = 8000 (بدل 10000)
- discount_amount = 2000
- coupon_id = 5
```

**مثال:**
- السعر الأصلي: `10000`
- الخصم: `2000`
- السعر النهائي: `8000`

---

### الخطوة 3️⃣: السائق يعرض عرض (Driver Offer)

```
السائق → POST /api/v1/trips/1/offers
{
  "price": 8000,
  "estimated_arrival_time": "2025-01-28 10:00:00"
}

النتيجة:
- عرض جديد من السائق
- trip.status = "pending" (لا يزال في انتظار القبول)
```

---

### الخطوة 4️⃣: العميل يقبل العرض → **معاملة تلقائياً تُنشأ** ⭐

```
العميل → POST /api/v1/trips/1/offers/{offer_id}/accept

ما يحدث تلقائياً:
1. trip.status = "accepted" (تم قبول العرض)
2. accepted_driver_id = 10 (السائق المقبول)
3. **معاملة جديدة تُنشأ تلقائياً** ⭐
4. trip.payment_status = "pending" (في انتظار الدفع)
```

**المعاملة الجديدة:**
```json
{
  "id": 100,
  "transaction_number": "TXN-20250127-ABC12345",  // ← هذا هو reference_number
  "trip_id": 1,
  "user_id": 1,
  "driver_id": 10,
  "type": "payment",
  "status": "pending",
  "amount": 10000,           // السعر الأصلي
  "final_amount": 8000,      // السعر بعد الخصم
  "discount_amount": 2000,   // قيمة الخصم
  "platform_fee_amount": 1500,  // رسوم المنصة (15%)
  "driver_earnings": 8500,   // ما سيحصل عليه السائق
  "payment_gateway_transaction_id": null  // ← سيتم ملؤه لاحقاً
}
```

**ملاحظة مهمة:** في هذه المرحلة:
- ✅ المعاملة موجودة
- ✅ `transaction_number` موجود (reference_number)
- ❌ `payment_gateway_transaction_id` = null (لم يتم الدفع بعد)

---

### الخطوة 5️⃣: العميل يبدأ عملية الدفع (Payment Initiation)

```
العميل → POST /api/v1/payments/initiate
{
  "trip_id": 1,
  "payment_method": "credit_card",
  "payment_gateway": "qicard"
}

ما يحدث:
1. النظام يرسل request لـ QiCard API
2. QiCard يرجع response فيه:
   {
     "paymentId": "PAY-QICARD-123456789",  // ← هذا هو payment_id
     "formUrl": "https://payment-gateway.com/form/..."
   }
3. النظام يحفظ paymentId في قاعدة البيانات
```

**النتيجة:**
```json
{
  "success": true,
  "data": {
    "transaction": {
      "id": 100,
      "status": "processing",  // تغير من pending إلى processing
      "payment_gateway_transaction_id": "PAY-QICARD-123456789"  // ← تم حفظه الآن
    },
    "form_url": "https://payment-gateway.com/form/PAY-QICARD-123456789"
  }
}
```

**الآن:**
- ✅ `transaction_number` = "TXN-20250127-ABC12345" (reference_number)
- ✅ `payment_gateway_transaction_id` = "PAY-QICARD-123456789" (payment_id)

---

### الخطوة 6️⃣: العميل يدفع على بوابة الدفع (User Payment)

```
1. التطبيق يوجه العميل إلى form_url
2. العميل يدخل بيانات البطاقة على صفحة QiCard
3. العميل يكمل الدفع
4. QiCard يعالج الدفع
```

**ما يحدث في QiCard:**
- معالجة الدفع
- التحقق من البطاقة (3DS إذا لزم الأمر)
- النجاح أو الفشل

---

### الخطوة 7️⃣: QiCard يرسل Webhook (Webhook Processing) ⭐

```
QiCard → POST /api/v1/payments/webhook/qicard
{
  "paymentId": "PAY-QICARD-123456789",  // payment_id
  "requestId": "TXN-20250127-ABC12345",  // reference_number
  "status": "SUCCESS",
  "amount": 8000
}

ما يحدث في النظام:
1. النظام يبحث عن المعاملة باستخدام paymentId أو requestId
2. إذا status = "SUCCESS":
   - transaction.status = "completed"
   - trip.payment_status = "paid"
   - driver_wallet.balance += 8500 (driver_earnings)
   - coupon.used_count += 1 (إذا كان هناك كوبون)
   - user_coupon_usages record يُنشأ
```

**النتيجة:**
```json
{
  "transaction": {
    "id": 100,
    "status": "completed",
    "payment_gateway_transaction_id": "PAY-QICARD-123456789",
    "processed_at": "2025-01-27 12:00:00"
  },
  "trip": {
    "payment_status": "paid"
  },
  "driver_wallet": {
    "balance": 8500
  }
}
```

**ملاحظة:** Webhook يتم إرساله **تلقائياً** من QiCard بعد معالجة الدفع.

---

### الخطوة 8️⃣: العميل يرجع للتطبيق (Callback)

```
QiCard → GET /api/v1/payments/callback/100?status=SUCCESS&paymentId=PAY-QICARD-123456789

ما يحدث:
1. النظام يتحقق من حالة الدفع من QiCard
2. إذا كان webhook تم معالجته بالفعل، يرجع الحالة الحالية
3. إذا لم يتم معالجته بعد، يكمل المعاملة
4. يرجع النتيجة للعميل
```

**النتيجة:**
```json
{
  "success": true,
  "data": {
    "transaction": {
      "id": 100,
      "status": "completed",
      "payment_status": "paid"
    }
  }
}
```

**ملاحظة:** Callback هو للعميل عشان يعرف نتيجة الدفع. Webhook هو اللي بيكمل المعاملة فعلياً.

---

### الخطوة 9️⃣: السائق يبدأ الرحلة (Trip Start)

```
السائق → POST /api/v1/trips/1/start

النتيجة:
- trip.status = "started"
- trip.started_at = "2025-01-28 10:00:00"
- trip.payment_status = "paid" (لا يتغير)
```

---

### الخطوة 🔟: السائق يكمل الرحلة (Trip Completion)

```
السائق → POST /api/v1/trips/1/complete

النتيجة:
- trip.status = "completed"
- trip.completed_at = "2025-01-28 11:00:00"
- trip.payment_status = "paid" (لا يتغير)
```

**ملاحظة:** الدفع تم بالفعل في الخطوة 7. لا يوجد دفع إضافي هنا.

---

## 📊 ملخص البيانات المهمة

### في قاعدة البيانات:

**جدول `transactions`:**
```sql
SELECT 
    id,                                    -- 100
    transaction_number,                    -- "TXN-20250127-ABC12345" (reference_number)
    payment_gateway_transaction_id,        -- "PAY-QICARD-123456789" (payment_id)
    status,                                -- "completed"
    amount,                                -- 10000
    final_amount,                          -- 8000
    driver_earnings,                       -- 8500
    processed_at                           -- "2025-01-27 12:00:00"
FROM transactions
WHERE id = 100;
```

### للبنك:

**البيانات المطلوبة:**
1. **payment_id** = `payment_gateway_transaction_id` = "PAY-QICARD-123456789"
2. **reference_number** = `transaction_number` = "TXN-20250127-ABC12345"

---

## 🔄 المخطط الكامل

```
1. إنشاء رحلة
   ↓
2. تطبيق كوبون (اختياري)
   ↓
3. عرض السائق
   ↓
4. قبول العرض → معاملة تُنشأ (reference_number موجود)
   ↓
5. بدء الدفع → payment_id يُحفظ
   ↓
6. الدفع على QiCard
   ↓
7. Webhook من QiCard → المعاملة تكتمل
   ↓
8. Callback للعميل
   ↓
9. بدء الرحلة
   ↓
10. إتمام الرحلة
```

---

## ⚠️ حالات خاصة

### حالة 1: الدفع فشل

```
Webhook من QiCard:
{
  "status": "FAILED"
}

النتيجة:
- transaction.status = "failed"
- trip.payment_status = "unpaid"
- العميل يمكنه إعادة المحاولة
```

### حالة 2: استرجاع المبلغ (Refund)

```
Admin → POST /api/v1/transactions/100/refund
{
  "amount": 8000,
  "reason": "إلغاء الرحلة"
}

النتيجة:
- معاملة استرجاع جديدة تُنشأ
- driver_wallet.balance -= 8500
- transaction.status = "refunded"
- trip.payment_status = "refunded"
```

---

## 🎯 الخلاصة

### payment_id و reference_number:

1. **reference_number** (`transaction_number`):
   - يُنشأ في **الخطوة 4** (عند قبول العرض)
   - مثال: "TXN-20250127-ABC12345"
   - موجود في نظامنا فقط

2. **payment_id** (`payment_gateway_transaction_id`):
   - يُحفظ في **الخطوة 5** (عند بدء الدفع)
   - يأتي من QiCard API response
   - مثال: "PAY-QICARD-123456789"
   - موجود في QiCard ونحفظه في نظامنا

### للبنك:

- **payment_id**: للربط مع QiCard
- **reference_number**: للربط مع نظامنا
- الاثنين مربوطين ببعض في جدول `transactions`

---

## 📝 ملاحظات مهمة

1. **Webhook مهم جداً:** هو اللي بيكمل المعاملة فعلياً
2. **Callback للعميل:** عشان يعرف نتيجة الدفع
3. **payment_id و reference_number:** الاثنين لازم يكونوا موجودين للبنك
4. **المعاملة تُنشأ تلقائياً:** عند قبول العرض، مش عند الدفع

---

**نهاية الشرح**


