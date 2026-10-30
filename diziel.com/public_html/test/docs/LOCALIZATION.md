# Localization Documentation

## Overview

The Jeeteak Backend API provides full bilingual support for **English (en)** and **Arabic (ar)**. All API responses, validation messages, and error messages are localized based on the client's language preference.

## Table of Contents

1. [Supported Languages](#supported-languages)
2. [Language Selection](#language-selection)
3. [Translation Files Structure](#translation-files-structure)
4. [How It Works](#how-it-works)
5. [Adding New Translations](#adding-new-translations)
6. [Best Practices](#best-practices)
7. [Examples](#examples)

---

## Supported Languages

| Language | Code | Status | Coverage |
|----------|------|--------|----------|
| English | `en` | ✅ Default | 100% |
| Arabic | `ar` | ✅ Complete | 100% |

**Default Language:** English (`en`)

---

## Language Selection

### Priority Order

The system determines the language using the following priority (highest to lowest):

1. **Query Parameter** - `?locale=ar` or `?locale=en`
2. **Accept-Language Header** - `Accept-Language: ar` or `Accept-Language: en`
3. **Default** - Falls back to `config('app.locale')` (English)

### Examples

#### 1. Using Query Parameter (Highest Priority)

```bash
# Request in Arabic
curl "http://localhost:8000/api/v1/auth/me?locale=ar" \
  -H "Cookie: laravel_session=..."
```

**Override:** Even if the `Accept-Language` header is `en`, the response will be in Arabic.

#### 2. Using Accept-Language Header

```bash
# Request in Arabic
curl "http://localhost:8000/api/v1/auth/me" \
  -H "Accept-Language: ar" \
  -H "Cookie: laravel_session=..."
```

#### 3. Language Code Extraction

The system extracts the base language code from locale strings:
- `en-US` → `en`
- `ar-SA` → `ar`
- `en-GB` → `en`

Only `en` and `ar` are supported. Any other language defaults to English.

---

## Translation Files Structure

### Directory Structure

```
lang/
├── en/                          # English translations
│   ├── auth.php                # Authentication messages
│   ├── messages.php            # API response messages
│   ├── pagination.php          # Pagination text
│   ├── passwords.php           # Password reset messages
│   └── validation.php          # Validation error messages
│
└── ar/                          # Arabic translations
    ├── messages.php            # API response messages (Arabic)
    ├── passwords.php           # Password reset messages (Arabic)
    └── validation.php          # Validation error messages (Arabic)
```

### File Purposes

#### `messages.php`
**Purpose:** All API success and error messages

**Location:**
- `lang/en/messages.php`
- `lang/ar/messages.php`

**Example Keys:**
```php
return [
    // Authentication
    'login_success' => 'Login successful',
    'logout_success' => 'Logout successful',
    
    // Users
    'user_created_successfully' => 'User created successfully',
    'user_updated_successfully' => 'User updated successfully',
    
    // Drivers
    'driver_created_successfully' => 'Driver created successfully',
    // ... more keys
];
```

#### `validation.php`
**Purpose:** Validation error messages and attribute names

**Location:**
- `lang/en/validation.php`
- `lang/ar/validation.php`

**Sections:**
- `'attributes'` - Field names for validation messages
- Default validation rules (required, email, max, etc.)
- Custom validation messages

#### `passwords.php`
**Purpose:** Password reset messages

**Location:**
- `lang/en/passwords.php`
- `lang/ar/passwords.php`

---

## How It Works

### 1. Middleware: SetLocale

**Location:** `app/Http/Middleware/SetLocale.php`

**Process:**
```php
public function handle(Request $request, Closure $next): Response
{
    // 1. Get locale from query parameter or header
    $locale = $request->input('locale') 
              ?? $request->header('Accept-Language', config('app.locale'));
    
    // 2. Extract base language code (en-US → en)
    $locale = strtolower(substr($locale, 0, 2));
    
    // 3. Validate (only 'ar' and 'en' allowed)
    if (!in_array($locale, ['ar', 'en'], true)) {
        $locale = config('app.locale'); // Default to English
    }
    
    // 4. Set application locale
    app()->setLocale($locale);
    
    return $next($request);
}
```

### 2. Translation in Controllers

**Pattern:** Use translation keys, not hardcoded strings

```php
// ❌ BAD - Hardcoded string
return ApiResponse::success($user, 'User retrieved successfully');

// ✅ GOOD - Translation key
return ApiResponse::success($user, 'messages.user_retrieved_successfully');
```

### 3. ApiResponse Helper

**Location:** `app/Helpers/ApiResponse.php`

**Smart Translation:**
```php
public static function success($data = null, string $message = 'messages.success'): JsonResponse
{
    return response()->json([
        'success' => true,
        'message' => self::translateMessage($message), // Translates automatically
        'data' => $data,
    ]);
}

protected static function translateMessage(string $message): string
{
    // If it's a translation key, translate it
    if (trans($message) !== $message) {
        return trans($message);
    }
    
    // Otherwise, return as-is (already translated)
    return $message;
}
```

---

## Adding New Translations

### Step 1: Add English Message

Edit `lang/en/messages.php`:

```php
return [
    // ... existing translations
    
    // New feature messages
    'feature_enabled' => 'Feature enabled successfully',
    'feature_disabled' => 'Feature disabled successfully',
    'feature_not_found' => 'Feature not found',
];
```

### Step 2: Add Arabic Translation

Edit `lang/ar/messages.php`:

```php
return [
    // ... existing translations
    
    // New feature messages
    'feature_enabled' => 'تم تفعيل الميزة بنجاح',
    'feature_disabled' => 'تم تعطيل الميزة بنجاح',
    'feature_not_found' => 'الميزة غير موجودة',
];
```

### Step 3: Use in Controller

```php
public function enableFeature(Request $request)
{
    // ... logic to enable feature
    
    return ApiResponse::success(null, 'messages.feature_enabled');
}
```

### Step 4: Add Validation Attributes (if needed)

If your feature has form fields, add attribute names:

**English** (`lang/en/validation.php`):
```php
'attributes' => [
    // ... existing attributes
    'feature_name' => 'Feature Name',
    'feature_description' => 'Feature Description',
],
```

**Arabic** (`lang/ar/validation.php`):
```php
'attributes' => [
    // ... existing attributes
    'feature_name' => 'اسم الميزة',
    'feature_description' => 'وصف الميزة',
],
```

---

## Best Practices

### For Backend Developers

#### 1. Always Use Translation Keys

```php
// ❌ BAD
return ApiResponse::error('User not found', 404);

// ✅ GOOD
return ApiResponse::error('messages.user_not_found', 404);
```

#### 2. Organize Keys by Module

```php
return [
    // Authentication
    'login_success' => '...',
    'logout_success' => '...',
    
    // Users
    'user_created_successfully' => '...',
    'user_updated_successfully' => '...',
    
    // Drivers
    'driver_created_successfully' => '...',
    // ...
];
```

#### 3. Use Descriptive Key Names

```php
// ❌ BAD - Vague
'error1' => 'An error occurred',
'msg2' => 'Success',

// ✅ GOOD - Descriptive
'user_not_found' => 'User not found',
'driver_verification_pending' => 'Driver verification is pending',
```

#### 4. Add Both Translations Simultaneously

When adding a new key, always add it to both `en` and `ar` files at the same time to avoid missing translations.

### For Frontend Developers

#### 1. Always Specify Language Preference

```javascript
// Option 1: Query parameter (recommended for testing)
fetch('http://localhost:8000/api/v1/trips?locale=ar')

// Option 2: Header (recommended for production)
fetch('http://localhost:8000/api/v1/trips', {
    headers: {
        'Accept-Language': 'ar'
    }
})
```

#### 2. Don't Parse Server Messages

Server messages are already translated. Display them as-is:

```javascript
// ✅ GOOD - Display the message from API
const response = await fetch('/api/v1/auth/login', { ... });
const data = await response.json();

if (!response.ok) {
    showError(data.message); // Already translated by server
}
```

#### 3. Handle Validation Errors

Validation errors include field names translated:

```javascript
{
    "success": false,
    "message": "The given data was invalid.",
    "errors": {
        "email": [
            "The email field is required."  // (in Arabic if locale=ar)
        ],
        "password": [
            "The password field is required."
        ]
    }
}
```

---

## Examples

### Example 1: Login with Different Languages

#### English Request
```bash
curl -X POST "http://localhost:8000/api/v1/auth/login?locale=en" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "invalid",
    "password": "test"
  }'
```

**Response:**
```json
{
    "success": false,
    "message": "The given data was invalid.",
    "errors": {
        "email": ["The email field must be a valid email address."]
    }
}
```

#### Arabic Request
```bash
curl -X POST "http://localhost:8000/api/v1/auth/login?locale=ar" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "invalid",
    "password": "test"
  }'
```

**Response:**
```json
{
    "success": false,
    "message": "البيانات المدخلة غير صالحة.",
    "errors": {
        "email": ["يجب أن يكون حقل البريد الإلكتروني عنوان بريد إلكتروني صالح."]
    }
}
```

### Example 2: Success Message

#### English
```bash
curl -X POST "http://localhost:8000/api/v1/trips?locale=en" \
  -H "Content-Type: application/json" \
  -H "Cookie: laravel_session=..." \
  -d '{ /* trip data */ }'
```

**Response:**
```json
{
    "success": true,
    "message": "Trip created successfully",
    "data": { /* trip object */ }
}
```

#### Arabic
```bash
curl -X POST "http://localhost:8000/api/v1/trips?locale=ar" \
  -H "Content-Type: application/json" \
  -H "Cookie: laravel_session=..." \
  -d '{ /* trip data */ }'
```

**Response:**
```json
{
    "success": true,
    "message": "تم إنشاء الرحلة بنجاح",
    "data": { /* trip object */ }
}
```

### Example 3: JavaScript Implementation

```javascript
class APIClient {
    constructor(language = 'en') {
        this.language = language;
        this.baseURL = 'http://localhost:8000/api/v1';
    }
    
    async request(endpoint, options = {}) {
        const url = `${this.baseURL}${endpoint}`;
        
        const response = await fetch(url, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                'Accept-Language': this.language,
                ...options.headers
            },
            credentials: 'include'
        });
        
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.message); // Message is already translated
        }
        
        return data;
    }
    
    // Set language preference
    setLanguage(lang) {
        this.language = lang;
    }
}

// Usage
const api = new APIClient('ar'); // Arabic

try {
    const result = await api.request('/trips', {
        method: 'POST',
        body: JSON.stringify(tripData)
    });
    
    console.log(result.message); // Arabic success message
} catch (error) {
    console.error(error.message); // Arabic error message
}
```

---

## Translation Key Reference

### Common Keys

| English Key | English Text | Arabic Text |
|-------------|--------------|-------------|
| `messages.success` | Success | نجح |
| `messages.created` | Created successfully | تم الإنشاء بنجاح |
| `messages.updated` | Updated successfully | تم التحديث بنجاح |
| `messages.deleted` | Deleted successfully | تم الحذف بنجاح |
| `messages.not_found` | Resource not found | المورد غير موجود |
| `messages.unauthorized` | Unauthorized | غير مصرح |
| `messages.forbidden` | Forbidden | ممنوع |
| `messages.validation_failed` | Validation failed | فشل التحقق |

### Module-Specific Keys

See the full translation files for complete lists:
- [lang/en/messages.php](file:///e:/project/backend/jeeteakBackend/jeeteak-app/lang/en/messages.php)
- [lang/ar/messages.php](file:///e:/project/backend/jeeteakBackend/jeeteak-app/lang/ar/messages.php)

---

## Troubleshooting

### Issue: Translations Not Working

**Symptoms:** API returns English text when `locale=ar` is specified

**Solutions:**
1. Check the translation key exists in `lang/ar/messages.php`
2. Clear Laravel cache: `php artisan cache:clear`
3. Verify middleware is registered in `bootstrap/app.php`

### Issue: Wrong Language Returned

**Symptoms:** Expected Arabic but got English (or vice versa)

**Solutions:**
1. Check query parameter is correct: `?locale=ar`
2. Verify header: `Accept-Language: ar`
3. Check locale is valid (only `en` and `ar` supported)

### Issue: Missing Translation

**Symptoms:** Translation key shown instead of actual text

**Example:** `"message": "messages.some_new_key"`

**Solution:**
The key doesn't exist in the translation file. Add it to both `lang/en/messages.php` and `lang/ar/messages.php`.

---

## Testing Localization

### Manual Testing

```bash
# Test English
curl "http://localhost:8000/api/v1/auth/me?locale=en" \
  -H "Cookie: laravel_session=..."

# Test Arabic
curl "http://localhost:8000/api/v1/auth/me?locale=ar" \
  -H "Cookie: laravel_session=..."

# Test header priority
curl "http://localhost:8000/api/v1/auth/me?locale=ar" \
  -H "Accept-Language: en" \
  -H "Cookie: laravel_session=..."
# Expected: Arabic (query parameter overrides header)
```

### Automated Testing

```php
<?php

namespace Tests\Feature\Localization;

use Tests\TestCase;

class LocalizationTest extends TestCase
{
    public function test_english_locale_via_query_parameter()
    {
        $response = $this->getJson('/api/v1/auth/me?locale=en');
        
        // Verify English message
        $response->assertJsonFragment([
            'message' => 'User retrieved successfully'
        ]);
    }
    
    public function test_arabic_locale_via_query_parameter()
    {
        $response = $this->getJson('/api/v1/auth/me?locale=ar');
        
        // Verify Arabic message
        $response->assertJsonFragment([
            'message' => 'تم استرجاع المستخدم بنجاح'
        ]);
    }
    
    public function test_query_parameter_overrides_header()
    {
        $response = $this->getJson('/api/v1/auth/me?locale=ar', [
            'Accept-Language' => 'en'
        ]);
        
        // Should be Arabic (query parameter wins)
        $response->assertJsonFragment([
            'message' => 'تم استرجاع المستخدم بنجاح'
        ]);
    }
}
```

---

## Related Documentation

- [Authentication](AUTHENTICATION.md) - Authentication and authorization
- [Swagger API Docs](http://localhost:8000/api/documentation) - API documentation
- [Laravel Localization](https://laravel.com/docs/11.x/localization) - Official docs

---

**Last Updated:** 2025-12-06  
**Maintainer:** Backend Development Team
