# Frontend Migration Guide - Vehicle Type & API Changes

**Date:** 2025-01-27  
**Status:** ✅ Backend Changes Complete  
**Target Audience:** Frontend SuperAdmin Team

---

## Overview

This document outlines the backend changes that require frontend updates. The primary change is the migration from **vehicle type enum strings** to **vehicle type IDs** (integer) throughout the API.

---

## Breaking Changes

### 1. Vehicle Type Field Change

**Before (Deprecated):**
- Vehicle types were enum strings: `"sedan"`, `"suv"`, `"truck"`, etc.
- Used in requests and responses as string values

**After (Current):**
- Vehicle types are now integer IDs: `1`, `2`, `3`, etc.
- Field name changed from `vehicle_type` to `vehicle_type_id`
- Vehicle type details available via relationship in responses

**Impact:** ⚠️ **BREAKING CHANGE** - All frontend code using vehicle type strings must be updated.

---

## API Endpoint Changes

### 1. Coupon Endpoints

#### GET `/api/v1/coupons`

**Changed Query Parameter:**

| Parameter | Before | After | Description |
|-----------|--------|-------|-------------|
| `vehicle_type` | `?vehicle_type=sedan` (string) | `?vehicle_type_id=1` (integer) | Filter coupons by vehicle type |

**Example Request:**
```javascript
// ❌ OLD (Deprecated)
GET /api/v1/coupons?vehicle_type=sedan

// ✅ NEW (Current)
GET /api/v1/coupons?vehicle_type_id=1
```

**Response Format:** Unchanged - still returns array of coupons.

---

### 2. Trip Endpoints

#### POST `/api/v1/trips` - Create Trip

**Changed Request Body Field:**

| Field | Before | After | Required |
|-------|--------|-------|----------|
| `vehicle_type` | `"sedan"` (string enum) | `vehicle_type_id: 1` (integer) | Yes |

**Example Request:**
```javascript
// ❌ OLD (Deprecated)
POST /api/v1/trips
{
  "pickup_address": "123 Main St",
  "destination_address": "456 Oak Ave",
  "vehicle_type": "sedan",  // ❌ String enum
  "base_price": 25.50,
  "scheduled_at": "2024-12-25T10:00:00Z"
}

// ✅ NEW (Current)
POST /api/v1/trips
{
  "pickup_address": "123 Main St",
  "destination_address": "456 Oak Ave",
  "vehicle_type_id": 1,  // ✅ Integer ID
  "base_price": 25.50,
  "scheduled_at": "2024-12-25T10:00:00Z"
}
```

#### PUT `/api/v1/trips/{id}` - Update Trip

**Changed Request Body Field:**

| Field | Before | After | Required |
|-------|--------|-------|----------|
| `vehicle_type` | `"sedan"` (string enum) | `vehicle_type_id: 1` (integer) | Optional (when updating) |

**Example Request:**
```javascript
// ❌ OLD (Deprecated)
PUT /api/v1/trips/123
{
  "vehicle_type": "suv"  // ❌ String enum
}

// ✅ NEW (Current)
PUT /api/v1/trips/123
{
  "vehicle_type_id": 2  // ✅ Integer ID
}
```

#### GET `/api/v1/trips` - List Trips

**Changed Query Parameter (SuperAdmin only):**

| Parameter | Before | After | Description |
|-----------|--------|-------|-------------|
| `vehicle_type` | `?vehicle_type=sedan` (string) | `?vehicle_type_id=1` (integer) | Filter trips by vehicle type |

**Example Request:**
```javascript
// ❌ OLD (Deprecated)
GET /api/v1/trips?vehicle_type=sedan

// ✅ NEW (Current)
GET /api/v1/trips?vehicle_type_id=1
```

**Response Format:** 
- `vehicle_type` field changed from string enum to either:
  - An object with `id`, `name`, `name_ar` when relationship is loaded (most common)
  - An integer ID when relationship is not loaded (rare case)
