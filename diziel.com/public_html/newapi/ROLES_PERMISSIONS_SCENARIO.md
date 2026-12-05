# 🎯 سيناريو نظام الأدوار والصلاحيات (Roles & Permissions Scenario)

**التاريخ:** 2025-01-26  
**الحالة:** ✅ **مكتمل**

---

## 📖 نظرة عامة

هذا الملف يشرح **السيناريو الكامل** لكيفية استخدام نظام الأدوار والصلاحيات في الداشبورد. النظام يسمح للسوبر أدمن بإدارة الأدوار والصلاحيات وتعيينها للمستخدمين من خلال واجهة الداشبورد.

---

## 🎬 السيناريو الكامل

### 1️⃣ **سيناريو إنشاء مستخدم جديد مع تعيين أدوار**

#### الخطوات:
1. **السوبر أدمن** يذهب إلى صفحة "إدارة المستخدمين" في الداشبورد
2. يضغط على زر "إضافة مستخدم جديد"
3. يملأ بيانات المستخدم:
   - الاسم (name)
   - البريد الإلكتروني (email)
   - كلمة المرور (password)
   - نوع المستخدم (type: user/driver/superAdmin)
   - معلومات إضافية (اختياري)
   - **الأدوار (role_ids)**: يختار واحد أو أكثر من الأدوار من القائمة المنسدلة

#### مثال على Request:
```http
POST /api/v1/users
Content-Type: multipart/form-data

name=أحمد محمد
email=ahmed@example.com
password=password123
password_confirmation=password123
type=user
phone=+9647701234567
role_ids[]=2
role_ids[]=3
```

#### Response:
```json
{
  "success": true,
  "message": "User created successfully",
  "data": {
    "id": 10,
    "name": "أحمد محمد",
    "email": "ahmed@example.com",
    "type": "user",
    "phone": "+9647701234567",
    "roles": [
      {
        "id": 2,
        "name": "Manager",
        "slug": "manager",
        "description": "Can view and update most features",
        "is_active": true,
        "permissions_count": 28
      },
      {
        "id": 3,
        "name": "Support",
        "slug": "support",
        "description": "Can view and manage complaints",
        "is_active": true,
        "permissions_count": 14
      }
    ],
    "created_at": "2025-01-26T10:00:00.000000Z",
    "updated_at": "2025-01-26T10:00:00.000000Z"
  }
}
```

#### ماذا يحدث في الخلفية:
1. يتم إنشاء المستخدم في قاعدة البيانات
2. يتم التحقق من أن جميع الأدوار المحددة **نشطة** (is_active = true)
3. إذا كان أي دور غير نشط، يتم إرجاع خطأ:
   ```json
   {
     "success": false,
     "message": "Cannot assign inactive roles: Inactive Role",
     "errors": {
       "role_ids": ["Cannot assign inactive roles: Inactive Role"]
     }
   }
   ```
4. إذا كانت جميع الأدوار نشطة، يتم تعيينها للمستخدم تلقائياً
5. المستخدم **يرث جميع الصلاحيات** من الأدوار المخصصة له

---

### 2️⃣ **سيناريو إنشاء دور جديد مع صلاحيات**

#### الخطوات:
1. **السوبر أدمن** يذهب إلى صفحة "إدارة الأدوار والصلاحيات"
2. يضغط على "إضافة دور جديد"
3. يملأ بيانات الدور:
   - الاسم (name) - مثال: "Content Manager"
   - الوصف (description)
   - حالة النشاط (is_active)
   - **الصلاحيات (permission_ids)**: يختار الصلاحيات من القائمة

#### مثال على Request:
```http
POST /api/v1/admin/roles
Content-Type: application/json

{
  "name": "Content Manager",
  "description": "Can manage content, ads, and coupons",
  "is_active": true,
  "permission_ids": [33, 34, 35, 36, 37, 38, 39]
}
```

#### Response:
```json
{
  "success": true,
  "message": "Role created successfully",
  "data": {
    "id": 5,
    "name": "Content Manager",
    "slug": "content-manager",
    "description": "Can manage content, ads, and coupons",
    "is_active": true,
    "permissions_count": 7,
    "users_count": 0,
    "permissions": [
      {
        "id": 33,
        "name": "View Ads",
        "slug": "ads.view",
        "group": "ads"
      },
      {
        "id": 34,
        "name": "Create Ads",
        "slug": "ads.create",
        "group": "ads"
      }
      // ... المزيد من الصلاحيات
    ],
    "created_at": "2025-01-26T10:00:00.000000Z",
    "updated_at": "2025-01-26T10:00:00.000000Z"
  }
}
```

---

### 3️⃣ **سيناريو تعيين أدوار لمستخدم موجود**

