# 📋 جميع Endpoints للدفع النقدي والسايكل الكامل

## 🎯 نظرة عامة

هذا الملف يوضح جميع الـ endpoints المتعلقة بالدفع (النقدي والمحفظة) والسايكل الكامل بالتفصيل.

---

## 📍 جميع Payment Endpoints

### 1️⃣ **Payment Endpoints (للعميل)**

#### ✅ **1. Initiate Payment (بدء عملية الدفع)**
```
POST /api/v1/payments/initiate
```

**الوصف:** بدء عملية الدفع للرحلة. يدعم الدفع النقدي والدفع عبر المحفظة/الإنترنت.

**Authentication:** ✅ مطلوب (User)

**Request Body:**
```json
{
  "trip_id": 123,
  "payment_method": "cash",  // "cash" | "credit_card" | "debit_card" | "wallet"
  "payment_gateway": "qicard"  // مطلوب فقط للدفع عبر الإنترنت (غير مطلوب للدفع النقدي)
}
```

**Response للدفع النقدي:**
```json
{
  "success": true,
  "message": "Cash payment method selected. Payment will be processed when trip is completed.",
  "data": {
    "transaction": {
      "id": 456,
      "transaction_number": "TXN-20250126-ABC12345",
      "trip_id": 123,
      "status": "pending",
      "payment_method": "cash",
      "amount": 100.00,
      "final_amount": 90.00,
      "platform_fee_amount": 15.00,
      "driver_earnings": 85.00
    },
    "payment_data": {
      "transaction_id": 456,
      "status": "pending",
      "payment_method": "cash",
      "message": "Cash payment will be processed when trip is completed"
    }
  }
}
```

**Response للدفع عبر الإنترنت:**
```json
{
  "success": true,
  "message": "Payment initiated successfully",
  "data": {
    "transaction": { ... },
    "payment_data": { ... },
    "form_url": "https://payment-gateway.com/pay/...",
    "redirect_url": "https://payment-gateway.com/pay/..."
  }
}
```

**الخطوات:**
1. للدفع النقدي: يتم تحديث `payment_method = cash` و`status = pending`
2. للدفع عبر الإنترنت: يتم إرسال لبوابة الدفع وإرجاع `form_url` للتوجيه

---

#### ✅ **2. Get Payment Status (الحصول على حالة الدفع)**
```
GET /api/v1/payments/{id}/status
```

**الوصف:** الحصول على حالة معاملة دفع معينة.

**Authentication:** ✅ مطلوب (User)

**Parameters:**
- `id` (path): Transaction ID

**Response:**
```json
{
  "success": true,
  "message": "Payment status retrieved successfully",
  "data": {
    "transaction": { ... },
    "status": "completed",  // "pending" | "processing" | "completed" | "failed" | "refunded"
    "payment_status": "paid"  // "unpaid" | "pending" | "paid" | "refunded"
  }
}
```

---

#### ✅ **3. Get Gateway Transactions (للإدارة - Admin)**
```
GET /api/v1/payments/gateway-transactions
```

**الوصف:** الحصول على معاملات بوابة الدفع (للتقارير).

**Authentication:** ✅ مطلوب

**Query Parameters:**
- `type` (optional): "success" | "refund" | "cancel"
- `date_from` (optional): "2025-01-01"
- `date_to` (optional): "2025-01-31"
- `limit` (optional): عدد النتائج

**Response:**
```json
{
  "success": true,
  "data": {
    "integration_completed_at": "2025-01-01T00:00:00Z",
    "gateway": "qicard",
    "transactions": [ ... ],
    "summary": {
      "total": 100,
      "success": 95,
      "refund": 3,
      "cancel": 2
    }
  }
}
```

---

### 2️⃣ **Transaction Endpoints (المعاملات)**

#### ✅ **4. Get Transactions List (قائمة المعاملات)**
```
GET /api/v1/transactions
```

**الوصف:** الحصول على قائمة المعاملات (للمستخدم أو السائق).

**Authentication:** ✅ مطلوب

**Query Parameters:**
- `type` (optional): "payment" | "refund"
- `status` (optional): "pending" | "processing" | "completed" | "failed" | "refunded"
- `date_from` (optional): "2025-01-01"
- `date_to` (optional): "2025-01-31"
- `trip_id` (optional): 123
- `limit` (optional): 15
- `page` (optional): 1

