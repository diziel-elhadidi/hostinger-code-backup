# 💰 سيناريو إضافة إيداع يدوي لمحفظة السائق (Admin Manual Deposit)

**التاريخ:** 2025-01-27  
**الحالة:** ✅ **مكتمل ومُطبق**

---

## 📋 نظرة عامة

تم إضافة نظام يسمح للـ Admin بإضافة إيداع يدوي لمحفظة السائق من خلال الداشبورد. هذا مفيد عندما يدفع السائق نقداً لسداد دين أو لإيداع أموال في محفظته.

## 🔐 الصلاحيات المطلوبة

**Authentication:** ✅ **SuperAdmin فقط**  
**Middleware:** `auth`, `superAdmin`, `throttle:60,1`  
**Security:** Session-based authentication

**ملاحظة مهمة:**
- يجب أن يكون المستخدم مسجل دخول (authenticated)
- يجب أن يكون المستخدم من نوع `superAdmin` (UserType::SuperAdmin)
- التحقق يتم في:
  1. **Middleware level**: `superAdmin` middleware يتحقق من `isSuperAdmin()`
  2. **Request level**: `DriverDepositRequest` و `ShowDriverWalletRequest` يتحققان من `isSuperAdmin()`

---

## 🎯 السيناريو للفرونت إند

### 1️⃣ **صفحة عرض محفظة السائق (Driver Wallet Page)**

**Endpoint:** `GET /api/v1/admin/drivers/{driver_id}/wallet`

**المكان في الداشبورد:**
```
Admin Dashboard → Drivers → Select Driver → Wallet Tab
أو
Admin Dashboard → Drivers → View Driver → Wallet Details
```

**الواجهة المطلوبة:**
```
┌─────────────────────────────────────────────┐
│ Driver Wallet - [اسم السائق]                │
├─────────────────────────────────────────────┤
│                                             │
│ Current Balance: -150.00 IQD (Debt) ❌      │
│ Available Balance: -150.00 IQD             │
│ Pending Balance: 0.00 IQD                  │
│ Total Earnings: 0.00 IQD                   │
│ Total Withdrawn: 150.00 IQD                │
│                                             │
│ ┌──────────────────────────────────────┐   │
│ │ [➕ Add Manual Deposit] Button       │   │
│ └──────────────────────────────────────┘   │
│                                             │
│ Recent Transactions:                        │
│ ┌──────────────────────────────────────┐   │
│ │ -15.00 IQD | Platform fee | Trip #1  │   │
│ │ -15.00 IQD | Platform fee | Trip #2  │   │
│ │ ...                                   │   │
│ └──────────────────────────────────────┘   │
└─────────────────────────────────────────────┘
```

**Response Example:**
```json
{
  "success": true,
  "message": "Wallet retrieved successfully",
  "data": {
    "wallet": {
      "id": 1,
      "driver_id": 1,
      "balance": -150.00,
      "pending_balance": 0.00,
      "total_earnings": 0.00,
      "total_withdrawn": 150.00,
      "currency": "IQD",
      "is_active": true,
      "last_transaction_at": "2025-01-27T10:00:00.000000Z"
    },
    "balance": {
      "balance": -150.00,
      "available_balance": -150.00,
      "pending_balance": 0.00,
      "total_earnings": 0.00,
      "total_withdrawn": 150.00,
      "currency": "IQD"
    }
  }
}
```

---

### 2️⃣ **Modal/Form لإضافة الإيداع (Add Deposit Modal)**

**المكان:**
- عند الضغط على زر `[➕ Add Manual Deposit]`
- يظهر Modal/Form لإدخال بيانات الإيداع