#### الخطوات:
1. **السوبر أدمن** يذهب إلى صفحة تفاصيل مستخدم موجود
2. يضغط على "إدارة الأدوار"
3. يختار الأدوار من القائمة أو يبحث عنها
4. يضغط على "حفظ"

#### مثال على Request (تعيين دور واحد):
```http
POST /api/v1/admin/users/5/roles
Content-Type: application/json

{
  "role_id": 2
}
```

#### مثال على Request (استبدال جميع الأدوار):
```http
PUT /api/v1/admin/users/5/roles
Content-Type: application/json

{
  "role_ids": [2, 4]
}
```

#### Response:
```json
{
  "success": true,
  "message": "Role assigned to user successfully",
  "data": {
    "user": {
      "id": 5,
      "name": "أحمد محمد",
      "email": "ahmed@example.com"
    },
    "role": {
      "id": 2,
      "name": "Manager",
      "slug": "manager"
    },
    "roles": [
      {
        "id": 2,
        "name": "Manager",
        "slug": "manager"
      }
    ]
  }
}
```

---

### 4️⃣ **سيناريو التحقق من صلاحيات مستخدم**

#### الخطوات:
1. **السوبر أدمن** يريد التحقق من صلاحيات مستخدم معين
2. يذهب إلى صفحة تفاصيل المستخدم
3. يضغط على "عرض الصلاحيات"

#### مثال على Request:
```http
GET /api/v1/admin/users/5/roles/permissions?group_by=true
```

#### Response:
```json
{
  "success": true,
  "message": "User permissions retrieved successfully",
  "data": {
    "permissions": [
      {
        "id": 1,
        "name": "View Dashboard",
        "slug": "dashboard.view",
        "group": "dashboard",
        "description": "Access to view the dashboard"
      },
      {
        "id": 2,
        "name": "View Users",
        "slug": "users.view",
        "group": "users",
        "description": "View list of users"
      }
      // ... المزيد من الصلاحيات
    ],
    "grouped_permissions": {
      "dashboard": [
        {
          "id": 1,
          "name": "View Dashboard",
          "slug": "dashboard.view"
        }
      ],
      "users": [
        {
          "id": 2,
          "name": "View Users",
          "slug": "users.view"
        }
      ]
      // ... المزيد من المجموعات
    },
    "permissions_count": 28
  }
}
```

---

### 5️⃣ **سيناريو التحقق من صلاحية محددة**

#### الخطوات:
1. في الكود (Backend)، نريد التحقق من صلاحية مستخدم:
```php
// في Controller أو Middleware
if ($user->hasPermission('users.delete')) {
    // يمكن للمستخدم حذف المستخدمين
} else {
    return ApiResponse::forbidden('You do not have permission to delete users');
}
```

2. من API مباشرة:
```http
GET /api/v1/admin/users/5/permissions/check/users.delete
```

#### Response:
```json
{
  "success": true,
  "message": "User has permission",
  "data": {
    "has_permission": true,
    "permission_slug": "users.delete"
  }
}
```

---

### 6️⃣ **سيناريو إدارة الأدوار والصلاحيات من الداشبورد**

#### الخطوات التفصيلية:

##### أ) إنشاء صلاحية جديدة:
1. السوبر أدمن → "إدارة الصلاحيات" → "إضافة صلاحية"
2. يملأ:
   - الاسم: "Manage Reports"
   - الـ Slug: `reports.manage` (auto-generated)
   - المجموعة: "reports"
   - الوصف: "Can view and manage reports"

##### ب) إنشاء دور جديد:
1. السوبر أدمن → "إدارة الأدوار" → "إضافة دور"
2. يملأ بيانات الدور
3. يختار الصلاحيات المطلوبة
4. يحفظ

##### ج) تعيين الدور لمستخدم:
1. السوبر أدمن → "إدارة المستخدمين" → اختيار مستخدم
2. تبويب "الأدوار والصلاحيات"
3. اختيار الأدوار
4. حفظ

---

## 🔄 تدفق العمل الكامل (Complete Workflow)

### الخطوة 1: إعداد النظام (مرة واحدة)
```
1. تشغيل Migrations
   → php artisan migrate

2. تشغيل Seeders لإنشاء الصلاحيات والأدوار الافتراضية
   → php artisan db:seed --class=PermissionSeeder
   → php artisan db:seed --class=RoleSeeder
```

### الخطوة 2: إدارة الصلاحيات (عند الحاجة)
```
السوبر أدمن:
├─ 1. إنشاء صلاحيات جديدة (إذا لزم الأمر)
│  └─ POST /api/v1/admin/permissions
│
└─ 2. عرض جميع الصلاحيات
   └─ GET /api/v1/admin/permissions?group_by=true
```