**Response:**
```json
{
  "success": true,
  "message": "Transactions retrieved successfully",
  "data": [
    {
      "id": 456,
      "transaction_number": "TXN-20250126-ABC12345",
      "trip_id": 123,
      "status": "completed",
      "payment_method": "cash",
      "amount": 100.00,
      "final_amount": 90.00,
      "platform_fee_amount": 15.00,
      "driver_earnings": 85.00,
      "created_at": "2025-01-26T10:00:00Z",
      "processed_at": "2025-01-26T11:30:00Z"
    }
  ]
}
```

---

#### ✅ **5. Get Transaction Details (تفاصيل المعاملة)**
```
GET /api/v1/transactions/{id}
```

**الوصف:** الحصول على تفاصيل معاملة معينة.

**Authentication:** ✅ مطلوب

**Parameters:**
- `id` (path): Transaction ID

**Response:**
```json
{
  "success": true,
  "message": "Transaction retrieved successfully",
  "data": {
    "id": 456,
    "transaction_number": "TXN-20250126-ABC12345",
    "trip": { ... },
    "user": { ... },
    "driver": { ... },
    "status": "completed",
    "payment_method": "cash",
    "amount": 100.00,
    "final_amount": 90.00,
    "platform_fee_amount": 15.00,
    "driver_earnings": 85.00,
    "created_at": "2025-01-26T10:00:00Z",
    "processed_at": "2025-01-26T11:30:00Z"
  }
}
```

---

#### ✅ **6. Get Trip Transaction (معاملة الرحلة)**
```
GET /api/v1/trips/{trip}/transaction
```

**الوصف:** الحصول على معاملة رحلة معينة.

**Authentication:** ✅ مطلوب

**Parameters:**
- `trip` (path): Trip ID

**Response:** نفس Response في Get Transaction Details

---

#### ✅ **7. Retry Failed Payment (إعادة محاولة الدفع الفاشل)**
```
POST /api/v1/transactions/{id}/retry
```

**الوصف:** إعادة محاولة الدفع بعد فشل المعاملة.

**Authentication:** ✅ مطلوب (User)

**Parameters:**
- `id` (path): Transaction ID

**Response:**
```json
{
  "success": true,
  "message": "Payment retry initiated",
  "data": {
    "transaction": { ... }
  }
}
```

---

### 3️⃣ **Trip Payment Endpoints (دفع الرحلة)**

#### ✅ **8. Apply Coupon (تطبيق كوبون)**
```
POST /api/v1/trips/{trip}/apply-coupon
```

**الوصف:** تطبيق كوبون خصم على الرحلة.

**Authentication:** ✅ مطلوب (User)

**Request Body:**
```json
{
  "code": "DISCOUNT10"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Coupon applied successfully",
  "data": {
    "coupon": { ... },
    "discount_amount": 10.00,
    "final_price": 90.00,
    "original_price": 100.00
  }
}
```

---

### 4️⃣ **Wallet Endpoints (محفظة السائق)**

#### ✅ **9. Get Driver Wallet (محفظة السائق)**
```
GET /api/v1/drivers/wallet
```

**الوصف:** الحصول على محفظة السائق ورصيده.

**Authentication:** ✅ مطلوب (Driver فقط)

**Response:**
```json
{
  "success": true,
  "message": "Wallet retrieved successfully",
  "data": {
    "wallet": {
      "id": 789,
      "driver_id": 456,
      "balance": 485.00,
      "pending_balance": 0.00,
      "total_earnings": 1000.00,
      "total_withdrawn": 515.00,
      "currency": "IQD",
      "is_active": true
    },
    "balance": 485.00
  }
}
```

---

#### ✅ **10. Get Wallet Transactions (معاملات المحفظة)**
```
GET /api/v1/drivers/wallet/transactions
```

**الوصف:** الحصول على معاملات محفظة السائق (credit/debit).

**Authentication:** ✅ مطلوب (Driver فقط)

**Query Parameters:**
- `type` (optional): "credit" | "debit"
- `status` (optional): "pending" | "completed" | "failed"
- `date_from` (optional): "2025-01-01"
- `date_to` (optional): "2025-01-31"
- `limit` (optional): 15

**Response:**
```json
{
  "success": true,
  "message": "Wallet transactions retrieved successfully",
  "data": [
    {
      "id": 999,
      "wallet_id": 789,
      "type": "debit",
      "amount": 15.00,
      "description": "Platform commission for cash payment - Trip #123",
      "balance_before": 500.00,
      "balance_after": 485.00,
      "status": "completed",
      "created_at": "2025-01-26T11:30:00Z"
    }
  ]
}
```

