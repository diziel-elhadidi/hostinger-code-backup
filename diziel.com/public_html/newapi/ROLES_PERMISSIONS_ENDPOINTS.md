# 📋 نظام الأدوار والصلاحيات - Roles & Permissions System

**التاريخ:** 2025-01-26  
**الحالة:** ✅ **مكتمل**

---

## 🎯 نظرة عامة على النظام

نظام شامل لإدارة الأدوار والصلاحيات في الداشبورد. يسمح للسوبر أدمن بإنشاء وإدارة الأدوار والصلاحيات وتعيينها للمستخدمين من خلال واجهة الداشبورد.

### السيناريو (Scenario)

1. **السوبر أدمن** يمكنه:
   - إنشاء أدوار جديدة (Roles) مع صلاحيات محددة
   - إنشاء صلاحيات جديدة (Permissions) وتنظيمها في مجموعات
   - تعيين صلاحيات لأدوار
   - تعيين أدوار لمستخدمين
   - إدارة جميع الأدوار والصلاحيات (CRUD)

2. **المستخدمون** يرثون الصلاحيات من الأدوار المخصصة لهم

3. **التحقق من الصلاحيات** يتم في:
   - الـ Middleware
   - الـ Form Requests
   - الـ Controllers (إذا لزم الأمر)

---

## 🔐 Authentication

جميع الـ endpoints التالية تحتاج إلى:
- ✅ **Authentication**: SuperAdmin فقط
- ✅ **Base URL**: `/api/v1/admin`
- ✅ **Middleware**: `auth`, `superAdmin`, `throttle:60,1`

---

## 📍 جميع Endpoints

### 🎭 الأدوار (Roles)

#### **1️⃣ GET /api/v1/admin/roles**
**الحصول على جميع الأدوار**

**Description:** استرجاع قائمة بجميع الأدوار مع إمكانية البحث والتصفية

**Authentication:** ✅ SuperAdmin فقط

**Query Parameters:**
- `page` (optional): رقم الصفحة
- `per_page` (optional): عدد النتائج في الصفحة (default: 15)
- `is_active` (optional): فلترة حسب الحالة (true/false)
- `search` (optional): البحث في الاسم، الـ slug، والوصف

**Example Request:**
```http
GET /api/v1/admin/roles?page=1&per_page=20&is_active=true&search=admin
```

**Response:**
```json
{
  "success": true,
  "message": "Roles retrieved successfully",
  "data": {
    "roles": [
      {
        "id": 1,
        "name": "Admin",
        "slug": "admin",
        "description": "Full access to all dashboard features",
        "is_active": true,
        "permissions_count": 45,
        "users_count": 3,
        "permissions": [],
        "created_at": "2025-01-26T10:00:00.000000Z",
        "updated_at": "2025-01-26T10:00:00.000000Z"
      }
    ],
    "pagination": {
      "current_page": 1,
      "last_page": 1,
      "per_page": 20,
      "total": 1
    }
  }
}
```

**Status Codes:**
- `200` - Success
- `403` - Forbidden (ليس SuperAdmin)

---

#### **2️⃣ POST /api/v1/admin/roles**
**إنشاء دور جديد**

**Description:** إنشاء دور جديد مع إمكانية تعيين صلاحيات له مباشرة

**Authentication:** ✅ SuperAdmin فقط

**Request Body:**
```json
{
  "name": "Manager",
  "slug": "manager",
  "description": "Can view and update most features",
  "is_active": true,
  "permission_ids": [1, 2, 3, 4, 5]
}
```

**Validation Rules:**
- `name`: required, string, max:255, unique:roles,name
- `slug`: nullable, string, max:255, unique:roles,slug (auto-generated from name if not provided)
- `description`: nullable, string, max:1000
- `is_active`: nullable, boolean
- `permission_ids`: nullable, array
- `permission_ids.*`: integer, exists:permissions,id

**Example Request:**
```http
POST /api/v1/admin/roles
Content-Type: application/json

{
  "name": "Manager",
  "description": "Manager role with limited permissions",
  "is_active": true,
  "permission_ids": [1, 2, 3]
}
```

**Response:**
```json
{
  "success": true,
  "message": "Role created successfully",
  "data": {
    "id": 2,
    "name": "Manager",
    "slug": "manager",
    "description": "Manager role with limited permissions",
    "is_active": true,
    "permissions_count": 3,
    "users_count": 0,
    "permissions": [
      {
        "id": 1,
        "name": "View Dashboard",
        "slug": "dashboard.view",
        "group": "dashboard"
      }
    ],
    "created_at": "2025-01-26T10:00:00.000000Z",
    "updated_at": "2025-01-26T10:00:00.000000Z"
  }
}
```