- Backend typically loads the relationship, so it will be an object in most cases

**Example Response:**
```json
{
  "success": true,
  "message": "Trips retrieved successfully",
  "data": {
    "data": [
      {
        "id": 1,
        "vehicle_type": {       // ✅ Relationship object (when loaded) OR integer ID (when not loaded)
          "id": 1,
          "name": "Sedan",
          "name_ar": "سيارات سيدان"
        },
        "base_price": 25.50,
        // ... other fields
      }
    ]
  }
}
```

**Note:** The `vehicle_type` field in responses will be:
- An object with `id`, `name`, and `name_ar` when the relationship is loaded (common case)
- An integer ID when the relationship is not loaded (rare case)

Always check if it's an object before accessing properties:
```javascript
// ✅ Safe handling
const vehicleTypeName = typeof trip.vehicle_type === 'object' 
  ? trip.vehicle_type.name 
  : vehicleTypesCache.find(t => t.id === trip.vehicle_type)?.name;
```

---

### 3. Vehicle Endpoints

#### POST `/api/v1/vehicles` - Create Vehicle

**Request Body:** Already uses `vehicle_type_id` (no change needed)

**Validation:** `vehicle_type_id` must be an integer and reference an active vehicle type.

---

## Response Schema Changes

### Trip Response

**Before:**
```json
{
  "vehicle_type": "sedan"  // String enum
}
```

**After:**
```json
{
  "vehicle_type_id": 1,  // Integer ID
  "vehicle_type": {      // Relationship object (when loaded)
    "id": 1,
    "name": "Sedan",
    "name_ar": "سيارات سيدان",
    "status": "active",
    "order": 1,
    "created_at": "2024-01-15T10:30:00Z",
    "updated_at": "2024-01-15T10:30:00Z"
  }
}
```

### Vehicle Response

**Before:**
```json
{
  "vehicle_type": "sedan"  // String enum
}
```

**After:**
```json
{
  "vehicle_type_id": 1,  // Integer ID
  "vehicle_type": {      // Relationship object (when loaded)
    "id": 1,
    "name": "Sedan",
    "name_ar": "سيارات سيدان",
    "status": "active",
    "order": 1
  }
}
```

---

## Frontend Implementation Guide

### Step 1: Fetch Active Vehicle Types

Before using vehicle type IDs, fetch the list of active vehicle types:

**Endpoint:** `GET /api/v1/vehicle-types/active`

**Response:**
```json
{
  "success": true,
  "message": "Active vehicle types retrieved successfully",
  "data": [
    {
      "id": 1,
      "name": "Sedan",
      "name_ar": "سيارات سيدان",
      "status": "active",
      "order": 1
    },
    {
      "id": 2,
      "name": "SUV",
      "name_ar": "سيارات الدفع الرباعي",
      "status": "active",
      "order": 2
    }
    // ... more vehicle types
  ]
}
```

**Recommendation:** Cache this list in your frontend state/context for dropdowns and form selections.

---

### Step 2: Update Form Components

#### Trip Creation Form

**Before:**
```javascript
// ❌ OLD
const tripForm = {
  vehicle_type: "sedan"  // String enum
};
```

**After:**
```javascript
// ✅ NEW
const tripForm = {
  vehicle_type_id: 1  // Integer ID from vehicle types list
};
```

#### Trip Update Form

**Before:**
```javascript
// ❌ OLD
const updateTrip = {
  vehicle_type: "suv"  // String enum
};
```

**After:**
```javascript
// ✅ NEW
const updateTrip = {
  vehicle_type_id: 2  // Integer ID from vehicle types list
};
```

---

### Step 3: Update Dropdown/Select Components

**Example React Component:**

