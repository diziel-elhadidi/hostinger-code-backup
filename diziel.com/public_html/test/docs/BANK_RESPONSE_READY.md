# رد جاهز للبنك - معلومات payment_id والتكامل

## النص الكامل للرد:

---

**الموضوع: معلومات الربط مع بوابة الدفع و payment_id للحركات**

مساء الخير،

بخصوص طلبكم الكريم بخصوص معلومات التكامل مع بوابة الدفع و payment_id للحركات، نود إعلامكم بالتالي:

### 1. موعد إكمال الربط مع بوابة الدفع:

تم إكمال الربط مع بوابة الدفع (QiCard) بتاريخ: **27 أكتوبر 2025**

**ملاحظة:** يمكنكم التحقق من هذا التاريخ من خلال API endpoint المذكور أدناه.

---

### 2. Payment ID للحركات (success, refund, cancel):

نظامنا يحفظ `payment_id` (المعرف الفريد من بوابة الدفع QiCard) لكل عملية في قاعدة البيانات. يمكنكم الحصول على هذه المعلومات من خلال:

#### أ) API Endpoint (الطريقة الموصى بها):

```
GET /api/v1/payments/gateway-transactions
```

**المعاملات المتاحة:**
- `type`: نوع العملية (`success`, `refund`, `cancel`)
- `date_from`: تاريخ البداية (Y-m-d) - مثال: `2025-01-01`
- `date_to`: تاريخ النهاية (Y-m-d) - مثال: `2025-01-31`
- `limit`: عدد النتائج (افتراضي: 100)

**أمثلة على الاستخدام:**

1. **للحصول على جميع العمليات الناجحة:**
   ```
   GET /api/v1/payments/gateway-transactions?type=success
   ```

2. **للحصول على عمليات الاسترجاع (Refund):**
   ```
   GET /api/v1/payments/gateway-transactions?type=refund
   ```

3. **للحصول على العمليات الملغاة (Cancel):**
   ```
   GET /api/v1/payments/gateway-transactions?type=cancel
   ```

4. **للحصول على جميع الحركات في فترة محددة:**
   ```
   GET /api/v1/payments/gateway-transactions?date_from=2025-01-01&date_to=2025-01-31
   ```

**مثال على الاستجابة:**

```json
{
  "success": true,
  "message": "Payment gateway transaction IDs retrieved successfully",
  "data": {
    "integration_completed_at": "2025-10-27T00:00:00Z",
    "integration_status": "completed",
    "gateway": "qicard",
    "transactions": [
      {
        "transaction_id": 1,
        "transaction_number": "TXN-20250127-ABC12345",
        "payment_id": "PAY-QICARD-123456789",
        "type": "payment",
        "status": "completed",
        "amount": 10000.00,
        "currency": "IQD",
        "created_at": "2025-01-27T10:30:00Z",
        "processed_at": "2025-01-27T10:31:00Z"
      }
    ],
    "summary": {
      "total": 10,
      "success": 8,
      "refund": 1,
      "cancel": 1
    }
  }
}
```

---

#### ب) من قاعدة البيانات مباشرة:

`payment_id` محفوظ في جدول `transactions` في العمود `payment_gateway_transaction_id`

**استعلام SQL للعمليات الناجحة (Success):**
```sql
SELECT 
    id,
    transaction_number,
    payment_gateway_transaction_id AS payment_id,
    amount,
    final_amount,
    currency,
    created_at,
    processed_at
FROM transactions
WHERE payment_gateway = 'qicard'
  AND status = 'completed'
  AND type = 'payment'
ORDER BY created_at DESC;
```

**استعلام SQL للعمليات المسترجعة (Refund):**
```sql
SELECT 
    id,
    transaction_number,
    payment_gateway_transaction_id AS payment_id,
    amount,
    final_amount,
    currency,
    created_at,
    processed_at
FROM transactions
WHERE payment_gateway = 'qicard'
  AND type = 'refund'
  AND status = 'completed'
ORDER BY created_at DESC;
```

