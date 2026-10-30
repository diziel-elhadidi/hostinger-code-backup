# الحصول على Payment ID للحركات التجريبية - للبنك

## 📋 المطلوب:

البنك عايز **3 حركات تجريبية** مع `payment_id` لكل واحدة:
1. **Success** - معاملة ناجحة
2. **Refund** - معاملة مسترجعة
3. **Cancel** - معاملة ملغاة

---

## 🔗 الـ Endpoint:

```
GET /api/v1/payments/gateway-transactions
```

---

## 📤 الطلبات:

### 1. للحصول على معاملة ناجحة (Success):
```bash
GET /api/v1/payments/gateway-transactions?type=success
```

### 2. للحصول على معاملة مسترجعة (Refund):
```bash
GET /api/v1/payments/gateway-transactions?type=refund
```

### 3. للحصول على معاملة ملغاة (Cancel):
```bash
GET /api/v1/payments/gateway-transactions?type=cancel
```

---

## 📥 مثال على الـ Response:

### Success:
```json
{
  "success": true,
  "data": {
    "transactions": [
      {
        "payment_id": "935e93e1-c74b-45ac-8e95-e11e817eb48f",
        "reference_number": "TXN-20250127-ABC12345",
        "status": "completed",
        "type": "payment"
      }
    ]
  }
}
```

### Refund:
```json
{
  "success": true,
  "data": {
    "transactions": [
      {
        "payment_id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        "reference_number": "TXN-20250127-REFUND-001",
        "status": "completed",
        "type": "refund"
      }
    ]
  }
}
```

### Cancel:
```json
{
  "success": true,
  "data": {
    "transactions": [
      {
        "payment_id": "f9e8d7c6-b5a4-3210-fedc-ba9876543210",
        "reference_number": "TXN-20250127-CANCEL-001",
        "status": "failed",
        "type": "payment"
      }
    ]
  }
}
```

---

## 🔑 الحقول المهمة:

- **payment_id**: UUID من QiCard (المطلوب للبنك)
- **reference_number**: رقم المعاملة الخاص بنظامنا

---

## 📝 ملاحظات:

1. **المصادقة مطلوبة:** Bearer Token في Header
2. **إذا لم توجد معاملات:** الـ response هيرجع `transactions: []`
3. **يمكنك استخدام `limit=1`** للحصول على معاملة واحدة فقط:
   ```
   GET /api/v1/payments/gateway-transactions?type=success&limit=1
   ```

---

## 🔗 الـ Base URL:

```
https://your-domain.com/api/v1/payments/gateway-transactions
```

---

**آخر تحديث:** 2025-01-27