```javascript
// ✅ NEW Implementation
import { useEffect, useState } from 'react';

function VehicleTypeSelect({ value, onChange }) {
  const [vehicleTypes, setVehicleTypes] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Fetch active vehicle types
    fetch('/api/v1/vehicle-types/active')
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setVehicleTypes(data.data);
        }
        setLoading(false);
      });
  }, []);

  if (loading) return <div>Loading vehicle types...</div>;

  return (
    <select 
      value={value}  // This should be the ID (integer)
      onChange={(e) => onChange(parseInt(e.target.value))}
    >
      <option value="">Select vehicle type</option>
      {vehicleTypes.map(type => (
        <option key={type.id} value={type.id}>
          {type.name} {/* Display name, store ID */}
        </option>
      ))}
    </select>
  );
}
```

---

### Step 4: Update Display Components

When displaying vehicle type information:

**Before:**
```javascript
// ❌ OLD
<div>Vehicle Type: {trip.vehicle_type}</div>  // "sedan"
```

**After:**
```javascript
// ✅ NEW - Option 1: Use relationship object (if loaded - most common case)
<div>Vehicle Type: {typeof trip.vehicle_type === 'object' ? trip.vehicle_type.name : 'N/A'}</div>

// ✅ NEW - Option 2: Safe handling with fallback to cached list
const getVehicleTypeName = (vehicleType, vehicleTypesCache) => {
  if (typeof vehicleType === 'object') {
    return vehicleType.name;
  }
  return vehicleTypesCache.find(t => t.id === vehicleType)?.name || 'Unknown';
};

<div>Vehicle Type: {getVehicleTypeName(trip.vehicle_type, vehicleTypes)}</div>
```

---

### Step 5: Update Filter Components

#### Trip List Filters (SuperAdmin)

**Before:**
```javascript
// ❌ OLD
const filters = {
  vehicle_type: "sedan"  // String enum
};
```

**After:**
```javascript
// ✅ NEW
const filters = {
  vehicle_type_id: 1  // Integer ID
};
```

#### Coupon Filter

**Before:**
```javascript
// ❌ OLD
GET /api/v1/coupons?vehicle_type=sedan
```

**After:**
```javascript
// ✅ NEW
GET /api/v1/coupons?vehicle_type_id=1
```

---

### Step 6: Update TypeScript/Type Definitions

**Before:**
```typescript
// ❌ OLD
interface Trip {
  vehicle_type: "sedan" | "suv" | "truck" | "van" | "motorcycle" | "coupe" | "hatchback" | "convertible";
}

interface CreateTripRequest {
  vehicle_type: string;
}
```

**After:**
```typescript
// ✅ NEW
interface VehicleType {
  id: number;
  name: string;
  name_ar: string;
  status: "active" | "inactive";
  order: number | null;
  created_at: string;
  updated_at: string;
}

interface Trip {
  vehicle_type_id: number;
  vehicle_type?: VehicleType;  // Optional relationship
}

interface CreateTripRequest {
  vehicle_type_id: number;
}

interface UpdateTripRequest {
  vehicle_type_id?: number;  // Optional when updating
}

interface TripFilters {
  vehicle_type_id?: number;  // For SuperAdmin filtering
  // ... other filters
}
```

---

## Migration Checklist

- [ ] **Step 1:** Fetch and cache active vehicle types list
- [ ] **Step 2:** Update Trip creation form to use `vehicle_type_id` (integer)
- [ ] **Step 3:** Update Trip update form to use `vehicle_type_id` (integer)
- [ ] **Step 4:** Update Trip list filters (SuperAdmin) to use `vehicle_type_id`
- [ ] **Step 5:** Update Coupon filter to use `vehicle_type_id`
- [ ] **Step 6:** Update all vehicle type dropdowns/selects to use IDs
- [ ] **Step 7:** Update display components to show vehicle type name from relationship or mapped list
- [ ] **Step 8:** Update TypeScript/type definitions
- [ ] **Step 9:** Remove all hardcoded vehicle type string enums
- [ ] **Step 10:** Test all trip creation/update flows
- [ ] **Step 11:** Test all filtering with vehicle types
- [ ] **Step 12:** Test coupon filtering by vehicle type