**Status Codes:**
- `201` - Created
- `403` - Forbidden
- `422` - Validation error

---

#### **3️⃣ GET /api/v1/admin/roles/{role}**
**الحصول على دور معين**

**Description:** استرجاع معلومات دور معين مع صلاحياته والمستخدمين الذين لديهم هذا الدور

**Authentication:** ✅ SuperAdmin فقط

**Parameters:**
- `role` (path, required): ID أو slug للدور

**Example Request:**
```http
GET /api/v1/admin/roles/1
```

**Response:**
```json
{
  "success": true,
  "message": "Role retrieved successfully",
  "data": {
    "id": 1,
    "name": "Admin",
    "slug": "admin",
    "description": "Full access to all dashboard features",
    "is_active": true,
    "permissions_count": 45,
    "users_count": 3,
    "permissions": [
      {
        "id": 1,
        "name": "View Dashboard",
        "slug": "dashboard.view",
        "group": "dashboard",
        "description": "Access to view the dashboard"
      }
    ],
    "created_at": "2025-01-26T10:00:00.000000Z",
    "updated_at": "2025-01-26T10:00:00.000000Z"
  }
}
```

**Status Codes:**
- `200` - Success
- `404` - Role not found
- `403` - Forbidden

---

#### **4️⃣ PUT /api/v1/admin/roles/{role}**
**تحديث دور**

**Description:** تحديث معلومات دور معين

**Authentication:** ✅ SuperAdmin فقط

**Request Body:**
```json
{
  "name": "Updated Manager",
  "description": "Updated description",
  "is_active": false
}
```

**Validation Rules:**
- `name`: sometimes, required, string, max:255, unique:roles,name except current role
- `slug`: sometimes, nullable, string, max:255, unique:roles,slug except current role
- `description`: sometimes, nullable, string, max:1000
- `is_active`: sometimes, nullable, boolean

**Response:**
```json
{
  "success": true,
  "message": "Role updated successfully",
  "data": {
    "id": 2,
    "name": "Updated Manager",
    "slug": "manager",
    "description": "Updated description",
    "is_active": false,
    "permissions_count": 3,
    "users_count": 0,
    "created_at": "2025-01-26T10:00:00.000000Z",
    "updated_at": "2025-01-26T10:05:00.000000Z"
  }
}
```

**Status Codes:**
- `200` - Success
- `404` - Role not found
- `403` - Forbidden
- `422` - Validation error

---

#### **5️⃣ DELETE /api/v1/admin/roles/{role}**
**حذف دور**

**Description:** حذف دور معين (لا يمكن حذفه إذا كان لديه مستخدمين)

**Authentication:** ✅ SuperAdmin فقط

**Response:**
```json
{
  "success": true,
  "message": "Role deleted successfully",
  "data": null
}
```

**Status Codes:**
- `200` - Success
- `404` - Role not found
- `403` - Forbidden
- `422` - Cannot delete role with assigned users

---

#### **6️⃣ GET /api/v1/admin/roles/{role}/permissions**
**الحصول على صلاحيات دور**

**Description:** استرجاع جميع الصلاحيات المخصصة لدور معين

**Authentication:** ✅ SuperAdmin فقط

**Response:**
```json
{
  "success": true,
  "message": "Role permissions retrieved successfully",
  "data": [
    {
      "id": 1,
      "name": "View Dashboard",
      "slug": "dashboard.view",
      "group": "dashboard",
      "description": "Access to view the dashboard"
    }
  ]
}
```

---

#### **7️⃣ POST /api/v1/admin/roles/{role}/permissions**
**تعيين صلاحيات لدور**

**Description:** تعيين أو استبدال صلاحيات دور معين

**Authentication:** ✅ SuperAdmin فقط

**Request Body:**
```json
{
  "permission_ids": [1, 2, 3, 4, 5]
}
```

**Validation Rules:**
- `permission_ids`: required, array
- `permission_ids.*`: integer, exists:permissions,id

**Response:**
```json
{
  "success": true,
  "message": "Permissions assigned to role successfully",
  "data": {
    "id": 2,
    "name": "Manager",
    "slug": "manager",
    "permissions": [
      {
        "id": 1,
        "name": "View Dashboard",
        "slug": "dashboard.view"
      }
    ]
  }
}
```