**الواجهة المطلوبة:**
```
┌─────────────────────────────────────────────┐
│ ➕ Add Manual Deposit                       │
├─────────────────────────────────────────────┤
│                                             │
│ Driver: [اسم السائق] (غير قابل للتعديل)    │
│                                             │
│ Amount *:                                   │
│ ┌─────────────────────────────────────┐    │
│ │ 150.00                              │    │
│ └─────────────────────────────────────┘    │
│ IQD                                        │
│                                             │
│ Description (Optional):                     │
│ ┌─────────────────────────────────────┐    │
│ │ سداد دين - نقدي في المكتب           │    │
│ └─────────────────────────────────────┘    │
│                                             │
│ Reference Number (Optional):                │
│ ┌─────────────────────────────────────┐    │
│ │ REC-20250127-001                    │    │
│ └─────────────────────────────────────┘    │
│                                             │
│ Additional Notes (Optional):                │
│ ┌─────────────────────────────────────┐    │
│ │ Received cash payment at office     │    │
│ └─────────────────────────────────────┘    │
│                                             │
│ ┌──────────────┐  ┌──────────────────┐    │
│ │   Cancel     │  │   Add Deposit    │    │
│ └──────────────┘  └──────────────────┘    │
└─────────────────────────────────────────────┘
```

**Form Fields:**
- **Amount** (required, number, min: 0.01)
- **Description** (optional, string, max: 500)
- **Reference Number** (optional, string, max: 100) - مثل رقم الإيصال
- **Metadata** (optional, object) - بيانات إضافية

---

### 3️⃣ **Request Body (JSON)**

```json
{
  "amount": 150.00,
  "description": "سداد دين - نقدي في المكتب",
  "reference_number": "REC-20250127-001",
  "metadata": {
    "payment_method": "cash",
    "received_by": "Admin Name",
    "receipt_number": "R-123456"
  }
}
```

**Endpoint:** `POST /api/v1/admin/drivers/{driver_id}/wallet/deposit`

**Headers:**
```
Authorization: Bearer {admin_token}
Content-Type: application/json
Accept: application/json
```

---

### 4️⃣ **Response عند النجاح**

**Status Code:** `200 OK`

```json
{
  "success": true,
  "message": "Deposit added successfully",
  "data": {
    "id": 123,
    "transaction_number": "TXN-20250127-ABC12345",
    "type": "deposit",
    "status": "completed",
    "amount": 150.00,
    "currency": "IQD",
    "final_amount": 150.00,
    "description": "سداد دين - نقدي في المكتب",
    "driver_id": 1,
    "user_id": 1,
    "metadata": {
      "reference_number": "REC-20250127-001",
      "payment_method": "cash",
      "received_by": "Admin Name",
      "receipt_number": "R-123456"
    },
    "processed_at": "2025-01-27T10:00:00.000000Z",
    "created_at": "2025-01-27T10:00:00.000000Z",
    "updated_at": "2025-01-27T10:00:00.000000Z"
  }
}
```

**ما يحدث بعد النجاح:**
1. ✅ تحديث محفظة السائق: `balance = -150 + 150 = 0 IQD`
2. ✅ إنشاء Transaction من نوع `deposit`
3. ✅ إنشاء WalletTransaction record
4. ✅ إغلاق Modal/Form
5. ✅ تحديث صفحة المحفظة تلقائياً (Refresh)
6. ✅ إظهار رسالة نجاح: "Deposit added successfully"

---

### 5️⃣ **Response عند الخطأ**