---

#### ✅ **11. Request Withdrawal (طلب سحب)**
```
POST /api/v1/drivers/wallet/withdraw
```

**الوصف:** طلب سحب من محفظة السائق.

**Authentication:** ✅ مطلوب (Driver فقط)

**Request Body:**
```json
{
  "amount": 100.00,
  "bank_name": "Bank Name",
  "account_holder": "Driver Name",
  "account_number": "1234567890",
  "routing_number": "123456"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Withdrawal request created successfully",
  "data": {
    "transaction": { ... }
  }
}
```

---

### 5️⃣ **Public Endpoints (عامة - بدون Authentication)**

#### ✅ **12. Payment Callback (Callback من بوابة الدفع)**
```
GET /api/v1/payments/callback/{transaction}
```

**الوصف:** Callback بعد الدفع من بوابة الدفع (للتوجيه).

**Authentication:** ❌ غير مطلوب

**Parameters:**
- `transaction` (path): Transaction ID
- `status` (query, optional): Status from gateway
- `paymentId` (query, optional): Gateway payment ID
- `requestId` (query, optional): Original request ID

**Response:**
```json
{
  "success": true,
  "message": "Payment status updated",
  "data": {
    "transaction": { ... },
    "status": "completed",
    "payment_status": "paid"
  }
}
```

---

#### ✅ **13. Payment Webhook (Webhook من بوابة الدفع)**
```
POST /api/v1/payments/webhook/{gateway}
```

**الوصف:** Webhook من بوابة الدفع لتحديث حالة الدفع.

**Authentication:** ❌ غير مطلوب (لكن يتم التحقق من التوقيع)

**Parameters:**
- `gateway` (path): "qicard"

**Request Body:**
```json
{
  "paymentId": "PAY123456",
  "requestId": "TXN-20250126-ABC12345",
  "status": "SUCCESS",
  "amount": 90.00,
  "message": "Payment completed"
}
```

**Response:**
```json
{
  "status": "ok"
}
```

---

## 🔄 السايكل الكامل للدفع النقدي (Cash Payment)

### 📝 الخطوات بالتفصيل:

#### **1. إنشاء الرحلة (Trip Creation)**
```
POST /api/v1/trips
```
- العميل ينشئ رحلة
- `base_price` = سعر الرحلة (مثال: 100 IQD)
- `payment_status` = `unpaid`

---

#### **2. قبول الرحلة (Trip Acceptance)**
```
POST /api/v1/trips/{trip}/accept-offer
```
- السائق يقبل الرحلة
- **النظام ينشئ Transaction تلقائياً:**
  - `status` = `pending`
  - `payment_method` = `null` (لم يتم اختيار بعد)
  - `amount` = `base_price` = 100 IQD
  - `platform_fee_percentage` = 15% (من config)
  - `platform_fee_amount` = 15 IQD
  - `driver_earnings` = 85 IQD
  - `final_amount` = 100 IQD (أو أقل إن وُجد كوبون)
- `Trip.payment_status` = `pending`

---

#### **3. تطبيق كوبون (اختياري)**
```
POST /api/v1/trips/{trip}/apply-coupon
Body: { "code": "DISCOUNT10" }
```
- العميل يطبق كوبون خصم (إن أراد)
- **يتم تحديث Transaction:**
  - `coupon_id` = ID الكوبون
  - `discount_amount` = 10 IQD (مثال)
  - `final_amount` = 90 IQD (100 - 10)
- **ملاحظة:** `platform_fee_amount` و `driver_earnings` لا يتغيران (يُحسبان من `base_price`)

---

#### **4. اختيار طريقة الدفع النقدي**
```
POST /api/v1/payments/initiate
Body: {
  "trip_id": 123,
  "payment_method": "cash"
}
```
- العميل يختار طريقة الدفع النقدي
- **ما يحدث:**
  - `Transaction.payment_method` = `cash` ✅
  - `Transaction.status` = `pending` ✅
  - **لا يتم إرسال لبوابة الدفع** ✅
- **Response:**
```json
{
  "success": true,
  "message": "Cash payment method selected. Payment will be processed when trip is completed.",
  "data": {
    "transaction": { ... },
    "payment_data": {
      "status": "pending",
      "payment_method": "cash",
      "message": "Cash payment will be processed when trip is completed"
    }
  }
}
```