---

#### **8️⃣ GET /api/v1/admin/roles/{role}/users**
**الحصول على مستخدمي دور**

**Description:** استرجاع جميع المستخدمين الذين لديهم دور معين

**Authentication:** ✅ SuperAdmin فقط

**Query Parameters:**
- `page` (optional): رقم الصفحة
- `per_page` (optional): عدد النتائج في الصفحة

**Response:**
```json
{
  "success": true,
  "message": "Role users retrieved successfully",
  "data": {
    "users": [
      {
        "id": 1,
        "name": "John Doe",
        "email": "john@example.com",
        "roles": []
      }
    ],
    "pagination": {
      "current_page": 1,
      "last_page": 1,
      "per_page": 15,
      "total": 1
    }
  }
}
```

---

### 🔐 الصلاحيات (Permissions)

#### **9️⃣ GET /api/v1/admin/permissions**
**الحصول على جميع الصلاحيات**

**Description:** استرجاع قائمة بجميع الصلاحيات مع إمكانية البحث والتصفية

**Authentication:** ✅ SuperAdmin فقط

**Query Parameters:**
- `page` (optional): رقم الصفحة
- `per_page` (optional): عدد النتائج في الصفحة (default: 15)
- `group` (optional): فلترة حسب المجموعة
- `search` (optional): البحث في الاسم، الـ slug، المجموعة، والوصف
- `group_by` (optional): تجميع الصلاحيات حسب المجموعة (true/false)

**Example Request:**
```http
GET /api/v1/admin/permissions?group=dashboard&group_by=true
```

**Response:**
```json
{
  "success": true,
  "message": "Permissions retrieved successfully",
  "data": {
    "permissions": [
      {
        "id": 1,
        "name": "View Dashboard",
        "slug": "dashboard.view",
        "group": "dashboard",
        "description": "Access to view the dashboard",
        "roles_count": 3,
        "created_at": "2025-01-26T10:00:00.000000Z",
        "updated_at": "2025-01-26T10:00:00.000000Z"
      }
    ],
    "grouped_permissions": null,
    "pagination": {
      "current_page": 1,
      "last_page": 2,
      "per_page": 15,
      "total": 45
    }
  }
}
```

---

#### **🔟 POST /api/v1/admin/permissions**
**إنشاء صلاحية جديدة**

**Description:** إنشاء صلاحية جديدة

**Authentication:** ✅ SuperAdmin فقط

**Request Body:**
```json
{
  "name": "Custom Permission",
  "slug": "custom.permission",
  "group": "custom",
  "description": "Custom permission description"
}
```

**Validation Rules:**
- `name`: required, string, max:255
- `slug`: nullable, string, max:255, unique:permissions,slug (auto-generated from name if not provided)
- `group`: nullable, string, max:100
- `description`: nullable, string, max:1000

**Response:**
```json
{
  "success": true,
  "message": "Permission created successfully",
  "data": {
    "id": 46,
    "name": "Custom Permission",
    "slug": "custom.permission",
    "group": "custom",
    "description": "Custom permission description",
    "created_at": "2025-01-26T10:00:00.000000Z",
    "updated_at": "2025-01-26T10:00:00.000000Z"
  }
}
```

**Status Codes:**
- `201` - Created
- `403` - Forbidden
- `422` - Validation error

---

#### **1️⃣1️⃣ GET /api/v1/admin/permissions/{permission}**
**الحصول على صلاحية معينة**

**Description:** استرجاع معلومات صلاحية معينة مع الأدوار التي لديها هذه الصلاحية

**Authentication:** ✅ SuperAdmin فقط

**Response:**
```json
{
  "success": true,
  "message": "Permission retrieved successfully",
  "data": {
    "id": 1,
    "name": "View Dashboard",
    "slug": "dashboard.view",
    "group": "dashboard",
    "description": "Access to view the dashboard",
    "roles_count": 3,
    "created_at": "2025-01-26T10:00:00.000000Z",
    "updated_at": "2025-01-26T10:00:00.000000Z"
  }
}
```

---

#### **1️⃣2️⃣ PUT /api/v1/admin/permissions/{permission}**
**تحديث صلاحية**

**Description:** تحديث معلومات صلاحية معينة

**Authentication:** ✅ SuperAdmin فقط