#### أ) Validation Error (400 Bad Request)

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": {
    "amount": [
      "المبلغ مطلوب"
    ]
  }
}
```

**أخطاء Validation المحتملة:**
- `amount.required` → "المبلغ مطلوب"
- `amount.numeric` → "المبلغ يجب أن يكون رقماً"
- `amount.min` → "المبلغ يجب أن يكون أكبر من صفر"

#### ب) Authorization Error (403 Forbidden)

```json
{
  "success": false,
  "message": "Only SuperAdmins can add deposits",
  "status": 403
}
```

#### ج) Driver Not Found (404 Not Found)

```json
{
  "success": false,
  "message": "Driver not found",
  "status": 404
}
```

---

## 📊 مثال عملي كامل

### السيناريو: السائق محفظته بالسالب

**الوضع الحالي:**
```
Driver ID: 1
Current Balance: -150.00 IQD (دين)
```

**الخطوات في الداشبورد:**

1. **Admin يدخل على صفحة السائق:**
   ```
   GET /api/v1/admin/drivers/1/wallet
   ```

2. **Admin يرى محفظة السائق:**
   ```
   Balance: -150.00 IQD ❌
   Status: Debt (دين)
   ```

3. **Admin يضغط على "Add Manual Deposit":**
   - يظهر Modal/Form

4. **Admin يملأ البيانات:**
   ```
   Amount: 150.00
   Description: "سداد دين - نقدي في المكتب"
   Reference Number: "REC-20250127-001"
   ```

5. **Admin يضغط "Add Deposit":**
   ```
   POST /api/v1/admin/drivers/1/wallet/deposit
   {
     "amount": 150.00,
     "description": "سداد دين - نقدي في المكتب",
     "reference_number": "REC-20250127-001"
   }
   ```

6. **النظام يرد بنجاح:**
   ```json
   {
     "success": true,
     "message": "Deposit added successfully",
     "data": { ... }
   }
   ```

7. **الصفحة تتحدث تلقائياً:**
   ```
   Balance: 0.00 IQD ✅
   Status: No Debt (لا يوجد دين)
   ```

8. **السجل الجديد يظهر في Transactions:**
   ```
   +150.00 IQD | Deposit | سداد دين - نقدي في المكتب
   ```

---

## 🎨 UI/UX Recommendations

### 1️⃣ **صفحة المحفظة (Wallet Page)**

**Design Elements:**
- إذا `balance < 0` → عرض باللون الأحمر مع أيقونة ⚠️
- إذا `balance >= 0` → عرض باللون الأخضر مع أيقونة ✅
- إظهار `outstanding_debt` إذا كان موجوداً
- زر "Add Deposit" واضح ومميز

**Example:**
```jsx
// React Component Example
const WalletBalance = ({ balance, currency }) => {
  const isDebt = balance < 0;
  
  return (
    <div className={`wallet-balance ${isDebt ? 'debt' : 'positive'}`}>
      <div className="balance-amount">
        {isDebt ? '⚠️' : '✅'} {Math.abs(balance)} {currency}
      </div>
      {isDebt && (
        <div className="debt-warning">
          Outstanding Debt: {Math.abs(balance)} {currency}
        </div>
      )}
      <button onClick={openDepositModal}>
        ➕ Add Manual Deposit
      </button>
    </div>
  );
};
```

### 2️⃣ **Modal/Form للإيداع**

**Design Elements:**
- Modal مع backdrop
- زر Close (X) في الزاوية اليمنى
- Form validation في الـ frontend
- Loading state أثناء الإرسال
- Success/Error messages

**Validation في Frontend:**
```javascript
// Frontend Validation
const validateDepositForm = (formData) => {
  const errors = {};
  
  if (!formData.amount || formData.amount <= 0) {
    errors.amount = "المبلغ يجب أن يكون أكبر من صفر";
  }
  
  if (formData.description && formData.description.length > 500) {
    errors.description = "الوصف يجب أن يكون أقل من 500 حرف";
  }
  
  return errors;
};
```

### 3️⃣ **Transactions List**

**Design:**
- جدول يعرض جميع المعاملات
- تصفية حسب النوع (Deposit, Credit, Debit)
- ترتيب حسب التاريخ (الأحدث أولاً)
- إظهار `balance_before` و `balance_after` لكل معاملة

**Example:**
```
┌────────────────────────────────────────────────────────┐
│ Transaction History                                     │
├──────────┬──────┬──────────┬─────────┬────────────────┤
│ Date     │ Type │ Amount   │ Balance │ Description     │
├──────────┼──────┼──────────┼─────────┼────────────────┤
│ 27/01/25 │ +    │ 150.00   │ 0.00    │ سداد دين       │
│ 26/01/25 │ -    │ 15.00    │ -150.00 │ Platform fee    │
│ 25/01/25 │ -    │ 15.00    │ -135.00 │ Platform fee    │
└──────────┴──────┴──────────┴─────────┴────────────────┘
```

---

## 🔄 Flow Chart

```
┌─────────────────────┐
│ Admin Dashboard      │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Select Driver       │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ View Driver Wallet  │
│ GET /admin/drivers/ │
│   {id}/wallet       │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Click "Add Deposit" │
│ Button              │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Open Deposit Modal  │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Fill Form:          │
│ - Amount            │
│ - Description       │
│ - Reference Number  │
└──────────┬──────────┘
           │
           ▼
