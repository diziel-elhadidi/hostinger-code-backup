# دليل اختبار دورة الدفع الكاملة في Postman

## 📋 **ملخص التغييرات التي تم إصلاحها**

### ✅ **المشاكل التي تم إصلاحها:**

1. **إصلاح استخدام `env()` مباشرة في QiCardGatewayService**
   - تم تحويل جميع استخدامات `env()` إلى `config()`
   - إضافة Normalize لـ Base URL (إزالة `/` الزائدة)

2. **إضافة التحقق من الدفع قبل بدء الرحلة**
   - الرحلة لا يمكن بدءها إلا بعد إتمام الدفع (`payment_status` يجب أن يكون `paid`)
   - تحديث رسالة الخطأ لتوضيح أن الدفع مطلوب

3. **إضافة التحقق من المبلغ في Webhook**
   - التحقق من أن المبلغ المرسل من البوابة يطابق مبلغ Transaction
   - منع التلاعب بالمبالغ

4. **إصلاح Base URL**
   - إزالة `/` الزائدة من نهاية URL
   - إضافة `/` قبل endpoints في Service

---

## 🚀 **كيفية استخدام Postman Collection**

### **الخطوة 1: إعداد Environment**

1. افتح Postman
2. استورد ملف `POSTMAN_PAYMENT_CYCLE_TEST.json`
3. أنشئ Environment جديد أو استخدم Environment موجود
4. أضف المتغيرات التالية:

```
base_url = http://localhost:8000 (أو عنوان الـ API الخاص بك)
```

### **الخطوة 2: تسلسل الاختبار**

#### **1. Authentication (المصادقة)**
- **User Login**: تسجيل دخول المستخدم
- **Driver Login**: تسجيل دخول السائق

**ملاحظة:** بعد تسجيل الدخول، سيتم حفظ الـ Tokens تلقائياً في Environment

---

#### **2. Trip Creation (إنشاء الرحلة)**
- **Create Trip**: إنشاء رحلة جديدة

**المخرجات المتوقعة:**
- `trip_id` سيتم حفظه تلقائياً
- `trip_base_price` سيتم حفظه تلقائياً

---

#### **3. Driver Offer (عرض السائق)**
- **Get Available Trips**: الحصول على الرحلات المتاحة
- **Create Offer**: إنشاء عرض للسائق

**المخرجات المتوقعة:**
- `offer_id` سيتم حفظه تلقائياً

---

#### **4. Accept Offer (قبول العرض)**
- **Accept Offer**: قبول عرض السائق

**المخرجات المتوقعة:**
- `transaction_id` سيتم حفظه تلقائياً
- الرحلة تصبح `status: accepted`
- `payment_status` تصبح `pending`

---

#### **5. Payment Initiation (بدء الدفع)**
- **Initiate Payment**: بدء عملية الدفع

**المخرجات المتوقعة:**
- `payment_form_url`: رابط بوابة الدفع
- `payment_transaction_id`: معرف Transaction
- Transaction يصبح `status: processing`

**⚠️ ملاحظة مهمة:**
- بعد الحصول على `form_url`، يجب إكمال الدفع على بوابة QiCard
- في بيئة الاختبار، يمكنك استخدام البطاقة الاختبارية:
  - **Card Number:** 5213720304238582
  - **CVV:** 642
  - **Expiry:** 01/2032

---

#### **6. Payment Webhook (إشعار الدفع)**
- **Simulate Webhook - Success**: محاكاة webhook ناجح
- **Simulate Webhook - Failed**: محاكاة webhook فاشل

**⚠️ ملاحظة:**
- في الإنتاج، البوابة ترسل Webhook تلقائياً
- هنا نحاكي الـ Webhook يدوياً للاختبار

**قبل تشغيل Webhook:**
- تأكد من تحديث `transaction_number` في Environment
- يمكنك الحصول عليه من Transaction Details

---

#### **7. Start Trip (بدء الرحلة)**
- **Try Start Trip Without Payment**: محاولة بدء الرحلة بدون دفع (يجب أن تفشل ❌)
- **Start Trip After Payment**: بدء الرحلة بعد الدفع (يجب أن تنجح ✅)

**التحقق:**
- ✅ قبل الدفع: يجب أن ترجع `422` مع رسالة "payment must be completed"
- ✅ بعد الدفع: يجب أن تنجح وتصبح الرحلة `status: started`

---

#### **8. Complete Trip (إكمال الرحلة)**
- **Complete Trip**: إكمال الرحلة

**المخرجات المتوقعة:**
- الرحلة تصبح `status: completed`

---

#### **9. Verify Trip Status (التحقق من الحالة)**
- **Get Trip Details**: الحصول على تفاصيل الرحلة
- **Get Transaction Details**: الحصول على تفاصيل Transaction