### الخطوة 3: إدارة الأدوار (عند الحاجة)
```
السوبر أدمن:
├─ 1. إنشاء دور جديد مع صلاحيات
│  └─ POST /api/v1/admin/roles
│     { name, description, permission_ids: [...] }
│
├─ 2. تحديث دور موجود
│  └─ PUT /api/v1/admin/roles/{id}
│
├─ 3. تعيين صلاحيات لدور
│  └─ POST /api/v1/admin/roles/{id}/permissions
│     { permission_ids: [...] }
│
└─ 4. عرض جميع الأدوار
   └─ GET /api/v1/admin/roles
```

### الخطوة 4: إدارة المستخدمين والأدوار
```
السوبر أدمن:
├─ 1. إنشاء مستخدم جديد مع أدوار (في نفس الطلب)
│  └─ POST /api/v1/users
│     { name, email, password, ..., role_ids: [...] }
│
├─ 2. تعيين دور لمستخدم موجود
│  └─ POST /api/v1/admin/users/{id}/roles
│     { role_id: 2 }
│
├─ 3. استبدال جميع أدوار مستخدم
│  └─ PUT /api/v1/admin/users/{id}/roles
│     { role_ids: [2, 3] }
│
├─ 4. إزالة دور من مستخدم
│  └─ DELETE /api/v1/admin/users/{id}/roles/{roleId}
│
├─ 5. عرض أدوار مستخدم
│  └─ GET /api/v1/admin/users/{id}/roles
│
├─ 6. عرض صلاحيات مستخدم (من خلال الأدوار)
│  └─ GET /api/v1/admin/users/{id}/roles/permissions
│
└─ 7. التحقق من صلاحية محددة
   └─ GET /api/v1/admin/users/{id}/permissions/check/{permissionSlug}
```

---

## 🎨 واجهة الداشبورد المقترحة

### صفحة إدارة المستخدمين:
```
┌─────────────────────────────────────────────────────┐
│  إدارة المستخدمين                                   │
├─────────────────────────────────────────────────────┤
│                                                      │
│  [إضافة مستخدم جديد]                                │
│                                                      │
│  ┌──────────────────────────────────────────────┐  │
│  │ اسم المستخدم  │ البريد الإلكتروني │ الأدوار │  │
│  ├──────────────────────────────────────────────┤  │
│  │ أحمد محمد     │ ahmed@example.com │ Manager  │  │
│  │                 │                  │ Support  │  │
│  ├──────────────────────────────────────────────┤  │
│  │ [عرض] [تعديل] [إدارة الأدوار] [حذف]          │  │
│  └──────────────────────────────────────────────┘  │
│                                                      │
└─────────────────────────────────────────────────────┘
```

### نافذة إضافة مستخدم جديد:
```
┌─────────────────────────────────────────────┐
│  إضافة مستخدم جديد                           │
├─────────────────────────────────────────────┤
│  الاسم: [________________]                  │
│  البريد الإلكتروني: [_______________]       │
│  كلمة المرور: [________________]            │
│  تأكيد كلمة المرور: [____________]          │
│  نوع المستخدم: [Dropdown ▼]                │
│  رقم الهاتف: [________________]            │
│                                             │
│  الأدوار:                                   │
│  ☑ Manager                                  │
│  ☐ Support                                  │
│  ☐ Viewer                                   │
│  ☑ Admin                                    │
│                                             │
│  [إلغاء]                    [حفظ]          │
└─────────────────────────────────────────────┘
```

### صفحة إدارة الأدوار:
```
┌─────────────────────────────────────────────────────┐
│  إدارة الأدوار والصلاحيات                           │
├─────────────────────────────────────────────────────┤
│                                                      │
│  [إضافة دور جديد]  [إدارة الصلاحيات]                │
│                                                      │
│  ┌──────────────────────────────────────────────┐  │
│  │ اسم الدور  │ الوصف  │ الصلاحيات │ المستخدمين │  │
│  ├──────────────────────────────────────────────┤  │
│  │ Admin       │ Full... │ 45      │ 3         │  │
│  │ Manager     │ Can...  │ 28      │ 5         │  │
│  │ Support     │ Can...  │ 14      │ 2         │  │
│  ├──────────────────────────────────────────────┤  │
│  │ [عرض] [تعديل] [إدارة الصلاحيات] [حذف]         │  │
│  └──────────────────────────────────────────────┘  │
│                                                      │
└─────────────────────────────────────────────────────┘
```

---

## ✅ نقاط مهمة في السيناريو

### 1. **السوبر أدمن لديه جميع الصلاحيات تلقائياً**
```php
// في User model
public function hasPermission(string $permissionSlug): bool
{
    if ($this->isSuperAdmin()) {
        return true; // السوبر أدمن لديه جميع الصلاحيات
    }
    // ... باقي الكود
}
```