┌─────────────────────┐
│ Click "Add Deposit" │
│ POST /admin/drivers/│
│   {id}/wallet/      │
│   deposit           │
└──────────┬──────────┘
           │
           ├─► Success: Refresh Wallet Page
           │
           └─► Error: Show Error Message
```

---

## ✅ Checklist للفرونت إند

### الصفحات المطلوبة:
- [ ] صفحة عرض محفظة السائق (Wallet Page)
- [ ] Modal/Form لإضافة الإيداع
- [ ] قائمة المعاملات (Transactions List)

### الوظائف المطلوبة:
- [ ] GET `/api/v1/admin/drivers/{id}/wallet` - عرض المحفظة
- [ ] POST `/api/v1/admin/drivers/{id}/wallet/deposit` - إضافة إيداع
- [ ] Form Validation في Frontend
- [ ] Loading State أثناء الإرسال
- [ ] Success/Error Messages
- [ ] Auto-refresh بعد النجاح
- [ ] Display Balance (Debt/Positive) مع الألوان المناسبة

### UI/UX:
- [ ] تصميم واضح ومفهوم
- [ ] Responsive Design (Mobile & Desktop)
- [ ] Accessible (ARIA labels)
- [ ] Loading Indicators
- [ ] Error Handling UI
- [ ] Success Notifications

---

## 📝 ملاحظات مهمة

1. **Authorization (مهم جداً):**
   - ✅ فقط SuperAdmin يمكنه إضافة إيداع يدوي
   - ✅ المستخدم يجب أن يكون مسجل دخول (authenticated)
   - ✅ المستخدم يجب أن يكون `type = superAdmin` (UserType::SuperAdmin)
   - ✅ التحقق من الصلاحيات يتم في:
     1. **Middleware Level**: `auth` + `superAdmin` middleware
     2. **Request Level**: `ShowDriverWalletRequest` و `DriverDepositRequest` يتحققان من `isSuperAdmin()`
   - ⚠️ **إذا كان المستخدم ليس SuperAdmin → 403 Forbidden**
   - ⚠️ **إذا كان المستخدم غير مسجل دخول → 401 Unauthorized**

2. **Authentication:**
   - النظام يستخدم **Session-based authentication** (ليس Sanctum/Bearer token)
   - يجب إرسال Session cookie مع كل request
   - في Frontend (Inertia): Session يتم إرسالها تلقائياً مع Inertia requests

2. **Validation:**
   - المبلغ يجب أن يكون > 0
   - الوصف اختياري (max 500 characters)
   - Reference Number اختياري (max 100 characters)

3. **Transactions:**
   - جميع الإيداعات تُسجل كـ Transaction من نوع `deposit`
   - تُسجل أيضاً في `wallet_transactions` من نوع `credit`

4. **Balance Update:**
   - بعد الإيداع، يتم تحديث `balance` تلقائياً
   - إذا كان الرصيد سالباً → يصبح موجباً أو أقل سالبية

5. **History:**
   - جميع الإيداعات تظهر في تاريخ المعاملات
   - يمكن تصفيتها حسب النوع (deposit)

---

## 🚀 Example API Calls

### 1. Get Driver Wallet

**⚠️ مهم:** النظام يستخدم Session-based authentication (ليس Bearer token)!

**مع Session Cookie (للاختبار):**
```bash
curl -X GET "http://localhost:8000/api/v1/admin/drivers/1/wallet" \
  -H "Cookie: laravel_session={session_cookie}" \
  -H "Accept: application/json" \
  -H "X-XSRF-TOKEN: {csrf_token}"