---

## API Endpoints Reference

### Vehicle Type Management (SuperAdmin)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/v1/vehicle-types` | List all vehicle types (paginated) |
| GET | `/api/v1/vehicle-types/active` | Get active vehicle types (for dropdowns) |
| GET | `/api/v1/vehicle-types/{id}` | Get vehicle type by ID |
| POST | `/api/v1/vehicle-types` | Create vehicle type (SuperAdmin only) |
| PUT | `/api/v1/vehicle-types/{id}` | Update vehicle type (SuperAdmin only) |
| DELETE | `/api/v1/vehicle-types/{id}` | Delete vehicle type (SuperAdmin only) |

### Get Active Vehicle Types Response

```json
{
  "success": true,
  "message": "Active vehicle types retrieved successfully",
  "data": [
    {
      "id": 1,
      "name": "Sedan",
      "name_ar": "سيارات سيدان",
      "status": "active",
      "order": 1,
      "created_at": "2024-01-15T10:30:00Z",
      "updated_at": "2024-01-15T10:30:00Z"
    },
    {
      "id": 2,
      "name": "SUV",
      "name_ar": "سيارات الدفع الرباعي",
      "status": "active",
      "order": 2,
      "created_at": "2024-01-15T10:30:00Z",
      "updated_at": "2024-01-15T10:30:00Z"
    }
    // ... more types
  ]
}
```

---

## Error Handling

### Invalid Vehicle Type ID

If you send an invalid or inactive vehicle type ID, you'll receive a validation error:

**Request:**
```json
{
  "vehicle_type_id": 999  // Non-existent ID
}
```

**Response:**
```json
{
  "success": false,
  "message": "Validation failed",
  "errors": {
    "vehicle_type_id": [
      "The selected vehicle type id is invalid."
    ]
  }
}
```

**Frontend Handling:**
- Always validate vehicle type ID exists in your cached list before submitting
- Show user-friendly error messages if validation fails
- Refresh vehicle types list if 404 errors occur

---

## Backward Compatibility

⚠️ **No backward compatibility** - The old string enum format is no longer supported. All frontend code must be updated.

**Timeline:**
- Backend changes: ✅ Complete
- Frontend migration: Required before deployment

---

## Testing Recommendations

1. **Test Trip Creation:**
   - Create trip with valid vehicle_type_id
   - Verify vehicle type details appear in response
   - Test with invalid vehicle_type_id (should show validation error)

2. **Test Trip Updates:**
   - Update trip vehicle_type_id
   - Verify changes are reflected in response

3. **Test Filters:**
   - Filter trips by vehicle_type_id (SuperAdmin)
   - Filter coupons by vehicle_type_id
   - Verify results match selected vehicle type

4. **Test Vehicle Type List:**
   - Fetch active vehicle types
   - Verify list is populated correctly
   - Test caching mechanism

---

## Support

If you encounter any issues during migration:

1. Check API responses match the expected format
2. Verify vehicle_type_id values match active vehicle types
3. Check browser console for validation errors
4. Verify relationships are loaded in API responses (vehicle_type object)

---

## Summary

**Key Changes:**
- ✅ `vehicle_type` (string) → `vehicle_type_id` (integer)
- ✅ All trip/coupon endpoints updated
- ✅ Vehicle type details available via relationship
- ✅ New endpoint: `GET /api/v1/vehicle-types/active` for dropdowns

**Action Required:**
- Update all forms to use `vehicle_type_id`
- Update all filters to use `vehicle_type_id`
- Update display components to use relationship or mapped names
- Remove all hardcoded vehicle type string enums
- Fetch and cache active vehicle types list

---

**Document Version:** 1.0  
**Last Updated:** 2025-01-27