---

#### **5. بدء الرحلة (Start Trip)**
```
POST /api/v1/trips/{trip}/start
```
- السائق يبدأ الرحلة
- `Trip.status` = `started`
- لا تغيير في الدفع

---

#### **6. إكمال الرحلة (Complete Trip)**
```
POST /api/v1/trips/{trip}/complete
```
- السائق يكمل الرحلة
- **ما يحدث تلقائياً:**
  1. `Trip.status` = `completed`
  2. **النظام يتحقق من طريقة الدفع:**
     - إذا `payment_method` = `cash` و `status` = `pending`:
       - يتم استدعاء `TransactionService::completeCashPayment()` تلقائياً ✅
  3. **في `completeCashPayment()`:**
     - `Transaction.status` = `completed` ✅
     - `Trip.payment_status` = `paid` ✅
     - **خصم `platform_fee_amount` من محفظة السائق** ✅
     - تسجيل استخدام الكوبون (إن وُجد) ✅

---

#### **7. الحسابات المالية النهائية**

**مثال بدون كوبون:**
```
base_price = 100 IQD
platform_fee_amount = 15 IQD
final_amount = 100 IQD

✅ العميل دفع: 100 IQD نقداً للسائق
✅ السائق استلم: 100 IQD (في جيبه)
✅ النظام خصم: 15 IQD (من محفظة السائق)
```

**مثال مع كوبون:**
```
base_price = 100 IQD
discount_amount = 10 IQD
final_amount = 90 IQD
platform_fee_amount = 15 IQD (يُحسب من base_price)

✅ العميل دفع: 90 IQD نقداً للسائق
✅ السائق استلم: 90 IQD (في جيبه)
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
- amount = 15 IQD
- description = "Platform commission for cash payment - Trip #123"
- balance_before = 500 IQD
- balance_after = 485 IQD
```

---

## 🔄 السايكل الكامل للدفع عبر الإنترنت (Online Payment)

### 📝 الخطوات بالتفصيل:

#### **1-3. نفس الخطوات (إنشاء الرحلة، قبول الرحلة، تطبيق كوبون)**

---

#### **4. اختيار طريقة الدفع عبر الإنترنت**
```
POST /api/v1/payments/initiate
Body: {
  "trip_id": 123,
  "payment_method": "credit_card",  // أو "debit_card" أو "wallet"
  "payment_gateway": "qicard"
}
```
- العميل يختار طريقة الدفع عبر الإنترنت
- **ما يحدث:**
  - `Transaction.payment_method` = `credit_card`
  - `Transaction.status` = `processing`
  - يتم إرسال الطلب لبوابة الدفع
  - يتم إرجاع `form_url` للتوجيه
- **Response:**
```json
{
  "success": true,
  "message": "Payment initiated successfully",
  "data": {
    "transaction": { ... },
    "payment_data": { ... },
    "form_url": "https://payment-gateway.com/pay/...",
    "redirect_url": "https://payment-gateway.com/pay/..."
  }
}
```

---

#### **5. العميل يتم توجيهه لصفحة الدفع**
- العميل يتم توجيهه لـ `form_url`
- العميل يدخل بيانات الدفع
- العميل يؤكد الدفع

---

#### **6. Callback من بوابة الدفع**
```
GET /api/v1/payments/callback/{transaction}?status=SUCCESS&paymentId=PAY123
```
- بوابة الدفع توجه العميل للـ callback URL
- **ما يحدث:**
  - يتم التحقق من حالة الدفع من البوابة
  - إذا `status` = `SUCCESS`:
    - يتم استدعاء `TransactionService::completeTransaction()`
    - `Transaction.status` = `completed`
    - `Trip.payment_status` = `paid`
    - **إضافة `driver_earnings` لمحفظة السائق** ✅
    - تسجيل استخدام الكوبون (إن وُجد)

---

#### **7. Webhook من بوابة الدفع (كاحتياطي)**
```
POST /api/v1/payments/webhook/qicard
```
- بوابة الدفع ترسل webhook لتأكيد الدفع
- يتم نفس المعالجة كما في Callback

---

#### **8. الحسابات المالية النهائية**

**مثال بدون كوبون:**
```
base_price = 100 IQD
platform_fee_amount = 15 IQD
driver_earnings = 85 IQD
final_amount = 100 IQD

✅ العميل دفع: 100 IQD (عبر البوابة)
✅ السائق استلم: +85 IQD (في محفظته)
✅ النظام خصم: 15 IQD (قبل التحويل)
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
- amount = 85 IQD
- description = "Earnings from trip #123"
- balance_before = 500 IQD
- balance_after = 585 IQD
```

