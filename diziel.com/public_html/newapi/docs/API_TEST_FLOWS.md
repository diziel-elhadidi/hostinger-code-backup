# Driver Documents API - Test Flows

This document provides comprehensive test flows for the Driver Documents API endpoints.

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Authentication Setup](#authentication-setup)
3. [Test Flows](#test-flows)
   - [Flow 1: Complete Document Lifecycle](#flow-1-complete-document-lifecycle)
   - [Flow 2: Document Verification Workflow](#flow-2-document-verification-workflow)
   - [Flow 3: Document Update and Replacement](#flow-3-document-update-and-replacement)
   - [Flow 4: Document Download and Access Control](#flow-4-document-download-and-access-control)
   - [Flow 5: Error Handling and Validation](#flow-5-error-handling-and-validation)
4. [Test Scenarios](#test-scenarios)
5. [Postman Collection](#postman-collection)

---

## Prerequisites

### Required Setup

1. **Database**: Ensure database is migrated and seeded
   ```bash
   php artisan migrate
   php artisan db:seed
   ```

2. **Storage**: Ensure storage link is created
   ```bash
   php artisan storage:link
   ```

3. **Test Files**: Prepare test files in `tests/fixtures/`:
   - `license.pdf` (valid PDF, < 10MB)
   - `license.jpg` (valid image, < 10MB)
   - `large_file.pdf` (file > 10MB for testing size limit)
   - `invalid_file.exe` (invalid file type)

4. **Test Users**: Create test users with different roles:
   - Admin user (with `drivers.edit` and `drivers.view` permissions)
   - Driver user (to test own document access)
   - Regular user (to test permission restrictions)

---

## Authentication Setup

### 1. Login as Admin

```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "admin@example.com",
  "password": "password"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "id": 1,
    "name": "Admin User",
    "email": "admin@example.com",
    ...
  }
}
```

**Save the session cookie** for subsequent requests.

### 2. Login as Driver

```http
POST /api/driver/login
Content-Type: application/json

{
  "email": "driver@example.com",
  "password": "password"
}
```

---

## Test Flows

### Flow 1: Complete Document Lifecycle

**Objective**: Test the complete lifecycle of a driver document from upload to deletion.

#### Step 1: Create a Driver (if not exists)

```http
POST /api/drivers
Content-Type: application/json
Cookie: laravel_session=...

{
  "name": "John Driver",
  "email": "johndriver@example.com",
  "phone": "+1234567890",
  "status": "pending"
}
```

**Expected Response**: `201 Created`

#### Step 2: Upload a Driver's License Document

```http
POST /api/drivers/{driver_id}/documents
Content-Type: multipart/form-data
Cookie: laravel_session=...

file: [binary file - license.pdf]
type: drivers_license
document_number: DL123456789
issue_date: 2020-01-15
expiry_date: 2025-01-15
issuing_authority: DMV
is_required: true
```

**Expected Response**: `201 Created`
```json
{
  "success": true,
  "message": "Document uploaded successfully",
  "data": {
    "id": 1,
    "driver_id": 1,
    "type": "drivers_license",
    "category": "license",
    "verification_status": "pending",
    "document_number": "DL123456789",
    ...
  }
}
```

**Save `document_id` for next steps.**

#### Step 3: List All Documents

```http
GET /api/drivers/{driver_id}/documents?page=1&per_page=15
Cookie: laravel_session=...
```

**Expected Response**: `200 OK`
```json
{
  "success": true,
  "message": "Documents retrieved successfully",
  "data": {
    "data": [
      {
        "id": 1,
        "type": "drivers_license",
        ...
      }
    ],
    "current_page": 1,
    "per_page": 15,
    "total": 1
  }
}
```

#### Step 4: Get Specific Document

```http
GET /api/drivers/{driver_id}/documents/{document_id}
Cookie: laravel_session=...
```

**Expected Response**: `200 OK`

#### Step 5: Verify Document

```http
POST /api/drivers/{driver_id}/documents/{document_id}/verify
Content-Type: application/json
Cookie: laravel_session=...

{
  "rejection_reason": null
}
```

**Expected Response**: `200 OK`
```json
{
  "success": true,
  "message": "Document verification updated successfully",
  "data": {
    "id": 1,
    "verification_status": "verified",
    "verified_at": "2024-01-15T10:30:00Z",
    "verified_by": 1,
    ...
  }
}
```

#### Step 6: Download Document

```http
GET /api/drivers/{driver_id}/documents/{document_id}/download
Cookie: laravel_session=...
```

**Expected Response**: `200 OK` (file download)

#### Step 7: Delete Document

```http
DELETE /api/drivers/{driver_id}/documents/{document_id}
Cookie: laravel_session=...
```

**Expected Response**: `204 No Content`

---

### Flow 2: Document Verification Workflow

**Objective**: Test document verification and rejection scenarios.

#### Step 1: Upload Document

```http
POST /api/drivers/{driver_id}/documents
Content-Type: multipart/form-data

file: [insurance_certificate.pdf]
type: insurance_certificate
expiry_date: 2024-12-31
```

#### Step 2: Verify Document (Accept)

```http
POST /api/drivers/{driver_id}/documents/{document_id}/verify
Content-Type: application/json

{}
```

**Expected**: `verification_status: "verified"`, `rejection_reason: null`

#### Step 3: Upload Another Document

```http
POST /api/drivers/{driver_id}/documents
Content-Type: multipart/form-data

file: [expired_license.pdf]
type: drivers_license
expiry_date: 2020-01-01
```

#### Step 4: Reject Document

```http
POST /api/drivers/{driver_id}/documents/{document_id}/verify
Content-Type: application/json

{
  "rejection_reason": "Document is expired. Please upload a valid license."
}
```

**Expected**: `verification_status: "rejected"`, `rejection_reason: "Document is expired..."`

#### Step 5: Verify Rejected Document Again (Should Clear Rejection)

```http
POST /api/drivers/{driver_id}/documents/{document_id}/verify
Content-Type: application/json

{}
```

**Expected**: `verification_status: "verified"`, `rejection_reason: null`

---

### Flow 3: Document Update and Replacement

**Objective**: Test updating document metadata and replacing files.

#### Step 1: Upload Initial Document

```http
POST /api/drivers/{driver_id}/documents
Content-Type: multipart/form-data

file: [old_license.pdf]
type: drivers_license
document_number: OLD123
```

#### Step 2: Update Metadata Only

```http
PUT /api/drivers/{driver_id}/documents/{document_id}
Content-Type: multipart/form-data

document_number: NEW456
issue_date: 2023-01-01
expiry_date: 2028-01-01
issuing_authority: New DMV
```

**Expected**: Metadata updated, file unchanged

#### Step 3: Replace File

```http
PUT /api/drivers/{driver_id}/documents/{document_id}
Content-Type: multipart/form-data

file: [new_license.pdf]
document_number: UPDATED789
```

**Expected**: New file uploaded, old file deleted, metadata updated

#### Step 4: Change Document Type (Category Auto-Update)

```http
PUT /api/drivers/{driver_id}/documents/{document_id}
Content-Type: multipart/form-data

type: commercial_license
```

**Expected**: Type changed, category auto-updated to "license"

---

### Flow 4: Document Download and Access Control

**Objective**: Test download permissions and access control.

#### Scenario 1: Driver Downloads Own Document

1. Login as driver
2. Upload document
3. Download document

**Expected**: `200 OK` (file download)

#### Scenario 2: Admin Downloads Any Document

1. Login as admin (with `drivers.view` permission)
2. Download driver's document

**Expected**: `200 OK` (file download)

#### Scenario 3: Unauthorized Access

1. Login as regular user (without `drivers.view` permission)
2. Attempt to download another driver's document

**Expected**: `403 Forbidden`

#### Scenario 4: Unauthenticated Access

```http
GET /api/drivers/{driver_id}/documents/{document_id}/download
```

**Expected**: `401 Unauthorized`

---

### Flow 5: Error Handling and Validation

**Objective**: Test validation rules and error handling.

#### Test 1: Missing Required Fields

```http
POST /api/drivers/{driver_id}/documents
Content-Type: multipart/form-data

file: [license.pdf]
```

**Expected**: `422 Validation Error`
```json
{
  "message": "The type field is required.",
  "errors": {
    "type": ["The type field is required."]
  }
}
```

#### Test 2: Invalid File Type

```http
POST /api/drivers/{driver_id}/documents
Content-Type: multipart/form-data

file: [invalid.exe]
type: drivers_license
```

**Expected**: `422 Validation Error`
```json
{
  "message": "File type not allowed. Allowed types: JPEG, PNG, PDF, DOC, DOCX.",
  "errors": {
    "file": ["File type not allowed..."]
  }
}
```

#### Test 3: File Size Exceeded

```http
POST /api/drivers/{driver_id}/documents
Content-Type: multipart/form-data

file: [large_file.pdf] (11MB)
type: drivers_license
```

**Expected**: `422 Validation Error`
```json
{
  "message": "The file size must not exceed 10MB.",
  "errors": {
    "file": ["The file size must not exceed 10MB."]
  }
}
```

#### Test 4: Invalid Document Type

```http
POST /api/drivers/{driver_id}/documents
Content-Type: multipart/form-data

file: [license.pdf]
type: invalid_type
```

**Expected**: `422 Validation Error`

#### Test 5: Expiry Date Before Issue Date

```http
POST /api/drivers/{driver_id}/documents
Content-Type: multipart/form-data

file: [license.pdf]
type: drivers_license
issue_date: 2024-01-01
expiry_date: 2023-01-01
```

**Expected**: `422 Validation Error`
```json
{
  "message": "The expiry date must be after the issue date.",
  "errors": {
    "expiry_date": ["The expiry date must be after the issue date."]
  }
}
```

#### Test 6: Document Not Found

```http
GET /api/drivers/{driver_id}/documents/99999
```

**Expected**: `404 Not Found`

#### Test 7: Document Belongs to Different Driver

```http
GET /api/drivers/1/documents/{document_id_for_driver_2}
```

**Expected**: `404 Not Found`

---

## Test Scenarios

### Scenario 1: Bulk Document Upload

Upload multiple documents for a driver:

1. Drivers License
2. Vehicle Registration
3. Insurance Certificate
4. Background Check
5. Profile Photo

**Verify**: All documents are created with correct types and categories.

### Scenario 2: Document Expiry Tracking

1. Upload document with expiry date in the past
2. Check `isExpired()` method
3. Upload document with future expiry date
4. Verify expiry status

### Scenario 3: Required Documents

1. Upload document with `is_required: true`
2. List required documents using scope
3. Verify filtering works correctly

### Scenario 4: Sensitive Documents

1. Upload document with `is_sensitive: true`
2. Verify proper access control
3. Test download restrictions if implemented

### Scenario 5: Pagination

1. Upload 25 documents
2. Test pagination with `per_page: 10`
3. Verify pagination metadata is correct

---

## Postman Collection

### Collection Structure

```json
{
  "info": {
    "name": "Driver Documents API",
    "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  "item": [
    {
      "name": "Authentication",
      "item": [
        {
          "name": "Login Admin",
          "request": {
            "method": "POST",
            "url": "{{base_url}}/api/auth/login",
            "body": {
              "mode": "raw",
              "raw": "{\n  \"email\": \"admin@example.com\",\n  \"password\": \"password\"\n}"
            }
          }
        }
      ]
    },
    {
      "name": "Driver Documents",
      "item": [
        {
          "name": "Upload Document",
          "request": {
            "method": "POST",
            "url": "{{base_url}}/api/drivers/{{driver_id}}/documents",
            "body": {
              "mode": "formdata",
              "formdata": [
                {
                  "key": "file",
                  "type": "file",
                  "src": "license.pdf"
                },
                {
                  "key": "type",
                  "value": "drivers_license"
                }
              ]
            }
          }
        },
        {
          "name": "List Documents",
          "request": {
            "method": "GET",
            "url": "{{base_url}}/api/drivers/{{driver_id}}/documents"
          }
        },
        {
          "name": "Get Document",
          "request": {
            "method": "GET",
            "url": "{{base_url}}/api/drivers/{{driver_id}}/documents/{{document_id}}"
          }
        },
        {
          "name": "Verify Document",
          "request": {
            "method": "POST",
            "url": "{{base_url}}/api/drivers/{{driver_id}}/documents/{{document_id}}/verify",
            "body": {
              "mode": "raw",
              "raw": "{}"
            }
          }
        },
        {
          "name": "Download Document",
          "request": {
            "method": "GET",
            "url": "{{base_url}}/api/drivers/{{driver_id}}/documents/{{document_id}}/download"
          }
        },
        {
          "name": "Update Document",
          "request": {
            "method": "PUT",
            "url": "{{base_url}}/api/drivers/{{driver_id}}/documents/{{document_id}}"
          }
        },
        {
          "name": "Delete Document",
          "request": {
            "method": "DELETE",
            "url": "{{base_url}}/api/drivers/{{driver_id}}/documents/{{document_id}}"
          }
        }
      ]
    }
  ],
  "variable": [
    {
      "key": "base_url",
      "value": "http://localhost:8000"
    },
    {
      "key": "driver_id",
      "value": "1"
    },
    {
      "key": "document_id",
      "value": "1"
    }
  ]
}
```

---

## Automated Testing

### Pest Test Example

```php
use App\Models\Driver;
use App\Models\DriverDocument;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

it('can upload a document', function () {
    Storage::fake('local');
    
    $driver = Driver::factory()->create();
    $user = User::factory()->create();
    $user->givePermissionTo('drivers.edit');
    
    $this->actingAs($user);
    
    $file = UploadedFile::fake()->create('license.pdf', 1000);
    
    $response = $this->postJson("/api/drivers/{$driver->id}/documents", [
        'file' => $file,
        'type' => 'drivers_license',
        'document_number' => 'DL123456',
    ]);
    
    $response->assertStatus(201)
        ->assertJsonStructure([
            'success',
            'message',
            'data' => [
                'id',
                'type',
                'category',
                'verification_status',
            ],
        ]);
    
    $this->assertDatabaseHas('driver_documents', [
        'driver_id' => $driver->id,
        'type' => 'drivers_license',
    ]);
    
    Storage::disk('local')->assertExists(
        DriverDocument::first()->path
    );
});
```

---

## API Endpoints Summary

| Method | Endpoint | Description | Auth Required | Permissions |
|--------|----------|-------------|---------------|-------------|
| GET | `/api/drivers/{driver}/documents` | List documents | Yes | `drivers.view` or own profile |
| POST | `/api/drivers/{driver}/documents` | Upload document | Yes | `drivers.edit` or own profile |
| GET | `/api/drivers/{driver}/documents/{document}` | Get document | Yes | `drivers.view` or own profile |
| PUT | `/api/drivers/{driver}/documents/{document}` | Update document | Yes | `drivers.edit` or own profile |
| DELETE | `/api/drivers/{driver}/documents/{document}` | Delete document | Yes | `drivers.edit` or own profile |
| POST | `/api/drivers/{driver}/documents/{document}/verify` | Verify/reject document | Yes | `drivers.edit` |
| GET | `/api/drivers/{driver}/documents/{document}/download` | Download file | Yes | `drivers.view` or own profile |

---

## Notes

- All file uploads use `multipart/form-data`
- File size limit: 10MB
- Allowed file types: PDF, JPG, JPEG, PNG, DOC, DOCX
- Documents are stored in `storage/app/drivers/documents/{driver_id}/`
- Category is auto-assigned based on document type if not provided
- Verification status defaults to "pending"
- Rejection reason is cleared when document is verified