```

**في Frontend (Inertia/React):**
```javascript
// Session يتم إرسالها تلقائياً مع Inertia requests
import { router } from '@inertiajs/react';

router.get(`/api/v1/admin/drivers/${driverId}/wallet`);
```

### 2. Add Deposit

**⚠️ مهم:** النظام يستخدم Session-based authentication!

**مع Session Cookie (للاختبار):**
```bash
curl -X POST "http://localhost:8000/api/v1/admin/drivers/1/wallet/deposit" \
  -H "Cookie: laravel_session={session_cookie}" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json" \
  -H "X-XSRF-TOKEN: {csrf_token}" \
  -d '{
    "amount": 150.00,
    "description": "سداد دين - نقدي في المكتب",
    "reference_number": "REC-20250127-001",
    "metadata": {
      "payment_method": "cash",
      "received_by": "Admin Name",
      "receipt_number": "R-123456"
    }
  }'
```

**في Frontend (Inertia/React):**
```javascript
import { router } from '@inertiajs/react';

router.post(`/api/v1/admin/drivers/${driverId}/wallet/deposit`, {
  amount: 150.00,
  description: "سداد دين - نقدي في المكتب",
  reference_number: "REC-20250127-001",
  metadata: {
    payment_method: "cash",
    received_by: "Admin Name"
  }
});
```

---

## 🔐 معلومات مهمة عن الصلاحيات

### Authentication Requirements:

1. **Session-based Authentication:**
   - النظام يستخدم Session cookies (ليس Bearer tokens)
   - في Frontend مع Inertia: Session يتم إرسالها تلقائياً
   - في Postman/curl: تحتاج Session cookie من login response

2. **Authorization Requirements:**
   - المستخدم يجب أن يكون مسجل دخول (authenticated)
   - المستخدم يجب أن يكون `type = superAdmin`
   - التحقق يتم في:
     - **Middleware**: `auth` + `superAdmin`
     - **Request**: `ShowDriverWalletRequest` و `DriverDepositRequest`

### Error Responses:

#### 401 Unauthorized (غير مسجل دخول):
```json
{
  "success": false,
  "message": "Unauthorized",
  "status": 401
}
```

#### 403 Forbidden (ليس SuperAdmin):
```json
{
  "success": false,
  "message": "Forbidden",
  "status": 403
}
```

### كيفية التحقق من الصلاحيات:

**في Frontend:**
```javascript
// تحقق من أن المستخدم SuperAdmin
const user = usePage().props.auth.user;

if (!user || user.type !== 'superAdmin') {
  // لا تظهر الصفحة أو زر "Add Deposit"
  return null;
}
```

---

---

## ⚠️ استكشاف الأخطاء (Troubleshooting)

### المشكلة: الصفحة لا تفتح (403 Forbidden أو 401 Unauthorized)

#### الحل 1: التحقق من Authentication
```
✅ تأكد أن المستخدم مسجل دخول (authenticated)
✅ تأكد أن Session cookie موجودة في Request
✅ في Inertia: Session يتم إرسالها تلقائياً
```

#### الحل 2: التحقق من Authorization
```
✅ تأكد أن المستخدم من نوع `superAdmin` (UserType::SuperAdmin)
✅ تحقق من `user.type` في Frontend
✅ إذا كان المستخدم ليس SuperAdmin → لا يمكن الوصول للصفحة
```

#### الحل 3: التحقق من Routes
```
✅ تأكد أن Route موجودة: GET /api/v1/admin/drivers/{driver}/wallet
✅ تأكد أن Middleware محمية: auth + superAdmin
✅ تحقق من logs في storage/logs/laravel.log
```

#### الحل 4: التحقق من Request Headers
```
✅ في Frontend (Inertia): Headers يتم إرسالها تلقائياً
✅ في Postman: أضف Session cookie من login response
✅ تأكد من إرسال X-XSRF-TOKEN header
```

### مثال للتحقق من الصلاحيات في Frontend:

```javascript
// في React Component
import { usePage } from '@inertiajs/react';