**Request Body:**
```json
{
  "name": "Updated Permission",
  "description": "Updated description",
  "group": "updated-group"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Permission updated successfully",
  "data": {
    "id": 1,
    "name": "Updated Permission",
    "slug": "dashboard.view",
    "group": "updated-group",
    "description": "Updated description",
    "created_at": "2025-01-26T10:00:00.000000Z",
    "updated_at": "2025-01-26T10:05:00.000000Z"
  }
}
```

---

#### **1️⃣3️⃣ DELETE /api/v1/admin/permissions/{permission}**
**حذف صلاحية**

**Description:** حذف صلاحية معينة (لا يمكن حذفها إذا كانت مخصصة لأدوار)

**Authentication:** ✅ SuperAdmin فقط

**Response:**
```json
{
  "success": true,
  "message": "Permission deleted successfully",
  "data": null
}
```

**Status Codes:**
- `200` - Success
- `404` - Permission not found
- `403` - Forbidden
- `422` - Cannot delete permission with assigned roles

---

#### **1️⃣4️⃣ GET /api/v1/admin/permissions/{permission}/roles**
**الحصول على أدوار صلاحية**

**Description:** استرجاع جميع الأدوار التي لديها صلاحية معينة

**Authentication:** ✅ SuperAdmin فقط

**Response:**
```json
{
  "success": true,
  "message": "Permission roles retrieved successfully",
  "data": [
    {
      "id": 1,
      "name": "Admin",
      "slug": "admin",
      "description": "Full access to all dashboard features",
      "is_active": true
    }
  ]
}
```

---

#### **1️⃣5️⃣ GET /api/v1/admin/permissions/groups/list**
**الحصول على مجموعات الصلاحيات**

**Description:** استرجاع قائمة بجميع مجموعات الصلاحيات الفريدة

**Authentication:** ✅ SuperAdmin فقط

**Response:**
```json
{
  "success": true,
  "message": "Permission groups retrieved successfully",
  "data": [
    "dashboard",
    "users",
    "drivers",
    "vehicles",
    "trips",
    "complaints",
    "coupons",
    "ads",
    "transactions",
    "wallets",
    "notifications",
    "settings",
    "statistics",
    "roles",
    "permissions"
  ]
}
```

---

### 👤 تعيين الأدوار للمستخدمين (User Roles)

#### **1️⃣6️⃣ GET /api/v1/admin/users/{user}/roles**
**الحصول على أدوار مستخدم**

**Description:** استرجاع جميع الأدوار المخصصة لمستخدم معين

**Authentication:** ✅ SuperAdmin فقط

**Parameters:**
- `user` (path, required): ID المستخدم

**Response:**
```json
{
  "success": true,
  "message": "User roles retrieved successfully",
  "data": [
    {
      "id": 1,
      "name": "Admin",
      "slug": "admin",
      "description": "Full access to all dashboard features",
      "is_active": true,
      "permissions_count": 45
    }
  ]
}
```

---

#### **1️⃣7️⃣ GET /api/v1/admin/users/{user}/roles/permissions**
**الحصول على صلاحيات مستخدم**

**Description:** استرجاع جميع الصلاحيات التي يمتلكها مستخدم معين (من خلال الأدوار)

**Authentication:** ✅ SuperAdmin فقط

**Query Parameters:**
- `group` (optional): فلترة حسب المجموعة
- `group_by` (optional): تجميع الصلاحيات حسب المجموعة (true/false)

