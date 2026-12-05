# Authentication & Authorization Documentation

## Overview

The Jeeteak Backend API uses **session-based authentication** powered by Laravel Fortify. This document explains the authentication flows, authorization patterns, and security mechanisms.

## Table of Contents

1. [Authentication Methods](#authentication-methods)
2. [User Types](#user-types)
3. [Authentication Flow](#authentication-flow)
4. [Authorization Patterns](#authorization-patterns)
5. [Security Features](#security-features)
6. [API Endpoints](#api-endpoints)
7. [Code Examples](#code-examples)

---

## Authentication Methods

### Session-Based Authentication

The API uses Laravel's session-based authentication with cookies:

- **Session Cookie:** `laravel_session`
- **CSRF Protection:** Enabled for state-changing operations
- **Cookie Lifetime:** Configured in `config/session.php`

**Headers Required:**
```http
Cookie: laravel_session=<session-token>
X-CSRF-TOKEN: <csrf-token>  (for POST/PUT/DELETE requests)
```

### Swagger Authentication

When using the Swagger UI (`/api/documentation`):
1. Login via the `/auth/login` or `/driver/login` endpoint
2. Session cookie is automatically set
3. Subsequent requests use the session cookie

---

## User Types

The system supports three user types (defined in `app/Enums/UserType.php`):

### 1. Regular User (`UserType::User`)
- Can create trip requests
- Can manage their own profile
- Cannot access driver or admin features

### 2. Driver (`UserType::Driver`)
- Can create trip offers
- Can manage their own driver profile, documents, and vehicles
- Cannot access admin features or other drivers' data

### 3. Super Admin (`UserType::SuperAdmin`)
- Full system access
- Can manage all users, drivers, and resources
- Can verify documents and vehicles
- Bypasses most authorization checks

---

## Authentication Flow

### Regular User Registration & Login

```mermaid
sequenceDiagram
    participant Client
    participant API
    participant Database
    
    Client->>API: POST /api/v1/auth/register
    API->>Database: Create User
    Database-->>API: User Created
    API-->>Client: 201 Created + Session Cookie
    
    Client->>API: POST /api/v1/auth/login
    API->>Database: Verify Credentials
    Database-->>API: User Found
    API-->>Client: 200 OK + Session Cookie
    
    Client->>API: GET /api/v1/auth/me (with cookie)
    API-->>Client: 200 OK + User Data
```

### Driver Registration

Driver registration is more complex as it includes document upload:

```mermaid
sequenceDiagram
    participant Client
    participant API
    participant UserService
    participant DriverService
    participant DocumentService
    
    Client->>API: POST /api/v1/driver/register (with documents)
    API->>UserService: Create User (type: Driver)
    UserService-->>API: User Created
    API->>DriverService: Create Driver Profile
    DriverService-->>API: Driver Created
    API->>DocumentService: Upload Documents
    DocumentService-->>API: Documents Uploaded
    API-->>Client: 201 Created + Session Cookie
```

---

## Authorization Patterns

### 1. Middleware-Based Authorization

#### SuperAdmin Middleware

**Location:** `app/Http/Middleware/Authorization/EnsureUserIsSuperAdmin.php`

**Usage:**
```php
Route::get('/users', [UserController::class, 'index'])
    ->middleware('superAdmin')
    ->name('v1.users.index');
```

**Behavior:**
- Checks if authenticated user is a SuperAdmin
- Returns 403 Forbidden if not
- Used for admin-only endpoints

#### User Type Middleware

**Location:** `app/Http/Middleware/Authorization/EnsureUserType.php`

**Usage:**
```php
Route::middleware(['auth', 'userType:driver,super_admin'])
    ->group(function () {
        // Driver and Admin only routes
    });
```

### 2. Form Request Authorization

**Pattern:** Authorization logic in Form Request's `authorize()` method

**Example:** `UpdateDriverRequest`
```php
public function authorize(): bool
{
    $driver = $this->route('driver');
    $user = $this->user();
    
    // Owner or SuperAdmin can update
    return $driver->user_id === $user->id || $user->isSuperAdmin();
}
```

**Benefits:**
- Centralized authorization logic
- Automatic 403 response on failure
- Reusable across controllers

### 3. Trait-Based Authorization

#### AuthorizesDriverAccess Trait

**Location:** `app/Traits/AuthorizesDriverAccess.php`

**Purpose:** Reusable authorization logic for driver resources

**Usage:**
```php
class UpdateDriverRequest extends FormRequest
{
    use AuthorizesDriverAccess;
    
    public function authorize(): bool
    {
        return $this->canAccessDriver($this->route('driver'));
    }
}
```

**Pattern:**
```php
protected function canAccessDriver(?Driver $driver): bool
{
    if (!$driver) return false;
    
    $user = $this->user();
    
    // Owner can access OR SuperAdmin can access
    return $driver->user_id === $user->id || $user->isSuperAdmin();
}
```

---

## Security Features

### 1. Rate Limiting

**Public Endpoints:**
- Registration: `5 requests/minute`
- Login: `5 requests/minute`
- Password Reset: `3 requests/minute`
- Driver Registration: `3 requests/minute`

**Protected Endpoints:**
- All authenticated endpoints: `60 requests/minute`

**Configuration:** Defined in route files (`routes/api/v1/routes.php`)

**Example:**
```php
Route::post('/login', [AuthController::class, 'login'])
    ->middleware('throttle:5,1')
    ->name('v1.auth.login');
```

### 2. Password Security

- **Hashing:** Bcrypt (via Laravel's `hashed` cast)
- **Validation:** Minimum 8 characters (configurable via `PasswordValidationRules`)
- **Reset:** Secure token-based password reset

### 3. Session Security

**Configuration:** `config/session.php`
- **HTTP Only:** Cookies not accessible via JavaScript
- **Same Site:** CSRF protection
- **Secure:** HTTPS only in production

### 4. Security Headers

**Middleware:** `app/Http/Middleware/SecurityHeaders.php`

**Headers Added:**
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `X-XSS-Protection: 1; mode=block`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Strict-Transport-Security` (HTTPS only)

### 5. Two-Factor Authentication

**Status:** Available via Laravel Fortify
**Access:** Web-based settings routes (`/settings/two-factor-authentication`)

---

## API Endpoints

### User Authentication

| Method | Endpoint | Auth | Rate Limit | Description |
|--------|----------|------|------------|-------------|
| POST | `/api/v1/auth/register` | No | 5/min | Register new user |
| POST | `/api/v1/auth/login` | No | 5/min | Login user |
| POST | `/api/v1/auth/logout` | Yes | 60/min | Logout user |
| GET | `/api/v1/auth/me` | Yes | 60/min | Get current user |
| POST | `/api/v1/auth/forgot-password` | No | 3/min | Request password reset |
| POST | `/api/v1/auth/reset-password` | No | 3/min | Reset password |

### Driver Authentication

| Method | Endpoint | Auth | Rate Limit | Description |
|--------|----------|------|------------|-------------|
| POST | `/api/v1/driver/register` | No | 3/min | Register new driver (with documents) |
| POST | `/api/v1/driver/login` | No | 5/min | Login driver |
| POST | `/api/v1/driver/logout` | Yes | 60/min | Logout driver |
| GET | `/api/v1/driver/me` | Yes | 60/min | Get current driver |
| POST | `/api/v1/driver/forgot-password` | No | 3/min | Request password reset |
| POST | `/api/v1/driver/reset-password` | No | 3/min | Reset password |

---

## Code Examples

### 1. User Registration (Client)

```javascript
// Register new user
const response = await fetch('http://localhost:8000/api/v1/auth/register', {
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
    },
    credentials: 'include', // Important: Include cookies
    body: JSON.stringify({
        name: 'John Doe',
        email: 'john@example.com',
        password: 'password123',
        password_confirmation: 'password123',
        type: 'user'
    })
});

const data = await response.json();
// Session cookie is automatically set
```

### 2. Login (Client)

```javascript
// Login existing user
const response = await fetch('http://localhost:8000/api/v1/auth/login', {
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
    },
    credentials: 'include',
    body: JSON.stringify({
        email: 'john@example.com',
        password: 'password123'
    })
});

const data = await response.json();
```

### 3. Authenticated Request (Client)

```javascript
// Make authenticated request
const response = await fetch('http://localhost:8000/api/v1/auth/me', {
    method: 'GET',
    headers: {
        'Accept': 'application/json',
    },
    credentials: 'include' // Sends session cookie
});

const userData = await response.json();
```

### 4. Adding Authorization to Form Request (Backend)

```php
<?php

namespace App\Http\Requests\Trip;

use Illuminate\Foundation\Http\FormRequest;

class UpdateTripRequest extends FormRequest
{
    public function authorize(): bool
    {
        $trip = $this->route('trip');
        $user = $this->user();
        
        // Only trip owner or SuperAdmin can update
        return $trip->user_id === $user->id || $user->isSuperAdmin();
    }
    
    public function rules(): array
    {
        return [
            'pickup_address' => ['sometimes', 'required', 'string', 'max:255'],
            'destination_address' => ['sometimes', 'required', 'string', 'max:255'],
            // ... other rules
        ];
    }
}
```

### 5. Creating Protected Route (Backend)

```php
<?php

use App\Http\Controllers\Trip\TripController;

// SuperAdmin only route
Route::get('/trips/all', [TripController::class, 'adminIndex'])
    ->middleware(['auth', 'superAdmin', 'throttle:60,1'])
    ->name('v1.trips.admin-index');

// Authenticated users only
Route::get('/trips', [TripController::class, 'index'])
    ->middleware(['auth', 'throttle:60,1'])
    ->name('v1.trips.index');
```

### 6. Checking User Type in Controller (Backend)

```php
<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;

class ExampleController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        
        // Check user type
        if ($user->isDriver()) {
            // Driver-specific logic
            return $this->getDriverTrips($user->driver);
        }
        
        if ($user->isSuperAdmin()) {
            // Admin sees all trips
            return $this->getAllTrips();
        }
        
        // Regular user sees their trips
        return $this->getUserTrips($user);
    }
}
```

---

## Authorization Matrix

### Resource Access Control

| Resource | Owner | Driver | SuperAdmin |
|----------|-------|--------|------------|
| Own User Profile | ✅ Read/Update | ✅ Read/Update | ✅ Full Access |
| Other User Profiles | ❌ | ❌ | ✅ Full Access |
| Own Driver Profile | N/A | ✅ Read/Update | ✅ Full Access |
| Other Driver Profiles | ❌ | ❌ Read Only | ✅ Full Access |
| Own Vehicles | N/A | ✅ Full Access | ✅ Full Access |
| Other Vehicles | ❌ | ❌ | ✅ Full Access |
| Own Documents | N/A | ✅ Full Access | ✅ Full Access |
| Document Verification | ❌ | ❌ | ✅ Only |
| Own Trips | ✅ Full Access | ✅ Full Access | ✅ Full Access |
| Other Trips | ❌ | 🔸 View if accepted | ✅ Full Access |
| Trip Offers | 🔸 Create only as driver | ✅ Create/Manage | ✅ Full Access |

**Legend:**
- ✅ Allowed
- ❌ Denied
- 🔸 Conditional
- N/A: Not applicable

---

## Best Practices

### For Frontend Developers

1. **Always include credentials**
   ```javascript
   fetch(url, { credentials: 'include' })
   ```

2. **Handle 401 Unauthorized**
   - Redirect to login page
   - Clear local state

3. **Handle 403 Forbidden**
   - Show "Access Denied" message
   - Don't retry the request

4. **Handle 429 Too Many Requests**
   - Show rate limit message
   - Implement exponential backoff

### For Backend Developers

1. **Use Form Requests for authorization**
   - Don't check authorization in controllers
   - Centralize authorization logic

2. **Leverage traits for reusable authorization**
   - Use `AuthorizesDriverAccess` for driver resources
   - Create similar traits for other patterns

3. **SuperAdmin bypass pattern**
   ```php
   return $resource->user_id === $user->id || $user->isSuperAdmin();
   ```

4. **Always use type hints**
   ```php
   public function authorize(): bool
   {
       $user = $this->user(); // User type hint inferred
   }
   ```

---

## Troubleshooting

### Issue: "Unauthenticated" (401) on every request

**Cause:** Session cookie not being sent

**Solution:**
- Ensure `credentials: 'include'` in fetch requests
- Check CORS configuration allows credentials
- Verify `withCredentials: true` in axios

### Issue: "Forbidden" (403) on resource access

**Cause:** User doesn't have permission

**Solution:**
- Check Form Request `authorize()` method
- Verify user owns the resource or is SuperAdmin
- Check middleware on the route

### Issue: "Too Many Requests" (429)

**Cause:** Rate limit exceeded

**Solution:**
- Wait before retrying
- Implement exponential backoff
- Check if rate limits are appropriate

### Issue: CSRF token mismatch

**Cause:** CSRF token not included or expired

**Solution:**
- Include `X-CSRF-TOKEN` header on state-changing requests
- For SPA: Get token from `/sanctum/csrf-cookie` first
- Session-based auth handles this automatically

---

## Related Documentation

- [Localization](LOCALIZATION.md) - Language support
- [Swagger API Docs](http://localhost:8000/api/documentation) - Interactive API documentation
- [Laravel Fortify](https://laravel.com/docs/11.x/fortify) - Authentication system

---

**Last Updated:** 2025-12-06
**Maintainer:** Backend Development Team