### 2. **المستخدمون يرثون الصلاحيات من الأدوار**
- المستخدم **لا يحتاج** لأدوار محددة إذا كان `type = superAdmin`
- المستخدم العادي يحتاج لأدوار للحصول على صلاحيات

### 3. **لا يمكن تعيين أدوار غير نشطة**
```php
// في UserService::create()
if ($inactiveRoles->isNotEmpty()) {
    // إرجاع خطأ 422
}
```

### 4. **لا يمكن حذف دور لديه مستخدمين**
```php
// في RoleController::destroy()
if ($role->users()->count() > 0) {
    return ApiResponse::error('Cannot delete role with assigned users');
}
```

### 5. **لا يمكن حذف صلاحية مخصصة لأدوار**
```php
// في PermissionController::destroy()
if ($permission->roles()->count() > 0) {
    return ApiResponse::error('Cannot delete permission with assigned roles');
}
```

---

## 🎯 أمثلة عملية من الداشبورد

### مثال 1: إنشاء مدير محتوى جديد
```
1. السوبر أدمن يريد إضافة موظف جديد لإدارة المحتوى

2. يذهب إلى "إضافة مستخدم":
   - الاسم: "سارة أحمد"
   - البريد: "sara@example.com"
   - كلمة المرور: "SecurePass123!"
   - نوع المستخدم: "user"
   - الأدوار: يختار "Content Manager" (إذا كان موجود)
   
   أو يختار أدوار موجودة:
   - Manager (للصلاحيات الأساسية)
   
3. يضغط "حفظ"
   
4. المستخدم يتم إنشاؤه مع الأدوار المحددة
   
5. المستخدم يمكنه الآن:
   - عرض الداشبورد (dashboard.view)
   - إدارة الإعلانات (ads.*)
   - إدارة الكوبونات (coupons.*)
   - حسب الصلاحيات المخصصة للأدوار
```

### مثال 2: تعديل صلاحيات دور موجود
```
1. السوبر أدمن يريد إضافة صلاحية "حذف المستخدمين" لدور "Manager"

2. يذهب إلى "إدارة الأدوار" → "Manager" → "إدارة الصلاحيات"

3. يضيف صلاحية "users.delete" للقائمة

4. يضغط "حفظ"

5. جميع المستخدمين الذين لديهم دور "Manager" الآن يمكنهم حذف المستخدمين
```

### مثال 3: نقل مستخدم من دور إلى آخر
```
1. السوبر أدمن يريد نقل مستخدم من "Viewer" إلى "Manager"

2. يذهب إلى صفحة المستخدم → "إدارة الأدوار"

3. يزيل دور "Viewer" (أو يستبدل جميع الأدوار)

4. يضيف دور "Manager"

5. المستخدم الآن لديه صلاحيات "Manager" فقط
```

---

## 📱 استخدام APIs من الفرونت إند

### React/Next.js Example:
```typescript
// إنشاء مستخدم جديد مع أدوار
const createUserWithRoles = async (userData: {
  name: string;
  email: string;
  password: string;
  role_ids: number[];
}) => {
  const formData = new FormData();
  formData.append('name', userData.name);
  formData.append('email', userData.email);
  formData.append('password', userData.password);
  formData.append('password_confirmation', userData.password);
  formData.append('type', 'user');
  
  // إضافة الأدوار
  userData.role_ids.forEach(roleId => {
    formData.append('role_ids[]', roleId.toString());
  });

  const response = await fetch('/api/v1/users', {
    method: 'POST',
    body: formData,
    credentials: 'include', // مهم للـ session
  });

  return response.json();
};

// التحقق من صلاحية مستخدم
const checkUserPermission = async (userId: number, permissionSlug: string) => {
  const response = await fetch(
    `/api/v1/admin/users/${userId}/permissions/check/${permissionSlug}`,
    {
      credentials: 'include',
    }
  );
  
  const data = await response.json();
  return data.data.has_permission;
};
```

---

## 🔐 الأمان والتحقق

### التحقق في Middleware (مستقبلاً):
```php
// يمكن إضافة middleware للتحقق من الصلاحيات
Route::middleware(['auth', 'permission:users.delete'])->group(function () {
    Route::delete('/users/{user}', [UserController::class, 'destroy']);
});
```

### التحقق في Form Requests (حالياً):
```php
// في UpdateUserRequest
public function authorize(): bool
{
    $user = $this->user();
    
    // SuperAdmin يمكنه تحديث أي مستخدم
    if ($user->isSuperAdmin()) {
        return true;
    }
    
    // التحقق من الصلاحية
    if (!$user->hasPermission('users.update')) {
        return false;
    }
    
    // المستخدم يمكنه تحديث نفسه فقط
    return $this->route('user')->id === $user->id;
}
```

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-26  
**آخر تحديث:** 2025-01-26