**استعلام SQL للعمليات الملغاة (Cancel):**
```sql
SELECT 
    id,
    transaction_number,
    payment_gateway_transaction_id AS payment_id,
    amount,
    final_amount,
    currency,
    created_at,
    failed_at
FROM transactions
WHERE payment_gateway = 'qicard'
  AND status IN ('failed', 'cancelled')
ORDER BY created_at DESC;
```

---

### 3. ملاحظات مهمة:

- **`payment_id`** هو المعرف الفريد الذي تولده بوابة الدفع (QiCard) لكل عملية
- يتم حفظه تلقائياً في قاعدة البيانات عند إنشاء أي عملية دفع
- يمكن استخدامه لتتبع العمليات (success, refund, cancel) من خلال API بوابة الدفع
- جميع العمليات مرتبطة بـ `transaction_number` الخاص بنظامنا و `payment_id` الخاص ببوابة الدفع
- في حالة عدم وجود `payment_id` لبعض العمليات القديمة، يعني أن العملية لم تكتمل أو لم يتم إرسالها لبوابة الدفع

---

### 4. معلومات إضافية:

- **بوابة الدفع المستخدمة:** QiCard
- **حالة الربط:** مكتمل وجاهز للاستخدام
- **Webhook URL:** `https://[your-domain]/api/v1/payments/webhook/qicard`
- **Callback URL:** `https://[your-domain]/api/v1/payments/callback/{transaction}`

---

### 5. كيفية الحصول على payment_id للحركات المختلفة:

#### للعمليات الناجحة (Success):
- استخدم `type=success` في API endpoint
- أو استخدم SQL query مع `status = 'completed' AND type = 'payment'`

#### للعمليات المسترجعة (Refund):
- استخدم `type=refund` في API endpoint
- أو استخدم SQL query مع `type = 'refund' AND status = 'completed'`

#### للعمليات الملغاة (Cancel):
- استخدم `type=cancel` في API endpoint
- أو استخدم SQL query مع `status IN ('failed', 'cancelled')`

---

**مع تحياتنا،**  
فريق التطوير

---

## ملاحظات للاستخدام:

1. **استبدل التاريخ:** إذا كان تاريخ الإكمال مختلف، قم بتحديث التاريخ في النص
2. **استبدل الدومين:** استبدل `[your-domain]` بالدومين الخاص بك
3. **إذا لم تكن هناك عمليات فعلية:** يمكنك ذكر أن النظام جاهز وأن `payment_id` سيتم حفظه تلقائياً عند إتمام أي عملية
4. **ملف Excel/CSV:** إذا كان لديك عمليات فعلية، يمكنك تصدير البيانات من API أو قاعدة البيانات وإرفاقها كملف Excel أو CSV

---

## كيفية الحصول على البيانات الفعلية:

### من خلال API (موصى به):
1. قم بتسجيل الدخول إلى النظام
2. استخدم الـ endpoint: `GET /api/v1/payments/gateway-transactions`
3. مع المعاملات المناسبة حسب نوع الحركة المطلوبة

### من خلال قاعدة البيانات:
1. قم بتشغيل الاستعلامات SQL المذكورة أعلاه
2. قم بتصدير النتائج إلى Excel أو CSV
3. أرسل الملف للبنك

---

## مثال على ملف CSV يمكن إرساله:

```csv
transaction_id,transaction_number,payment_id,type,status,amount,currency,created_at,processed_at
1,TXN-20250127-ABC12345,PAY-QICARD-123456789,payment,completed,10000.00,IQD,2025-01-27 10:30:00,2025-01-27 10:31:00
2,TXN-20250127-XYZ67890,PAY-QICARD-987654321,payment,completed,15000.00,IQD,2025-01-27 11:15:00,2025-01-27 11:16:00
```