const DriverWalletPage = ({ driverId }) => {
  const { auth } = usePage().props;
  const user = auth?.user;

  // تحقق من Authentication
  if (!user) {
    return <div>Please login first</div>;
  }

  // تحقق من Authorization
  if (user.type !== 'superAdmin') {
    return <div>Access denied. Only SuperAdmins can access this page.</div>;
  }

  // إذا وصل هنا → المستخدم SuperAdmin ✅
  return (
    <div>
      {/* محتوى الصفحة */}
    </div>
  );
};
```

---

## ⚠️ استكشاف الأخطاء (Troubleshooting) - إذا الصفحة ما تفتح

### المشكلة: 403 Forbidden (الصلاحيات غير كافية)

**الأسباب المحتملة:**
1. المستخدم غير مسجل دخول (401 Unauthorized)
2. المستخدم ليس SuperAdmin (403 Forbidden)
3. Session cookie غير موجودة أو منتهية الصلاحية

**الحلول:**

#### 1. التحقق من Authentication:
```javascript
// في Frontend
const { auth } = usePage().props;

if (!auth?.user) {
  // المستخدم غير مسجل دخول
  router.visit('/login');
}
```

#### 2. التحقق من Authorization:
```javascript
// في Frontend
const user = auth?.user;

if (user?.type !== 'superAdmin') {
  // المستخدم ليس SuperAdmin
  return <div>Access Denied. Only SuperAdmins can access this page.</div>;
}
```

#### 3. التحقق من Session:
```javascript
// في Frontend مع Inertia
// Session يتم إرسالها تلقائياً مع Inertia requests
// تأكد أن المستخدم مسجل دخول من خلال Inertia

// إذا كنت تستخدم axios/fetch مباشرة:
import axios from 'axios';
axios.defaults.withCredentials = true; // لإرسال cookies
```

### المشكلة: 404 Not Found

**الأسباب المحتملة:**
1. Route غير موجودة (لكن Routes موجودة ✅)
2. URL خاطئ في Frontend

**الحل:**
```javascript
// تأكد من استخدام URL الصحيح:
const url = `/api/v1/admin/drivers/${driverId}/wallet`;

// ليس:
// ❌ /admin/drivers/{id}/wallet (ناقص /api/v1)
// ❌ /api/v1/drivers/{id}/wallet (ناقص /admin)
```

### المشكلة: 401 Unauthorized

**الأسباب:**
- المستخدم غير مسجل دخول
- Session cookie منتهية الصلاحية

**الحل:**
```javascript
// إعادة تسجيل الدخول
router.visit('/login');
```

---

## 🔍 كيفية التحقق من الصلاحيات

### في Backend (Laravel):
```php
// في Controller أو Route
$user = $request->user();

if (!$user || !$user->isSuperAdmin()) {
    return response()->json(['error' => 'Forbidden'], 403);
}
```

### في Frontend (React/Inertia):
```javascript
import { usePage } from '@inertiajs/react';

const { auth } = usePage().props;
const user = auth?.user;

// تحقق من Authentication
if (!user) {
  return <Redirect to="/login" />;
}

// تحقق من Authorization
if (user.type !== 'superAdmin') {
  return <div>Access Denied</div>;
}

// المستخدم SuperAdmin ✅
return <DriverWalletPage />;
```

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-27  
**آخر تحديث:** 2025-01-27