---

## 📊 مقارنة بين الطريقتين

| العنصر | الدفع النقدي | الدفع عبر الإنترنت |
|--------|-------------|-------------------|
| **Endpoint للبدء** | `POST /payments/initiate` (payment_method: "cash") | `POST /payments/initiate` (payment_method: "credit_card", etc.) |
| **Gateway** | ❌ لا يتم إرسال | ✅ يتم إرسال لبوابة الدفع |
| **Callback/Webhook** | ❌ غير مطلوب | ✅ مطلوب |
| **وقت الإكمال** | عند إكمال الرحلة | عند تأكيد البوابة |
| **التغيير في المحفظة** | `balance -= platform_fee_amount` | `balance += driver_earnings` |
| **Endpoint للإكمال** | `POST /trips/{trip}/complete` (تلقائي) | `GET /payments/callback/{transaction}` أو `POST /payments/webhook/{gateway}` |

---

## 🎯 Endpoints المطلوبة للداشبورد (Admin Dashboard)

### 1️⃣ **عرض جميع المعاملات (Transactions)**
```
GET /api/v1/transactions
```
- معاملات جميع المستخدمين (SuperAdmin)
- يمكن الفلترة بـ:
  - `payment_method` = "cash" (للفلترة على الدفع النقدي فقط)
  - `status`
  - `date_from` / `date_to`
  - `trip_id`

---

### 2️⃣ **عرض تفاصيل معاملة**
```
GET /api/v1/transactions/{id}
```
- تفاصيل معاملة معينة
- يشمل معلومات الرحلة والمستخدم والسائق

---

### 3️⃣ **عرض معاملات المحفظة (Wallet Transactions)**
```
GET /api/v1/drivers/wallet/transactions
```
- معاملات محفظة سائق معين
- يمكن الفلترة على:
  - `type` = "debit" (للفلترة على خصم العمولة من الدفع النقدي)
  - `date_from` / `date_to`

---

### 4️⃣ **Gateway Transactions (للتقارير)**
```
GET /api/v1/payments/gateway-transactions
```
- معاملات بوابة الدفع
- للتقارير المالية

---

## 📝 ملاحظات مهمة للداشبورد

1. **لفلترة الدفع النقدي:**
   - استخدم `payment_method` = "cash" في `/transactions`
   - استخدم `type` = "debit" في `/drivers/wallet/transactions` لعرض خصم العمولة

2. **عرض إحصائيات الدفع النقدي:**
   - عدد المعاملات النقدية: `/transactions?payment_method=cash&status=completed`
   - إجمالي العمولة المحصلة: مجموع `platform_fee_amount` من جميع المعاملات النقدية المكتملة
   - عدد المعاملات النقدية لكل سائق: فلترة بـ `driver_id` و `payment_method=cash`

3. **عرض معاملات محفظة السائق:**
   - للدفع النقدي: `type` = "debit" و `description` يحتوي على "cash payment"
   - للدفع عبر الإنترنت: `type` = "credit" و `description` يحتوي على "Earnings from trip"

---

## ✅ الخلاصة

### Endpoints المستخدمة في السايكل:

1. **للعميل:**
   - `POST /api/v1/payments/initiate` - اختيار طريقة الدفع
   - `GET /api/v1/payments/{id}/status` - متابعة حالة الدفع
   - `GET /api/v1/transactions` - عرض معاملاته

2. **للسائق:**
   - `GET /api/v1/drivers/wallet` - عرض محفظته
   - `GET /api/v1/drivers/wallet/transactions` - عرض معاملات المحفظة
   - `POST /api/v1/trips/{trip}/complete` - إكمال الرحلة (يكمل الدفع النقدي تلقائياً)

3. **للداشبورد (Admin):**
   - `GET /api/v1/transactions` - جميع المعاملات
   - `GET /api/v1/transactions/{id}` - تفاصيل معاملة
   - `GET /api/v1/payments/gateway-transactions` - تقارير بوابة الدفع

4. **عامة (Public):**
   - `GET /api/v1/payments/callback/{transaction}` - Callback من بوابة الدفع
   - `POST /api/v1/payments/webhook/{gateway}` - Webhook من بوابة الدفع

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-26
**آخر تحديث:** 2025-01-26



