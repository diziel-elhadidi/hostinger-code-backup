# رد على البنك - معلومات الربط مع بوابة الدفع

## النص المقترح للرد:

---

**الموضوع: معلومات الربط مع بوابة الدفع و payment_id للحركات**

مساء الخير،

بخصوص طلبكم الكريم، نود إعلامكم بالتالي:

### 1. موعد اكمال الربط مع بوابة الدفع:
تم إكمال الربط مع بوابة الدفع (QiCard) بتاريخ: **[تاريخ الإكمال]**

### 2. Payment ID للحركات:

نظامنا يحفظ `payment_id` (المعرف الفريد من بوابة الدفع) لكل عملية في قاعدة البيانات. يمكنكم الحصول على هذه المعلومات من خلال:

#### أ) API Endpoint:
```
GET /api/v1/payments/gateway-transactions
```

**المعاملات المتاحة:**
- `type`: نوع العملية (`success`, `refund`, `cancel`)
- `date_from`: تاريخ البداية (Y-m-d)
- `date_to`: تاريخ النهاية (Y-m-d)
- `limit`: عدد النتائج (افتراضي: 100)

**أمثلة:**
- للحصول على جميع العمليات الناجحة:
  ```
  GET /api/v1/payments/gateway-transactions?type=success
  ```

- للحصول على عمليات الاسترجاع:
  ```
  GET /api/v1/payments/gateway-transactions?type=refund
  ```

- للحصول على العمليات الملغاة:
  ```
  GET /api/v1/payments/gateway-transactions?type=cancel
  ```

#### ب) من قاعدة البيانات مباشرة:
`payment_id` محفوظ في جدول `transactions` في العمود `payment_gateway_transaction_id`

**استعلام SQL للعمليات الناجحة:**
```sql
SELECT 
    id,
    transaction_number,
    payment_gateway_transaction_id AS payment_id,
    amount,
    final_amount,
    created_at,
    processed_at
FROM transactions
WHERE payment_gateway = 'qicard'
  AND status = 'completed'
  AND type = 'payment'
ORDER BY created_at DESC;
```

**استعلام SQL للعمليات المسترجعة:**
```sql
SELECT 
    id,
    transaction_number,
    payment_gateway_transaction_id AS payment_id,
    amount,
    final_amount,
    created_at,
    processed_at
FROM transactions
WHERE payment_gateway = 'qicard'
  AND type = 'refund'
  AND status = 'completed'
ORDER BY created_at DESC;
```

**استعلام SQL للعمليات الملغاة:**
```sql
SELECT 
    id,
    transaction_number,
    payment_gateway_transaction_id AS payment_id,
    amount,
    final_amount,
    created_at,
    failed_at
FROM transactions
WHERE payment_gateway = 'qicard'
  AND status IN ('failed', 'cancelled')
ORDER BY created_at DESC;
```

### 3. ملاحظات مهمة:

- `payment_id` هو المعرف الفريد الذي تولده بوابة الدفع (QiCard) لكل عملية
- يتم حفظه تلقائياً في قاعدة البيانات عند إنشاء أي عملية دفع
- يمكن استخدامه لتتبع العمليات (success, refund, cancel) من خلال API بوابة الدفع
- جميع العمليات مرتبطة بـ `transaction_number` الخاص بنظامنا و `payment_id` الخاص ببوابة الدفع

### 4. معلومات إضافية:

- **بوابة الدفع المستخدمة:** QiCard
- **حالة الربط:** مكتمل وجاهز للاستخدام
- **Webhook URL:** `https://[your-domain]/api/v1/payments/webhook/qicard`
- **Callback URL:** `https://[your-domain]/api/v1/payments/callback/{transaction}`

---

**مع تحياتنا،**  
فريق التطوير

---

## ملاحظات للاستخدام:

1. استبدل `[تاريخ الإكمال]` بالتاريخ الفعلي لإكمال الربط
2. استبدل `[your-domain]` بالدومين الخاص بك
3. يمكنك تعديل النص حسب احتياجاتك
4. إذا كان لديك عمليات فعلية، يمكنك إرفاق ملف Excel أو CSV يحتوي على payment_id للعمليات