**Response:**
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
      }
    ],
    "grouped_permissions": null,
    "permissions_count": 45
  }
}
```

---

#### **1️⃣8️⃣ POST /api/v1/admin/users/{user}/roles**
**تعيين دور لمستخدم**

**Description:** إضافة دور جديد لمستخدم معين

**Authentication:** ✅ SuperAdmin فقط

**Request Body:**
```json
{
  "role_id": 2
}
```

**Validation Rules:**
- `role_id`: required, integer, exists:roles,id

**Response:**
```json
{
  "success": true,
  "message": "Role assigned to user successfully",
  "data": {
    "user": {
      "id": 1,
      "name": "John Doe",
      "email": "john@example.com"
    },
    "role": {
      "id": 2,
      "name": "Manager",
      "slug": "manager"
    },
    "roles": [
      {
        "id": 1,
        "name": "Admin",
        "slug": "admin"
      },
      {
        "id": 2,
        "name": "Manager",
        "slug": "manager"
      }
    ]
  }
}
```

**Status Codes:**
- `200` - Success
- `422` - Validation error (role inactive)
- `403` - Forbidden

---

#### **1️⃣9️⃣ PUT /api/v1/admin/users/{user}/roles**
**استبدال أدوار مستخدم**

**Description:** استبدال جميع أدوار مستخدم معين بأدوار جديدة (sync)

**Authentication:** ✅ SuperAdmin فقط

**Request Body:**
```json
{
  "role_ids": [2, 3]
}
```

**Validation Rules:**
- `role_ids`: required, array
- `role_ids.*`: integer, exists:roles,id

**Response:**
```json
{
  "success": true,
  "message": "User roles synced successfully",
  "data": {
    "user": {
      "id": 1,
      "name": "John Doe",
      "email": "john@example.com"
    },
    "roles": [
      {
        "id": 2,
        "name": "Manager",
        "slug": "manager"
      },
      {
        "id": 3,
        "name": "Support",
        "slug": "support"
      }
    ]
  }
}
```

---

#### **2️⃣0️⃣ DELETE /api/v1/admin/users/{user}/roles/{role}**
**إزالة دور من مستخدم**

**Description:** إزالة دور معين من مستخدم

**Authentication:** ✅ SuperAdmin فقط

**Response:**
```json
{
  "success": true,
  "message": "Role removed from user successfully",
  "data": {
    "user": {
      "id": 1,
      "name": "John Doe",
      "email": "john@example.com"
    },
    "roles": []
  }
}
```

---

#### **2️⃣1️⃣ GET /api/v1/admin/users/{user}/roles/check-role/{roleSlug}**
**التحقق من وجود دور لمستخدم**

**Description:** التحقق من وجود دور معين لمستخدم

**Authentication:** ✅ SuperAdmin فقط

**Parameters:**
- `user` (path, required): ID المستخدم
- `roleSlug` (path, required): slug الدور

**Response:**
```json
{
  "success": true,
  "message": "User has role",
  "data": {
    "has_role": true,
    "role_slug": "admin"
  }
}
```

---

#### **2️⃣2️⃣ GET /api/v1/admin/users/{user}/permissions/check/{permissionSlug}**
**التحقق من وجود صلاحية لمستخدم**

**Description:** التحقق من وجود صلاحية معينة لمستخدم (من خلال الأدوار)

**Authentication:** ✅ SuperAdmin فقط

**Parameters:**
- `user` (path, required): ID المستخدم
- `permissionSlug` (path, required): slug الصلاحية

**Response:**
```json
{
  "success": true,
  "message": "User has permission",
  "data": {
    "has_permission": true,
    "permission_slug": "dashboard.view"
  }
}
```

---

## 📊 الصلاحيات الافتراضية (Default Permissions)

عند تشغيل `php artisan db:seed --class=PermissionSeeder`، سيتم إنشاء الصلاحيات التالية:

### Dashboard
- `dashboard.view` - View Dashboard

### Users Management
- `users.view` - View Users
- `users.create` - Create Users
- `users.update` - Update Users
- `users.delete` - Delete Users

### Drivers Management
- `drivers.view` - View Drivers
- `drivers.create` - Create Drivers
- `drivers.update` - Update Drivers
- `drivers.delete` - Delete Drivers
- `drivers.verify` - Verify Drivers

### Vehicles Management
- `vehicles.view` - View Vehicles
- `vehicles.create` - Create Vehicles
- `vehicles.update` - Update Vehicles
- `vehicles.delete` - Delete Vehicles
- `vehicles.verify` - Verify Vehicles

### Vehicle Types Management
- `vehicle-types.view` - View Vehicle Types
- `vehicle-types.create` - Create Vehicle Types
- `vehicle-types.update` - Update Vehicle Types
- `vehicle-types.delete` - Delete Vehicle Types

### Trips Management
- `trips.view` - View Trips
- `trips.create` - Create Trips
- `trips.update` - Update Trips
- `trips.delete` - Delete Trips
- `trips.cancel` - Cancel Trips

### Trip Offers Management
- `trip-offers.view` - View Trip Offers
- `trip-offers.manage` - Manage Trip Offers

### Complaints Management
- `complaints.view` - View Complaints
- `complaints.create` - Create Complaints
- `complaints.update` - Update Complaints
- `complaints.resolve` - Resolve Complaints

### Coupons Management
- `coupons.view` - View Coupons
- `coupons.create` - Create Coupons
- `coupons.update` - Update Coupons
- `coupons.delete` - Delete Coupons

### Ads Management
- `ads.view` - View Ads
- `ads.create` - Create Ads
- `ads.update` - Update Ads
- `ads.delete` - Delete Ads

### Transactions Management
- `transactions.view` - View Transactions
- `transactions.manage` - Manage Transactions

### Wallets Management
- `wallets.view` - View Wallets
- `wallets.manage` - Manage Wallets

### Notifications Management
- `notifications.view` - View Notifications
- `notifications.send` - Send Notifications

### Settings Management
- `settings.view` - View Settings
- `settings.update` - Update Settings

### Statistics
- `statistics.view` - View Statistics

### Roles & Permissions Management
- `roles.view` - View Roles
- `roles.create` - Create Roles
- `roles.update` - Update Roles
- `roles.delete` - Delete Roles
- `roles.assign` - Assign Roles

- `permissions.view` - View Permissions
- `permissions.create` - Create Permissions
- `permissions.update` - Update Permissions
- `permissions.delete` - Delete Permissions
- `permissions.assign` - Assign Permissions

---

## 🎭 الأدوار الافتراضية (Default Roles)

عند تشغيل `php artisan db:seed --class=RoleSeeder`، سيتم إنشاء الأدوار التالية:

### 1. Admin (admin)
- **الوصف:** Full access to all dashboard features
- **الصلاحيات:** جميع الصلاحيات (45 صلاحية)

### 2. Manager (manager)
- **الوصف:** Can view and update most features, but cannot delete
- **الصلاحيات:** عرض وتحديث معظم الميزات بدون حذف

### 3. Support (support)
- **الوصف:** Can view and manage complaints, trips, and users
- **الصلاحيات:** عرض وإدارة الشكاوى، الرحلات، والمستخدمين

### 4. Viewer (viewer)
- **الوصف:** Can only view dashboard and statistics
- **الصلاحيات:** عرض فقط بدون تعديل

---

## 🔧 خطوات الإعداد

1. **تشغيل Migrations:**
```bash
php artisan migrate
```

2. **تشغيل Seeders:**
```bash
php artisan db:seed --class=PermissionSeeder
php artisan db:seed --class=RoleSeeder
```

أو لتشغيل جميع الـ seeders:
```bash
php artisan db:seed
```

---

## 💡 أمثلة الاستخدام

### مثال 1: إنشاء دور جديد مع صلاحيات

```bash
curl -X POST "http://localhost:8000/api/v1/admin/roles" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json" \
  -H "Cookie: laravel_session=..." \
  -d '{
    "name": "Content Manager",
    "description": "Can manage content and ads",
    "is_active": true,
    "permission_ids": [33, 34, 35, 36]
  }'
