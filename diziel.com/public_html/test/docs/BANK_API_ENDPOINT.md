# API Endpoint للحصول على payment_id - للبنك

## 📍 الـ Endpoint:

```
GET /api/v1/payments/gateway-transactions
```

---

## 📋 المعاملات (Query Parameters):

| المعامل | النوع | الوصف | مثال |
|---------|------|-------|------|
| `type` | string (optional) | نوع العملية | `success`, `refund`, `cancel` |
| `date_from` | date (optional) | تاريخ البداية | `2025-01-01` |
| `date_to` | date (optional) | تاريخ النهاية | `2025-01-31` |
| `limit` | integer (optional) | عدد النتائج | `100` |

---

## 📤 مثال على الطلب:

### للحصول على جميع المعاملات:
```bash
GET /api/v1/payments/gateway-transactions
```

### للحصول على المعاملات الناجحة فقط:
```bash
GET /api/v1/payments/gateway-transactions?type=success
```

### للحصول على المعاملات المسترجعة:
```bash
GET /api/v1/payments/gateway-transactions?type=refund
```

### للحصول على المعاملات الملغاة:
```bash
GET /api/v1/payments/gateway-transactions?type=cancel
```

### للحصول على معاملات في فترة زمنية:
```bash
GET /api/v1/payments/gateway-transactions?date_from=2025-01-01&date_to=2025-01-31
```

---

## 📥 مثال على الـ Response:

```json
{
  "success": true,
  "data": {
    "integration_completed_at": "2025-10-27T00:00:00Z",
    "integration_status": "completed",
    "gateway": "qicard",
    "transactions": [
      {
        "transaction_id": 100,
        "reference_number": "TXN-20250127-ABC12345",
        "payment_id": "PAY-QICARD-123456789",
        "type": "payment",
        "status": "completed",
        "amount": 8000,
        "currency": "IQD",
        "created_at": "2025-01-27T10:00:00Z",
        "processed_at": "2025-01-27T10:05:00Z"
      },
      {
        "transaction_id": 101,
        "reference_number": "TXN-20250127-XYZ67890",
        "payment_id": "PAY-QICARD-987654321",
        "type": "refund",
        "status": "completed",
        "amount": 5000,
        "currency": "IQD",
        "created_at": "2025-01-27T11:00:00Z",
        "processed_at": "2025-01-27T11:10:00Z"
      }
    ],
    "summary": {
      "total": 2,
      "success": 1,
      "refund": 1,
      "cancel": 0
    }
  }
}
```

---

## 🔑 الحقول المهمة:

### `payment_id`:
- **المصدر:** `transactions.payment_gateway_transaction_id`
- **الوصف:** المعرف الفريد اللي QiCard بترجعه في الـ response (حقل `paymentId`)
- **مثال:** `"PAY-QICARD-123456789"`

### `reference_number`:
- **المصدر:** `transactions.transaction_number`
- **الوصف:** رقم المعاملة الخاص بنظامنا
- **مثال:** `"TXN-20250127-ABC12345"`

---

## 🔐 المصادقة (Authentication):

**مطلوب:** Bearer Token في Header

```
Authorization: Bearer {your_token}
```

---

## 📝 ملاحظات:

1. **payment_id** و **reference_number** موجودين في كل معاملة
2. يمكنك استخدام `type` للحصول على نوع معين من المعاملات:
   - `success` = المعاملات الناجحة
   - `refund` = المعاملات المسترجعة
   - `cancel` = المعاملات الملغاة
3. يمكنك استخدام `date_from` و `date_to` للحصول على معاملات في فترة زمنية محددة

---

## 🔗 الـ Base URL:

```
https://your-domain.com/api/v1/payments/gateway-transactions
```

---

**آخر تحديث:** 2025-01-27


