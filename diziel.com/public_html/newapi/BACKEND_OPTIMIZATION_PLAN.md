# Backend Optimization Plan - Models, Services, and Controllers

## Overview
This plan addresses optimization opportunities in models, services, and controllers to improve business logic organization, consistency, and maintainability.

---

## 1. Service Layer Optimizations

### 1.1 Add Missing Database Transactions

**Issue**: Some service methods that modify data are missing transaction wrappers for consistency and data integrity.

**Files to Update**:
- `app/Services/Driver/DriverService.php` - `update()` method
- `app/Services/Trip/TripService.php` - `update()` and `delete()` methods
- `app/Services/Trip/TripOfferService.php` - `update()` method

**Changes**:
- Wrap `DriverService::update()` in `DB::transaction()`
- Wrap `TripService::update()` in `DB::transaction()`
- Wrap `TripService::delete()` in `DB::transaction()`
- Wrap `TripOfferService::update()` in `DB::transaction()`

### 1.2 Move Business Logic from Controllers to Services

**Issue**: Controllers contain business logic that should be in services.

**Files to Update**:
- `app/Http/Controllers/User/UserController.php` - Move super admin check to `UserService::delete()`
- `app/Http/Controllers/Driver/DriverController.php` - Remove duplicate transaction wrappers (services already have transactions)

**Changes**:
- Move super admin validation from `UserController::destroy()` to `UserService::delete()`
- Remove `DB::transaction()` wrappers from `DriverController::store()` and `update()` since services already handle transactions
- Update `UserService::delete()` to throw exception or return appropriate response for super admin deletion attempt

### 1.3 Standardize Pagination Usage

**Issue**: Some services don't use the `HandlesPagination` trait consistently.

**Files to Update**:
- `app/Services/Trip/TripService.php` - `getTripsForUser()` method
- `app/Services/Vehicle/VehicleService.php` - `getAll()` and `getByDriver()` methods

**Changes**:
- Add `HandlesPagination` trait to `TripService` and `VehicleService`
- Refactor `TripService::getTripsForUser()` to use `getPaginationParams()`
- Refactor `VehicleService::getAll()` and `getByDriver()` to use `getPaginationParams()`

### 1.4 Use Model Scopes in Services

**Issue**: Services use direct queries instead of model scopes, reducing code reusability.

**Files to Update**:
- `app/Services/Driver/DriverService.php` - Use `Driver::verified()`, `Driver::active()` scopes
- `app/Services/Trip/TripService.php` - Use `Trip::pending()`, `Trip::accepted()` scopes (already using some)
- `app/Services/Vehicle/VehicleService.php` - Use `Vehicle::active()`, `Vehicle::verified()` scopes

**Changes**:
- Replace direct `where('status', ...)` queries with model scopes where applicable
- Ensure consistent use of scopes across all services

---

## 2. Model Optimizations

### 2.1 Add Missing Query Scopes

**Issue**: Some models are missing useful query scopes that could improve code readability and reusability.

**Files to Update**:
- `app/Models/User.php` - Add `scopeByType()` scope
- `app/Models/Trip.php` - Add `scopeForUser()`, `scopeForDriver()` scopes
- `app/Models/Driver.php` - Add `scopeWithVerifiedDocuments()` scope (if needed)

**Changes**:
- Add `User::scopeByType(UserType $type)` scope
- Add `Trip::scopeForUser(User $user)` scope
- Add `Trip::scopeForDriver(Driver $driver)` scope
- Review and add other useful scopes based on common query patterns

### 2.2 Add Model Accessors/Mutators Where Appropriate

**Issue**: Some computed properties or data transformations could be handled via accessors/mutators.

**Files to Review**:
- `app/Models/User.php` - Consider accessor for full name or display name
- `app/Models/Driver.php` - Consider accessor for full address or display name
- `app/Models/Trip.php` - Consider accessor for formatted price or distance

**Changes**:
- Add accessors for commonly computed properties
- Add mutators for data normalization (e.g., phone number formatting)

### 2.3 Optimize Model Relationships

**Issue**: Review relationship definitions for optimization opportunities.

**Files to Review**:
- All model files - Ensure relationships use appropriate eager loading constraints
- Consider adding relationship constraints where applicable

**Changes**:
- Review all relationships for missing constraints
- Add `where` clauses to relationships where appropriate (e.g., active vehicles only)

---

## 3. Controller Optimizations

### 3.1 Remove Duplicate Transaction Wrappers

**Issue**: Controllers wrap service calls in transactions when services already handle transactions.

**Files to Update**:
- `app/Http/Controllers/Driver/DriverController.php` - Remove `DB::transaction()` from `store()` and `update()`

**Changes**:
- Remove transaction wrappers from controller methods where services already handle transactions
- Keep transaction wrappers only when coordinating multiple service calls

### 3.2 Ensure Consistent Error Handling

**Issue**: Review error handling patterns for consistency.

**Files to Review**:
- All controller files - Ensure consistent exception handling
- Ensure all business logic errors are handled in services, not controllers

**Changes**:
- Move all business logic validation to services
- Controllers should only handle HTTP concerns (request/response)

### 3.3 Optimize Controller Method Signatures

**Issue**: Some controllers have inconsistent patterns.

**Files to Review**:
- All controller files - Ensure consistent method patterns

**Changes**:
- Ensure all controllers follow the same pattern: validate → call service → return response

---

## 4. Code Quality Improvements

### 4.1 Remove Code Duplication

**Issue**: Some query patterns are repeated across services.

**Files to Review**:
- All service files - Identify repeated patterns

**Changes**:
- Extract common query patterns to model scopes
- Use traits for common service patterns where applicable

### 4.2 Improve Type Hints and Documentation

**Issue**: Some methods could benefit from better type hints and documentation.

**Files to Review**:
- All service and model files

**Changes**:
- Add missing return type hints
- Improve PHPDoc comments
- Add parameter type hints where missing

### 4.3 Consistent Naming Conventions

**Issue**: Ensure consistent naming across all files.

**Files to Review**:
- All files

**Changes**:
- Ensure method names follow Laravel conventions
- Ensure variable names are descriptive and consistent

---

## Implementation Order

1. **Phase 1 - Critical Fixes**:
   - Add missing transactions to services
   - Fix VehicleService::delete() bug (already fixed, but verify)
   - Move business logic from controllers to services

2. **Phase 2 - Standardization**:
   - Standardize pagination usage
   - Use model scopes in services
   - Remove duplicate transaction wrappers

3. **Phase 3 - Enhancements**:
   - Add missing model scopes
   - Add accessors/mutators
   - Optimize relationships

4. **Phase 4 - Code Quality**:
   - Remove code duplication
   - Improve documentation
   - Ensure consistent patterns

---

## Files Summary

**Services to Modify**:
- `app/Services/Driver/DriverService.php`
- `app/Services/Trip/TripService.php`
- `app/Services/Trip/TripOfferService.php`
- `app/Services/Vehicle/VehicleService.php`
- `app/Services/User/UserService.php`

**Models to Modify**:
- `app/Models/User.php`
- `app/Models/Trip.php`
- `app/Models/Driver.php`
- `app/Models/Vehicle.php`

**Controllers to Modify**:
- `app/Http/Controllers/User/UserController.php`
- `app/Http/Controllers/Driver/DriverController.php`

---

## Testing Considerations

- All transaction changes must maintain data integrity
- Business logic moves should not change API behavior
- Pagination changes should maintain backward compatibility
- Model scope additions should not break existing queries
- Run full test suite after each phase