**التحقق:**
- ✅ `trip.status` = `completed`
- ✅ `trip.payment_status` = `paid`
- ✅ `transaction.status` = `completed`
- ✅ Driver wallet تم إضافة المال إليه

---

## 📝 **مثال على تسلسل الاختبار الكامل**

### **السايكل الكامل:**

```
1. User Login
   ↓
2. Driver Login
   ↓
3. Create Trip (User)
   ↓
4. Create Offer (Driver)
   ↓
5. Accept Offer (User)
   ↓
6. Initiate Payment (User)
   ↓
7. [إكمال الدفع على بوابة QiCard]
   ↓
8. Simulate Webhook - Success
   ↓
9. Check Payment Status (يجب أن يكون completed)
   ↓
10. Start Trip (Driver) ← الآن سيعمل لأن الدفع اكتمل
   ↓
11. Complete Trip (Driver)
   ↓
12. Verify Trip Status
```

---

## 🔍 **اختبار الحالات الخاصة**

### **1. اختبار عدم إمكانية بدء الرحلة بدون دفع:**

```
1. Create Trip
2. Create Offer
3. Accept Offer
4. Try Start Trip ← يجب أن يفشل بـ 422
5. Initiate Payment
6. Simulate Webhook - Success
7. Start Trip ← الآن يجب أن ينجح
```

### **2. اختبار Webhook مع مبلغ خاطئ:**

```json
{
    "paymentId": "PAY_TEST_123",
    "requestId": "TXN-20250120-ABC123",
    "status": "SUCCESS",
    "amount": 999.99,  // مبلغ خاطئ (يجب أن يكون 50.00)
    "currency": "USD"
}
```

**النتيجة المتوقعة:** `200 OK` لكن مع Log خطأ في Server (Amount mismatch)

### **3. اختبار إعادة بدء الدفع:**

```
1. Initiate Payment (Transaction: pending)
2. Simulate Webhook - Failed
3. Initiate Payment Again ← سينشئ Transaction جديد
4. Simulate Webhook - Success
```

---

## ⚙️ **إعدادات Environment Variables**

### **المتغيرات المطلوبة:**

| Variable | Description | Example |
|----------|-------------|---------|
| `base_url` | Base URL للـ API | `http://localhost:8000` |
| `user_token` | User Authentication Token | يتم حفظه تلقائياً |
| `driver_token` | Driver Authentication Token | يتم حفظه تلقائياً |
| `trip_id` | Trip ID | يتم حفظه تلقائياً |
| `offer_id` | Offer ID | يتم حفظه تلقائياً |
| `transaction_id` | Transaction ID | يتم حفظه تلقائياً |
| `payment_form_url` | Payment Gateway Form URL | يتم حفظه تلقائياً |
| `payment_transaction_id` | Payment Transaction ID | يتم حفظه تلقائياً |

---

## 🐛 **استكشاف الأخطاء**

### **مشكلة: Webhook لا يعمل**

**الحل:**
1. تأكد من أن `transaction_number` صحيح في Environment
2. تأكد من أن Transaction موجود في Database
3. راجع Logs في Server

### **مشكلة: الرحلة تبدأ بدون دفع**

**الحل:**
1. تأكد من أن `payment_status` = `paid`
2. تأكد من أن Webhook تم إرساله بنجاح
3. راجع Logs في Server

### **مشكلة: Token منتهي الصلاحية**

**الحل:**
1. أعد تسجيل الدخول (Login مرة أخرى)
2. الـ Token سيتم حفظه تلقائياً

---

## 📚 **ملفات إضافية**

- `POSTMAN_PAYMENT_CYCLE_TEST.json`: ملف Postman Collection
- `TRIP_LIFECYCLE_COMPLETE.md`: الوثائق الكاملة للنظام
- `QICARD_GATEWAY_IMPLEMENTATION.md`: تفاصيل تكامل QiCard

---

## ✅ **قائمة التحقق النهائية**

- [ ] User Login نجح
- [ ] Driver Login نجح
- [ ] Trip تم إنشاؤه بنجاح
- [ ] Offer تم إنشاؤه بنجاح
- [ ] Offer تم قبوله بنجاح
- [ ] Payment تم البدء بنجاح
- [ ] Payment Form URL تم الحصول عليه
- [ ] Webhook تم إرساله بنجاح
- [ ] Payment Status = completed
- [ ] Start Trip فشل قبل الدفع (كما هو متوقع)
- [ ] Start Trip نجح بعد الدفع
- [ ] Trip تم إكماله بنجاح
- [ ] Transaction Status = completed
- [ ] Trip Payment Status = paid

---

**آخر تحديث:** 2025-01-XX  
**الإصدار:** 1.0