```

### مثال 2: تعيين دور لمستخدم

```bash
curl -X POST "http://localhost:8000/api/v1/admin/users/1/roles" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json" \
  -H "Cookie: laravel_session=..." \
  -d '{
    "role_id": 2
  }'
```

### مثال 3: الحصول على صلاحيات مستخدم

```bash
curl -X GET "http://localhost:8000/api/v1/admin/users/1/roles/permissions?group_by=true" \
  -H "Accept: application/json" \
  -H "Cookie: laravel_session=..."
```

### مثال 4: التحقق من صلاحية مستخدم

```bash
curl -X GET "http://localhost:8000/api/v1/admin/users/1/permissions/check/dashboard.view" \
  -H "Accept: application/json" \
  -H "Cookie: laravel_session=..."
```

---

## 📝 ملاحظات مهمة

1. **Super Admin:** السوبر أدمن لديه جميع الصلاحيات تلقائياً ولا يحتاج إلى أدوار

2. **الصلاحيات الموروثة:** المستخدمون يرثون الصلاحيات من جميع الأدوار المخصصة لهم

3. **عدم إمكانية الحذف:**
   - لا يمكن حذف دور إذا كان لديه مستخدمين
   - لا يمكن حذف صلاحية إذا كانت مخصصة لأدوار

4. **الأدوار غير النشطة:** لا يمكن تعيين أدوار غير نشطة للمستخدمين

5. **التحقق من الصلاحيات:** يمكن استخدام `$user->hasPermission('permission.slug')` أو `$user->hasRole('role.slug')` في الكود

---

## 🔒 Security Notes

- جميع الـ endpoints محمية بـ SuperAdmin middleware
- التحقق من الصلاحيات يتم في Form Requests
- جميع العمليات يتم تسجيلها (logging)

---

**تم إنشاء هذا الملف بتاريخ:** 2025-01-26  
**آخر تحديث:** 2025-01-26


