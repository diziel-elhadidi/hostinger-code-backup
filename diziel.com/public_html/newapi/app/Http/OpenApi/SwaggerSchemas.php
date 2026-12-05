<?php

namespace App\Http\OpenApi;

use OpenApi\Attributes as OA;

/**
 * Swagger Schema Definitions
 *
 * This file contains all OpenAPI schema definitions used across the API.
 * Schemas are organized by entity type for better maintainability.
 *
 * @see \App\Http\Controllers\Controller for global API configuration
 */

/*
||--------------------------------------------------------------------------
|| Core Response Schemas
||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'ApiResponse',
    type: 'object',
    description: 'Standard API response format',
    properties: [
        new OA\Property(property: 'success', type: 'boolean', example: true, description: 'Whether the request was successful'),
        new OA\Property(property: 'message', type: 'string', example: 'Operation completed successfully', description: 'Human-readable message'),
        new OA\Property(property: 'data', type: 'object', nullable: true, description: 'Response data (varies by endpoint)'),
    ]
)]

/*
||--------------------------------------------------------------------------
|| User Schemas
||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'User',
    type: 'object',
    description: 'User entity. API returns `type` as camelCase enum value (UserType). tenantAdmin = الحساب الرئيسي للمنظمة؛ admin = مدير داشبورد إضافي بنفس المنظمة.',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'name', type: 'string', example: 'John Doe'),
        new OA\Property(property: 'email', type: 'string', format: 'email', example: 'john@example.com'),
        new OA\Property(
            property: 'type',
            type: 'string',
            example: 'user',
            enum: ['user', 'driver', 'superAdmin', 'tenantAdmin', 'admin'],
            description: 'tenantAdmin = مدير المنظمة الأساسي؛ admin = أدمن داشبورد إضافي؛ both use phone+password login'
        ),
        new OA\Property(property: 'phone', type: 'string', nullable: true, example: '+1234567890'),
        new OA\Property(property: 'organization_id', type: 'integer', nullable: true, example: 1, description: 'Present for tenantAdmin, admin, and org-scoped users/drivers'),
        new OA\Property(property: 'organization', type: 'object', nullable: true, ref: '#/components/schemas/Organization', description: 'Organization when loaded (TenantAdmin or scoped user)'),
        new OA\Property(property: 'photo_url', type: 'string', nullable: true, example: 'https://example.com/photos/user.jpg'),
        new OA\Property(property: 'date_of_birth', type: 'string', format: 'date', nullable: true, example: '1990-01-15'),
        new OA\Property(property: 'gender', type: 'string', nullable: true, enum: ['male', 'female', 'other'], example: 'male'),
        new OA\Property(property: 'address', type: 'string', nullable: true, example: '123 Main St'),
        new OA\Property(property: 'city', type: 'string', nullable: true, example: 'New York'),
        new OA\Property(property: 'state', type: 'string', nullable: true, example: 'NY'),
        new OA\Property(property: 'postal_code', type: 'string', nullable: true, example: '10001'),
        new OA\Property(property: 'country', type: 'string', nullable: true, example: 'USA'),
        new OA\Property(property: 'email_verified_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'two_factor_enabled', type: 'boolean', example: false),
        new OA\Property(
            property: 'id_verification_status',
            type: 'string',
            nullable: true,
            enum: ['not_submitted', 'pending', 'verified', 'rejected'],
            description: 'National ID verification (app users). Shown on own profile or for admins.'
        ),
        new OA\Property(property: 'national_id', type: 'string', nullable: true, description: 'National ID number; only when viewing own profile or as admin'),
        new OA\Property(property: 'national_id_front_url', type: 'string', nullable: true, description: 'Only when viewing own profile or as admin'),
        new OA\Property(property: 'national_id_back_url', type: 'string', nullable: true, description: 'Only when viewing own profile or as admin'),
        new OA\Property(property: 'id_rejection_reason', type: 'string', nullable: true),
        new OA\Property(property: 'id_verified_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'id_verified_by', type: 'integer', nullable: true),
        new OA\Property(property: 'id_verifier', type: 'object', nullable: true),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time', example: '2024-01-15T10:30:00Z'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time', example: '2024-01-15T10:30:00Z'),
        new OA\Property(
            property: 'trip_statistics',
            type: 'object',
            description: 'Trip statistics for the user',
            properties: [
                new OA\Property(property: 'total_trips', type: 'integer', example: 25, description: 'Total number of trips created by the user'),
                new OA\Property(property: 'pending_trips', type: 'integer', example: 2, description: 'Number of trips with pending status'),
                new OA\Property(property: 'accepted_trips', type: 'integer', example: 1, description: 'Number of trips with accepted status'),
                new OA\Property(property: 'started_trips', type: 'integer', example: 3, description: 'Number of trips with started status'),
                new OA\Property(property: 'completed_trips', type: 'integer', example: 18, description: 'Number of completed trips'),
                new OA\Property(property: 'cancelled_trips', type: 'integer', example: 1, description: 'Number of cancelled trips'),
            ]
        ),
    ]
)]

/*
||--------------------------------------------------------------------------
|| Driver Schemas
||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'Driver',
    type: 'object',
    description: 'Driver entity with extended profile information',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'user_id', type: 'integer', example: 1),
        new OA\Property(property: 'name', type: 'string', example: 'John Doe'),
        new OA\Property(property: 'email', type: 'string', format: 'email', example: 'driver@example.com'),
        new OA\Property(property: 'phone', type: 'string', nullable: true, example: '+1234567890'),
        new OA\Property(property: 'photo_url', type: 'string', nullable: true),
        new OA\Property(property: 'date_of_birth', type: 'string', format: 'date', nullable: true),
        new OA\Property(property: 'gender', type: 'string', nullable: true, enum: ['male', 'female', 'other']),
        new OA\Property(property: 'address', type: 'string', nullable: true),
        new OA\Property(property: 'city', type: 'string', nullable: true),
        new OA\Property(property: 'state', type: 'string', nullable: true),
        new OA\Property(property: 'postal_code', type: 'string', nullable: true),
        new OA\Property(property: 'country', type: 'string', nullable: true),
        new OA\Property(property: 'emergency_contact_name', type: 'string', nullable: true, example: 'Jane Doe'),
        new OA\Property(property: 'emergency_contact_phone', type: 'string', nullable: true, example: '+1234567891'),
        new OA\Property(property: 'license_number', type: 'string', nullable: true, example: 'DL123456'),
        new OA\Property(property: 'license_expiry', type: 'string', format: 'date', nullable: true, example: '2026-12-31'),
        new OA\Property(property: 'license_class', type: 'string', nullable: true, example: 'C'),
        new OA\Property(property: 'license_type', type: 'string', nullable: true, example: 'Commercial'),
        new OA\Property(property: 'license_state', type: 'string', nullable: true, example: 'NY'),
        new OA\Property(property: 'issuing_state', type: 'string', nullable: true, example: 'NY'),
        new OA\Property(property: 'status', type: 'string', nullable: true, enum: ['pending', 'verified', 'rejected', 'suspended'], example: 'verified'),
        new OA\Property(property: 'verified_by', type: 'string', nullable: true),
        new OA\Property(property: 'verification_notes', type: 'string', nullable: true),
        new OA\Property(property: 'availability_status', type: 'string', nullable: true, enum: ['available', 'busy', 'offline'], example: 'available'),
        new OA\Property(property: 'rating', type: 'number', format: 'float', nullable: true, example: 4.5),
        new OA\Property(property: 'total_rides', type: 'integer', nullable: true, example: 100),
        new OA\Property(property: 'completed_rides', type: 'integer', nullable: true, example: 95),
        new OA\Property(property: 'cancelled_rides', type: 'integer', nullable: true, example: 5),
        new OA\Property(property: 'total_earnings', type: 'number', format: 'float', nullable: true, example: 5000.00),
        new OA\Property(property: 'current_location_lat', type: 'number', format: 'float', nullable: true, example: 40.7128),
        new OA\Property(property: 'current_location_lng', type: 'number', format: 'float', nullable: true, example: -74.0060),
        new OA\Property(property: 'current_address', type: 'string', nullable: true),
        new OA\Property(property: 'last_location_update', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'join_date', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'last_active', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'background_check_status', type: 'string', nullable: true, enum: ['pending', 'passed', 'failed']),
        new OA\Property(property: 'background_check_date', type: 'string', format: 'date', nullable: true),
        new OA\Property(property: 'drug_test_status', type: 'string', nullable: true, enum: ['pending', 'passed', 'failed']),
        new OA\Property(property: 'drug_test_date', type: 'string', format: 'date', nullable: true),
        new OA\Property(property: 'insurance_provider', type: 'string', nullable: true, example: 'ABC Insurance'),
        new OA\Property(property: 'insurance_policy_number', type: 'string', nullable: true, example: 'POL-123456'),
        new OA\Property(property: 'insurance_expiry', type: 'string', format: 'date', nullable: true),
        new OA\Property(property: 'bank_account_number', type: 'string', nullable: true),
        new OA\Property(property: 'bank_routing_number', type: 'string', nullable: true),
        new OA\Property(property: 'bank_account_holder_name', type: 'string', nullable: true),
        new OA\Property(property: 'tax_id', type: 'string', nullable: true),
        new OA\Property(property: 'sees_consumer_trips', type: 'boolean', example: true, description: 'Fleet drivers: when false, B2C trips are hidden from GET /trips/available (non-company tab). Independent drivers always true.'),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time'),
    ]
)]

#[OA\Schema(
    schema: 'DriverDocument',
    type: 'object',
    description: 'Driver document for identity, license, or verification purposes',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'driver_id', type: 'integer', example: 1),
        new OA\Property(
            property: 'type',
            type: 'string',
            enum: ['drivers_license', 'vehicle_registration', 'insurance_certificate', 'background_check', 'drug_test', 'vehicle_inspection', 'profile_photo', 'vehicle_photo', 'bank_statement', 'tax_document', 'identity_proof', 'address_proof', 'medical_certificate', 'commercial_license', 'vehicle_permit', 'passport', 'residence_permit', 'other'],
            example: 'drivers_license'
        ),
        new OA\Property(
            property: 'category',
            type: 'string',
            enum: ['identity', 'license', 'vehicle', 'insurance', 'financial', 'legal', 'medical', 'photo', 'other'],
            nullable: true,
            example: 'license'
        ),
        new OA\Property(property: 'name', type: 'string', example: 'drivers_license_2024-01-15_143022.pdf'),
        new OA\Property(property: 'path', type: 'string', example: 'drivers/documents/1/uuid.pdf'),
        new OA\Property(property: 'disk', type: 'string', example: 'local'),
        new OA\Property(property: 'original_name', type: 'string', example: 'license.pdf'),
        new OA\Property(property: 'size', type: 'integer', example: 1048576, description: 'File size in bytes'),
        new OA\Property(property: 'mime_type', type: 'string', example: 'application/pdf'),
        new OA\Property(property: 'document_number', type: 'string', nullable: true, example: 'DL123456789'),
        new OA\Property(property: 'issue_date', type: 'string', format: 'date', nullable: true, example: '2020-01-15'),
        new OA\Property(property: 'expiry_date', type: 'string', format: 'date', nullable: true, example: '2025-01-15'),
        new OA\Property(property: 'issuing_authority', type: 'string', nullable: true, example: 'DMV'),
        new OA\Property(
            property: 'verification_status',
            type: 'string',
            enum: ['pending', 'under_review', 'verified', 'rejected', 'expired'],
            example: 'pending'
        ),
        new OA\Property(property: 'verified_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'verified_by', type: 'integer', nullable: true, example: 1),
        new OA\Property(
            property: 'verifier',
            type: 'object',
            nullable: true,
            properties: [
                new OA\Property(property: 'id', type: 'integer'),
                new OA\Property(property: 'name', type: 'string'),
                new OA\Property(property: 'email', type: 'string'),
            ]
        ),
        new OA\Property(property: 'rejection_reason', type: 'string', nullable: true, example: 'Document is expired'),
        new OA\Property(property: 'is_required', type: 'boolean', example: true),
        new OA\Property(property: 'is_sensitive', type: 'boolean', example: false),
        new OA\Property(property: 'metadata', type: 'object', nullable: true),
        new OA\Property(property: 'download_url', type: 'string', nullable: true, example: '/api/drivers/1/documents/1/download'),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'deleted_at', type: 'string', format: 'date-time', nullable: true),
    ]
)]

/*
||--------------------------------------------------------------------------
|| Vehicle Type Schemas
||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'VehicleType',
    type: 'object',
    description: 'Vehicle type entity',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'name', type: 'string', example: 'Sedan'),
        new OA\Property(property: 'name_ar', type: 'string', example: 'سيارات سيدان'),
        new OA\Property(property: 'status', type: 'string', enum: ['active', 'inactive'], example: 'active'),
        new OA\Property(property: 'order', type: 'integer', nullable: true, example: 1),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time'),
    ]
)]

/*
||--------------------------------------------------------------------------
|| Weight Unit Schemas
||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'WeightUnit',
    type: 'object',
    description: 'Weight unit entity (ton, kg, lb, etc.)',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'code', type: 'string', example: 'ton'),
        new OA\Property(property: 'name', type: 'string', example: 'Ton'),
        new OA\Property(property: 'name_ar', type: 'string', example: 'طن'),
        new OA\Property(property: 'symbol', type: 'string', example: 'طن'),
        new OA\Property(property: 'sort_order', type: 'integer', example: 0),
        new OA\Property(property: 'is_active', type: 'boolean', example: true),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time'),
    ]
)]

/*
||--------------------------------------------------------------------------
|| Vehicle Schemas
||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'Vehicle',
    type: 'object',
    description: 'Vehicle entity representing a driver\'s vehicle',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'driver_id', type: 'integer', example: 1),
        new OA\Property(property: 'make', type: 'string', example: 'Toyota'),
        new OA\Property(property: 'model', type: 'string', example: 'Camry'),
        new OA\Property(property: 'year', type: 'integer', example: 2020),
        new OA\Property(property: 'color', type: 'string', nullable: true, example: 'Blue'),
        new OA\Property(property: 'license_plate', type: 'string', example: 'ABC-1234'),
        new OA\Property(property: 'vin', type: 'string', nullable: true, example: '1HGBH41JXMN109186'),
        new OA\Property(property: 'chassis_number', type: 'string', nullable: true, example: 'CH123456789', description: 'Chassis number (required for head and trailer)'),
        new OA\Property(property: 'engine_number', type: 'string', nullable: true, example: 'ENG987654321', description: 'Engine number (required for head, prohibited for trailer)'),
        new OA\Property(property: 'vehicle_type_id', type: 'integer', example: 1),
        new OA\Property(property: 'vehicle_type', type: 'object', nullable: true, ref: '#/components/schemas/VehicleType'),
        new OA\Property(property: 'part_type', type: 'string', enum: ['regular', 'head', 'trailer'], example: 'regular', description: 'Vehicle part type: regular vehicle, head (for heavy transport), or trailer'),
        new OA\Property(property: 'head_id', type: 'integer', nullable: true, example: 123, description: 'ID of the head vehicle (required for trailers, prohibited for heads)'),
        new OA\Property(
            property: 'head',
            type: 'object',
            nullable: true,
            description: 'Head vehicle information (loaded when vehicle is a trailer)',
            properties: [
                new OA\Property(property: 'id', type: 'integer', example: 123),
                new OA\Property(property: 'license_plate', type: 'string', example: 'ABC-1234'),
                new OA\Property(property: 'make', type: 'string', example: 'Mercedes-Benz'),
                new OA\Property(property: 'model', type: 'string', example: 'Actros'),
            ]
        ),
        new OA\Property(
            property: 'trailers',
            type: 'array',
            nullable: true,
            description: 'List of trailers attached to this head vehicle (loaded when vehicle is a head)',
            items: new OA\Items(
                type: 'object',
                properties: [
                    new OA\Property(property: 'id', type: 'integer', example: 124),
                    new OA\Property(property: 'license_plate', type: 'string', example: 'XYZ-5678'),
                    new OA\Property(property: 'make', type: 'string', example: 'Schmitz'),
                    new OA\Property(property: 'model', type: 'string', example: 'Cargobull'),
                    new OA\Property(property: 'chassis_number', type: 'string', example: 'CH987654321'),
                    new OA\Property(property: 'number_of_axles', type: 'integer', example: 3),
                    new OA\Property(property: 'max_load', type: 'number', format: 'float', example: 30.0),
                    new OA\Property(property: 'length', type: 'number', format: 'float', example: 13.5),
                ]
            )
        ),
        new OA\Property(property: 'fuel_type', type: 'string', nullable: true, example: 'gasoline'),
        new OA\Property(property: 'transmission', type: 'string', nullable: true, enum: ['automatic', 'manual', 'cvt'], example: 'automatic'),
        new OA\Property(property: 'doors', type: 'integer', nullable: true, example: 4),
        new OA\Property(property: 'seats', type: 'integer', nullable: true, example: 5),
        new OA\Property(property: 'number_of_axles', type: 'integer', nullable: true, example: 3, description: 'Number of axles (required for head and trailer)', minimum: 2, maximum: 10),
        new OA\Property(property: 'max_load', type: 'number', format: 'float', nullable: true, example: 25.5, description: 'Maximum load capacity in tons (required for head and trailer)', minimum: 0, maximum: 999999.99),
        new OA\Property(property: 'length', type: 'number', format: 'float', nullable: true, example: 6.5, description: 'Length in meters (required for head and trailer)', minimum: 0, maximum: 9999.99),
        new OA\Property(property: 'is_primary', type: 'boolean', example: false),
        new OA\Property(property: 'status', type: 'string', enum: ['active', 'inactive', 'maintenance', 'suspended'], example: 'active'),
        new OA\Property(property: 'verification_status', type: 'string', enum: ['pending', 'verified', 'rejected'], example: 'pending'),
        new OA\Property(property: 'verification_date', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'verified_by', type: 'integer', nullable: true, example: 1),
        new OA\Property(property: 'verification_notes', type: 'string', nullable: true),
        new OA\Property(property: 'registration_number', type: 'string', nullable: true, example: 'REG-123456'),
        new OA\Property(property: 'registration_expiry', type: 'string', format: 'date', nullable: true),
        new OA\Property(property: 'registration_state', type: 'string', nullable: true, example: 'NY'),
        new OA\Property(property: 'insurance_provider', type: 'string', nullable: true, example: 'XYZ Insurance'),
        new OA\Property(property: 'insurance_policy_number', type: 'string', nullable: true, example: 'POL-789012'),
        new OA\Property(property: 'insurance_expiry', type: 'string', format: 'date', nullable: true),
        new OA\Property(property: 'inspection_date', type: 'string', format: 'date', nullable: true),
        new OA\Property(property: 'inspection_expiry', type: 'string', format: 'date', nullable: true),
        new OA\Property(property: 'inspection_certificate', type: 'string', nullable: true),
        new OA\Property(property: 'mileage', type: 'integer', nullable: true, example: 50000),
        new OA\Property(property: 'condition_rating', type: 'number', format: 'float', nullable: true, example: 4.5),
        new OA\Property(property: 'last_maintenance_date', type: 'string', format: 'date', nullable: true),
        new OA\Property(property: 'next_maintenance_due', type: 'string', format: 'date', nullable: true),
        new OA\Property(
            property: 'photos',
            type: 'object',
            nullable: true,
            description: 'Vehicle photos structure: license_front (required for head/trailer), license_back (required for head/trailer), four_sides (optional array)',
            properties: [
                new OA\Property(property: 'license_front', type: 'string', nullable: true, example: 'https://example.com/license-front.jpg', description: 'Front license photo URL (required for head and trailer)'),
                new OA\Property(property: 'license_back', type: 'string', nullable: true, example: 'https://example.com/license-back.jpg', description: 'Back license photo URL (required for head and trailer)'),
                new OA\Property(property: 'four_sides', type: 'array', nullable: true, items: new OA\Items(type: 'string', example: 'https://example.com/front.jpg'), description: 'Array of four side photos (optional)'),
            ]
        ),
        new OA\Property(property: 'features', type: 'array', nullable: true, items: new OA\Items(type: 'string', example: 'GPS Navigation')),
        new OA\Property(property: 'notes', type: 'string', nullable: true),
        new OA\Property(property: 'created_by', type: 'integer', nullable: true),
        new OA\Property(property: 'updated_by', type: 'integer', nullable: true),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time'),
    ]
)]

/*
||--------------------------------------------------------------------------
|| Vehicle Maintenance Schemas
||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'VehicleMaintenance',
    type: 'object',
    description: 'Vehicle maintenance record for a specific vehicle',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'vehicle_id', type: 'integer', example: 10),
        new OA\Property(property: 'performed_at', type: 'string', format: 'date-time', example: '2026-03-17T10:30:00Z'),
        new OA\Property(property: 'maintenance_type', type: 'string', example: 'periodic', description: 'Type of maintenance, e.g. periodic, emergency, inspection'),
        new OA\Property(property: 'title', type: 'string', example: 'Oil change and filter replacement'),
        new OA\Property(property: 'description', type: 'string', nullable: true, example: 'Changed engine oil, oil filter, and air filter'),
        new OA\Property(
            property: 'parts_changed',
            type: 'array',
            nullable: true,
            description: 'List of parts that were changed during this maintenance',
            items: new OA\Items(type: 'string', example: 'Oil filter')
        ),
        new OA\Property(property: 'cost', type: 'number', format: 'float', example: 150.75, description: 'Total maintenance cost'),
        new OA\Property(property: 'odometer_km', type: 'integer', nullable: true, example: 120000, description: 'Odometer reading in kilometers at maintenance time'),
        new OA\Property(property: 'technician_name', type: 'string', nullable: true, example: 'Ahmed Ali'),
        new OA\Property(property: 'notes', type: 'string', nullable: true, example: 'Next oil change after 10,000 KM'),
        new OA\Property(property: 'created_by', type: 'integer', nullable: true, example: 5, description: 'User ID who created this maintenance record'),
        new OA\Property(
            property: 'creator',
            type: 'object',
            nullable: true,
            description: 'User who created the maintenance record (when loaded)',
            properties: [
                new OA\Property(property: 'id', type: 'integer', example: 5),
                new OA\Property(property: 'name', type: 'string', example: 'Admin User'),
                new OA\Property(property: 'email', type: 'string', example: 'admin@example.com'),
            ]
        ),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time', example: '2026-03-17T10:30:00Z'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time', example: '2026-03-17T10:45:00Z'),
    ]
)]

#[OA\Schema(
    schema: 'StoreVehicleMaintenanceRequest',
    type: 'object',
    required: ['maintenance_type', 'title'],
    description: 'Request body for creating a new vehicle maintenance record',
    properties: [
        new OA\Property(property: 'performed_at', type: 'string', format: 'date', nullable: true, example: '2026-03-17'),
        new OA\Property(property: 'maintenance_type', type: 'string', example: 'periodic', maxLength: 50),
        new OA\Property(property: 'title', type: 'string', example: 'Oil change and filter replacement', maxLength: 255),
        new OA\Property(property: 'description', type: 'string', nullable: true, example: 'Changed engine oil, oil filter, and air filter'),
        new OA\Property(
            property: 'parts_changed',
            type: 'array',
            nullable: true,
            items: new OA\Items(type: 'string', example: 'Oil filter'),
            description: 'List of parts that were changed during this maintenance'
        ),
        new OA\Property(property: 'cost', type: 'number', format: 'float', nullable: true, example: 150.75, minimum: 0),
        new OA\Property(property: 'odometer_km', type: 'integer', nullable: true, example: 120000, minimum: 0),
        new OA\Property(property: 'technician_name', type: 'string', nullable: true, example: 'Ahmed Ali', maxLength: 255),
        new OA\Property(property: 'notes', type: 'string', nullable: true, example: 'Next oil change after 10,000 KM'),
    ]
)]

#[OA\Schema(
    schema: 'VehicleMaintenanceSummary',
    type: 'object',
    description: 'Aggregated maintenance statistics for a vehicle',
    properties: [
        new OA\Property(property: 'total_cost', type: 'number', format: 'float', example: 2500.50, description: 'Total maintenance cost for the vehicle'),
        new OA\Property(property: 'total_count', type: 'integer', example: 12, description: 'Total number of maintenance records'),
        new OA\Property(
            property: 'daily',
            type: 'array',
            description: 'Daily maintenance statistics for the last 31 days',
            items: new OA\Items(
                type: 'object',
                properties: [
                    new OA\Property(property: 'date', type: 'string', format: 'date', example: '2026-03-17'),
                    new OA\Property(property: 'count', type: 'integer', example: 2),
                    new OA\Property(property: 'total_cost', type: 'number', format: 'float', example: 300.00),
                ]
            )
        ),
        new OA\Property(
            property: 'monthly',
            type: 'array',
            description: 'Monthly maintenance statistics for the last 24 months',
            items: new OA\Items(
                type: 'object',
                properties: [
                    new OA\Property(property: 'year', type: 'integer', example: 2026),
                    new OA\Property(property: 'month', type: 'integer', example: 3),
                    new OA\Property(property: 'count', type: 'integer', example: 5),
                    new OA\Property(property: 'total_cost', type: 'number', format: 'float', example: 750.00),
                ]
            )
        ),
        new OA\Property(
            property: 'yearly',
            type: 'array',
            description: 'Yearly maintenance statistics',
            items: new OA\Items(
                type: 'object',
                properties: [
                    new OA\Property(property: 'year', type: 'integer', example: 2026),
                    new OA\Property(property: 'count', type: 'integer', example: 12),
                    new OA\Property(property: 'total_cost', type: 'number', format: 'float', example: 2500.50),
                ]
            )
        ),
    ]
)]

/*
||--------------------------------------------------------------------------
|| Trip Schemas
||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'Trip',
    type: 'object',
    description: 'Trip request created by a user. Round-trip listings expose two price tiers: `base_price` (one direction) and optional `round_trip_price` (both directions).',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'trip_title', type: 'string', nullable: true, example: 'Delivery to Downtown Office'),
        new OA\Property(property: 'status', type: 'string', enum: ['pending', 'accepted', 'started', 'completed', 'cancelled'], example: 'pending'),
        new OA\Property(property: 'pickup_address', type: 'string', example: '123 Main St, City'),
        new OA\Property(property: 'pickup_lat', type: 'number', format: 'float', example: 40.7128),
        new OA\Property(property: 'pickup_lng', type: 'number', format: 'float', example: -74.0060),
        new OA\Property(property: 'pickup_date', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'destination_address', type: 'string', example: '456 Oak Ave, City'),
        new OA\Property(property: 'destination_lat', type: 'number', format: 'float', example: 40.7589),
        new OA\Property(property: 'destination_lng', type: 'number', format: 'float', example: -73.9851),
        new OA\Property(property: 'destination_date', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'vehicle_type_id', type: 'integer', example: 1),
        new OA\Property(property: 'vehicle_type', type: 'object', nullable: true, ref: '#/components/schemas/VehicleType'),
        new OA\Property(property: 'base_price', type: 'number', format: 'float', example: 50.00, description: 'Published **one-way** total (single direction). Split trips: full-trip one-way total before per-slot division.'),
        new OA\Property(property: 'route_mode', type: 'string', enum: ['one_way', 'round_trip'], nullable: true, example: 'one_way', description: '`one_way` = direction only. `round_trip` = listing can sell a go+return bundle via `round_trip_price` (fixed pricing, single slot only).'),
        new OA\Property(property: 'round_trip_price', type: 'number', format: 'float', nullable: true, example: 80.00, description: 'Total for **both directions** when `route_mode=round_trip`. Must be >= `base_price` if set.'),
        new OA\Property(property: 'selected_fare_type', type: 'string', enum: ['one_way', 'round_trip'], nullable: true, example: 'one_way', description: 'After acceptance: tier actually booked (`one_way` vs `round_trip`). Used with `final_price` for payment / platform fee gross.'),
        new OA\Property(property: 'final_price', type: 'number', format: 'float', nullable: true, example: 76.00, description: 'Amount the passenger pays after coupon (if any). Usually equals the accepted offer price for the selected fare tier.'),
        new OA\Property(property: 'payment_status', type: 'string', enum: ['unpaid', 'pending', 'paid', 'refunded'], nullable: true, example: 'pending', description: 'Payment status of the trip. unpaid = payment not initiated, pending = payment in progress, paid = payment completed, refunded = payment refunded.'),
        new OA\Property(property: 'scheduled_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'description', type: 'string', nullable: true),
        new OA\Property(property: 'notes', type: 'string', nullable: true),
        new OA\Property(property: 'weight', type: 'string', nullable: true, example: '50 kg'),
        new OA\Property(property: 'material', type: 'string', nullable: true, example: 'Fragile items'),
        new OA\Property(property: 'weight_unit_id', type: 'integer', nullable: true, example: 1, description: 'Weight unit ID (ton, kg, etc.). See GET /weight-units/active.'),
        new OA\Property(property: 'weight_unit', type: 'object', nullable: true, ref: '#/components/schemas/WeightUnit', description: 'Weight unit details when loaded.'),
        new OA\Property(property: 'total_weight', type: 'number', format: 'float', nullable: true, example: 100, description: 'Total shipment weight. slot_capacity = total_weight / required_slots (load per truck).'),
        new OA\Property(property: 'slot_capacity', type: 'number', format: 'float', nullable: true, example: 20, description: 'Load per truck (auto-calculated: total_weight / required_slots).'),
        new OA\Property(property: 'required_slots', type: 'integer', nullable: true, example: 5, description: 'Number of trucks. slot_capacity = total_weight / required_slots.'),
        new OA\Property(property: 'trip_type', type: 'string', enum: ['single', 'split'], nullable: true, example: 'single', description: 'Trip type: single = one driver, split = multiple drivers (one per slot).'),
        new OA\Property(property: 'pricing_type', type: 'string', enum: ['fixed', 'per_unit'], nullable: true, example: 'fixed', description: 'fixed = base_price per truck. per_unit (ناولون) = price_per_unit × slot_capacity per truck.'),
        new OA\Property(property: 'price_per_unit', type: 'number', format: 'float', nullable: true, example: 1000, description: 'Price per weight unit when pricing_type=per_unit.'),
        new OA\Property(property: 'accommodation', type: 'object', nullable: true, description: 'المبيت - {paid_by: user|driver, amount}', properties: [
            new OA\Property(property: 'paid_by', type: 'string', enum: ['user', 'driver']),
            new OA\Property(property: 'amount', type: 'number', format: 'float'),
        ]),
        new OA\Property(property: 'tips', type: 'object', nullable: true, description: 'الإكراميات - {paid_by: user|driver, amount}', properties: [
            new OA\Property(property: 'paid_by', type: 'string', enum: ['user', 'driver']),
            new OA\Property(property: 'amount', type: 'number', format: 'float'),
        ]),
        new OA\Property(property: 'road_expenses', type: 'object', nullable: true, description: 'مصروفات الطريق - {paid_by: user|driver, amount}', properties: [
            new OA\Property(property: 'paid_by', type: 'string', enum: ['user', 'driver']),
            new OA\Property(property: 'amount', type: 'number', format: 'float'),
        ]),
        new OA\Property(property: 'allows_offers', type: 'boolean', example: true, description: 'true = السائق يقدم عرض. false = رحلة شركة بسعر ثابت، السائق يقبل مباشرة.'),
        new OA\Property(property: 'is_company_trip', type: 'boolean', example: false, description: 'true = الرحلة من منظمة (رحلات الشركات).'),
        new OA\Property(property: 'organization_id', type: 'integer', nullable: true, example: 1, description: 'معرف المنظمة. null للرحلات العادية.'),
        new OA\Property(property: 'exclusive_driver_ids', type: 'array', nullable: true, description: 'سائقي الشركة اللي عندهم أولوية خلال المدة.', items: new OA\Items(type: 'integer')),
        new OA\Property(property: 'exclusive_duration_minutes', type: 'integer', nullable: true, example: 30, description: 'مدة أولوية سائقي الشركة بالدقائق (كما عند الإنشاء).'),
        new OA\Property(property: 'exclusive_until', type: 'string', format: 'date-time', nullable: true, description: 'نهاية فترة الأولوية.'),
        new OA\Property(property: 'is_exclusive_window_active', type: 'boolean', description: 'هل فترة الأولوية لسائقي الشركة نشطة.'),
        new OA\Property(property: 'segments', type: 'array', nullable: true, items: new OA\Items(ref: '#/components/schemas/TripSegment'), description: 'Trip segments for split shipments (one driver per segment).'),
        new OA\Property(property: 'user', type: 'object', nullable: true, ref: '#/components/schemas/User'),
        new OA\Property(property: 'accepted_driver', type: 'object', nullable: true),
        new OA\Property(property: 'accepted_vehicle', type: 'object', nullable: true),
        new OA\Property(property: 'offers', type: 'array', nullable: true, items: new OA\Items(ref: '#/components/schemas/TripOffer')),
        new OA\Property(property: 'accepted_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'started_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'completed_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'cancelled_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'cancellation_reason', type: 'string', nullable: true),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time'),
    ]
)]

#[OA\Schema(
    schema: 'TripSegment',
    type: 'object',
    description: 'Trip segment representing one driver/vehicle slot in a split shipment',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'trip_id', type: 'integer', example: 1),
        new OA\Property(property: 'slot_index', type: 'integer', example: 1, description: 'Slot number (1 to N)'),
        new OA\Property(property: 'status', type: 'string', enum: ['pending', 'started', 'completed'], example: 'pending'),
        new OA\Property(property: 'driver', type: 'object', nullable: true, description: 'Assigned driver'),
        new OA\Property(property: 'vehicle', type: 'object', nullable: true, description: 'Assigned vehicle'),
        new OA\Property(property: 'trip_offer', type: 'object', nullable: true, description: 'Accepted offer for this segment'),
        new OA\Property(property: 'started_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'completed_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time'),
    ]
)]

#[OA\Schema(
    schema: 'TripOffer',
    type: 'object',
    description: 'Trip offer created by a driver. `offered_price` is compared against the trip list price for the chosen `fare_type` (one-way vs round-trip bundle).',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'offered_price', type: 'number', format: 'float', example: 50.00, description: 'For **single** trips: total for the selected tier. For **split** trips: per-slot share (whole tier / required_slots).'),
        new OA\Property(property: 'fare_type', type: 'string', enum: ['one_way', 'round_trip'], nullable: true, example: 'one_way', description: '`one_way` (default) vs `round_trip` — only if the trip publishes `round_trip_price`.'),
        new OA\Property(property: 'notes', type: 'string', nullable: true, example: 'I can pick you up in 5 minutes'),
        new OA\Property(property: 'accommodation', type: 'object', nullable: true, description: 'المبيت - {paid_by: user|driver, amount}', properties: [
            new OA\Property(property: 'paid_by', type: 'string', enum: ['user', 'driver']),
            new OA\Property(property: 'amount', type: 'number', format: 'float'),
        ]),
        new OA\Property(property: 'tips', type: 'object', nullable: true, description: 'الإكراميات - {paid_by: user|driver, amount}', properties: [
            new OA\Property(property: 'paid_by', type: 'string', enum: ['user', 'driver']),
            new OA\Property(property: 'amount', type: 'number', format: 'float'),
        ]),
        new OA\Property(property: 'road_expenses', type: 'object', nullable: true, description: 'مصروفات الطريق - {paid_by: user|driver, amount}', properties: [
            new OA\Property(property: 'paid_by', type: 'string', enum: ['user', 'driver']),
            new OA\Property(property: 'amount', type: 'number', format: 'float'),
        ]),
        new OA\Property(property: 'status', type: 'string', enum: ['pending', 'accepted', 'rejected', 'withdrawn'], example: 'pending'),
        new OA\Property(property: 'driver', type: 'object', nullable: true),
        new OA\Property(property: 'vehicle', type: 'object', nullable: true),
        new OA\Property(property: 'trip', type: 'object', nullable: true),
        new OA\Property(property: 'accepted_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'rejected_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time'),
    ]
)]

#[OA\Schema(
    schema: 'TripMessage',
    type: 'object',
    description: 'Trip message entity representing a chat message in a trip',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1, description: 'Message ID'),
        new OA\Property(property: 'trip_id', type: 'integer', example: 1, description: 'ID of the trip this message belongs to'),
        new OA\Property(property: 'message', type: 'string', example: 'Hello, when will you arrive?', description: 'Message content', maxLength: 5000),
        new OA\Property(property: 'attachment_url', type: 'string', nullable: true, example: 'trips/messages/5/uuid.jpg', description: 'URL path to attached file (if any)'),
        new OA\Property(property: 'attachment_type', type: 'string', nullable: true, enum: ['image', 'pdf', 'document', 'file'], example: 'image', description: 'Type of attachment (if any)'),
        new OA\Property(property: 'is_read', type: 'boolean', example: false, description: 'Whether the message has been read'),
        new OA\Property(property: 'read_at', type: 'string', format: 'date-time', nullable: true, example: '2026-01-05T10:30:00Z', description: 'Timestamp when message was read'),
        new OA\Property(property: 'sender', type: 'object', nullable: true, ref: '#/components/schemas/User', description: 'User who sent the message (when loaded)'),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time', example: '2026-01-05T10:25:00Z'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time', example: '2026-01-05T10:25:00Z'),
    ]
)]

/*
|||--------------------------------------------------------------------------
||| Coupon Schemas
|||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'Coupon',
    type: 'object',
    description: 'Coupon entity for discounts and promotions',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'code', type: 'string', example: 'SAVE20', description: 'Unique coupon code'),
        new OA\Property(property: 'type', type: 'string', enum: ['percentage', 'fixed_amount'], example: 'percentage', description: 'Coupon discount type'),
        new OA\Property(property: 'value', type: 'number', format: 'float', example: 20.00, description: 'Discount value (percentage or fixed amount)'),
        new OA\Property(property: 'min_order_amount', type: 'number', format: 'float', nullable: true, example: 50.00, description: 'Minimum order amount required to use this coupon'),
        new OA\Property(property: 'max_discount', type: 'number', format: 'float', nullable: true, example: 10.00, description: 'Maximum discount amount (for percentage coupons)'),
        new OA\Property(property: 'usage_limit', type: 'integer', nullable: true, example: 100, description: 'Total usage limit for the coupon'),
        new OA\Property(property: 'used_count', type: 'integer', example: 5, description: 'Number of times the coupon has been used'),
        new OA\Property(property: 'user_limit', type: 'integer', example: 1, description: 'Maximum number of times a single user can use this coupon'),
        new OA\Property(property: 'valid_from', type: 'string', format: 'date-time', example: '2024-01-01T00:00:00Z', description: 'Coupon validity start date'),
        new OA\Property(property: 'valid_until', type: 'string', format: 'date-time', example: '2024-12-31T23:59:59Z', description: 'Coupon validity end date'),
        new OA\Property(property: 'is_active', type: 'boolean', example: true, description: 'Whether the coupon is currently active'),
        new OA\Property(property: 'applicable_to', type: 'string', nullable: true, enum: ['all', 'specific_vehicle_types'], example: 'all', description: 'What this coupon applies to'),
        new OA\Property(property: 'vehicle_types', type: 'array', nullable: true, items: new OA\Items(type: 'integer'), example: [1, 2], description: 'Vehicle type IDs if applicable_to is specific_vehicle_types'),
        new OA\Property(property: 'description', type: 'string', nullable: true, example: 'Save 20% on your first ride', description: 'Coupon description'),
        new OA\Property(property: 'created_by', type: 'integer', nullable: true, example: 1, description: 'User ID who created this coupon'),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time', example: '2024-01-15T10:30:00Z'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time', example: '2024-01-15T10:30:00Z'),
    ]
)]

/*
|||--------------------------------------------------------------------------
||| Transaction Schemas
|||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'Transaction',
    type: 'object',
    description: 'Transaction entity representing a payment, refund, withdrawal, deposit, or commission',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'transaction_number', type: 'string', example: 'TXN-20250127-ABC12345', description: 'Unique transaction number'),
        new OA\Property(property: 'trip_id', type: 'integer', nullable: true, example: 1, description: 'Associated trip ID'),
        new OA\Property(property: 'user_id', type: 'integer', example: 1, description: 'User who initiated the transaction'),
        new OA\Property(property: 'driver_id', type: 'integer', nullable: true, example: 2, description: 'Associated driver ID'),
        new OA\Property(property: 'type', type: 'string', enum: ['payment', 'refund', 'withdrawal', 'deposit', 'commission'], example: 'payment', description: 'Transaction type'),
        new OA\Property(property: 'status', type: 'string', enum: ['pending', 'processing', 'completed', 'failed', 'cancelled', 'refunded'], example: 'completed', description: 'Transaction status'),
        new OA\Property(property: 'amount', type: 'number', format: 'float', example: 25.50, description: 'Original transaction amount (before discount)'),
        new OA\Property(property: 'currency', type: 'string', example: 'USD', description: 'Currency code (ISO 4217)'),
        new OA\Property(property: 'platform_fee', type: 'number', format: 'float', example: 2.50, description: 'Platform fee (percentage or fixed amount)'),
        new OA\Property(property: 'platform_fee_amount', type: 'number', format: 'float', example: 2.50, description: 'Calculated platform fee amount'),
        new OA\Property(property: 'driver_earnings', type: 'number', format: 'float', example: 23.00, description: 'Amount driver receives after platform fee'),
        new OA\Property(property: 'coupon_id', type: 'integer', nullable: true, example: 1, description: 'Coupon ID if a coupon was applied'),
        new OA\Property(property: 'discount_amount', type: 'number', format: 'float', example: 5.00, description: 'Discount amount applied'),
        new OA\Property(property: 'final_amount', type: 'number', format: 'float', example: 20.50, description: 'Final amount after discount'),
        new OA\Property(property: 'payment_method', type: 'string', nullable: true, enum: ['credit_card', 'debit_card', 'wallet', 'bank_transfer', 'cash'], example: 'credit_card', description: 'Payment method used'),
        new OA\Property(property: 'payment_gateway', type: 'string', nullable: true, example: 'qicard', description: 'Payment gateway used (e.g., qicard, stripe, paypal)'),
        new OA\Property(property: 'payment_gateway_transaction_id', type: 'string', nullable: true, example: '935e93e1-c74b-45ac-8e95-e11e817eb48f', description: 'Payment ID from payment gateway (e.g., QiCard paymentId UUID). Also known as payment_id for bank reporting. This is the unique identifier returned by QiCard when creating a payment.'),
        new OA\Property(property: 'payment_gateway_response', type: 'object', nullable: true, description: 'Full payment gateway response stored for audit and reference. Contains complete QiCard API response including paymentId, status, amount, currency, and details.'),
        new OA\Property(property: 'description', type: 'string', nullable: true, example: 'Trip payment for #123', description: 'Transaction description'),
        new OA\Property(property: 'processed_at', type: 'string', format: 'date-time', nullable: true, example: '2024-01-15T10:35:00Z', description: 'When the transaction was processed'),
        new OA\Property(property: 'failed_at', type: 'string', format: 'date-time', nullable: true, example: '2024-01-15T10:35:00Z', description: 'When the transaction failed'),
        new OA\Property(property: 'failure_reason', type: 'string', nullable: true, example: 'Insufficient funds', description: 'Reason for transaction failure'),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time', example: '2024-01-15T10:30:00Z'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time', example: '2024-01-15T10:35:00Z'),
        new OA\Property(property: 'trip', type: 'object', nullable: true, ref: '#/components/schemas/Trip', description: 'Associated trip (when loaded)'),
        new OA\Property(property: 'user', type: 'object', nullable: true, ref: '#/components/schemas/User', description: 'User who initiated the transaction (when loaded)'),
        new OA\Property(property: 'driver', type: 'object', nullable: true, description: 'Associated driver (when loaded)'),
        new OA\Property(property: 'coupon', type: 'object', nullable: true, ref: '#/components/schemas/Coupon', description: 'Applied coupon (when loaded)'),
    ]
)]

/*
|||--------------------------------------------------------------------------
||| Rating Schemas
|||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'StoreRatingRequest',
    type: 'object',
    required: ['overall_rating'],
    description: 'Request body for submitting a trip rating. Single trips: omit rated_driver_id. Split trips: rated_driver_id required when user rates a driver.',
    properties: [
        new OA\Property(property: 'overall_rating', type: 'number', format: 'float', example: 4.5, description: 'Overall rating (1.0 to 5.0). Required.', minimum: 1, maximum: 5),
        new OA\Property(property: 'rated_driver_id', type: 'integer', nullable: true, example: 2, description: 'Driver ID to rate. Required for split trips when user (creator) rates a driver. Must be a driver from trip segments. Omit for single trips.'),
        new OA\Property(property: 'punctuality_rating', type: 'number', format: 'float', nullable: true, example: 4.0, minimum: 1, maximum: 5),
        new OA\Property(property: 'service_rating', type: 'number', format: 'float', nullable: true, example: 5.0, minimum: 1, maximum: 5),
        new OA\Property(property: 'cleanliness_rating', type: 'number', format: 'float', nullable: true, example: 4.5, minimum: 1, maximum: 5),
        new OA\Property(property: 'communication_rating', type: 'number', format: 'float', nullable: true, example: 4.0, minimum: 1, maximum: 5),
        new OA\Property(property: 'safety_rating', type: 'number', format: 'float', nullable: true, example: 5.0, minimum: 1, maximum: 5),
        new OA\Property(property: 'courtesy_rating', type: 'number', format: 'float', nullable: true, example: 4.5, minimum: 1, maximum: 5),
        new OA\Property(property: 'review_text', type: 'string', nullable: true, example: 'Great driver, very professional!', maxLength: 2000),
    ]
)]

#[OA\Schema(
    schema: 'TripRating',
    type: 'object',
    description: 'Trip rating and review. Single trips: one per participant. Split trips: user can rate each driver (multiple ratings); each driver rates user once.',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1, description: 'Rating ID'),
        new OA\Property(property: 'trip_id', type: 'integer', example: 1, description: 'ID of the trip being rated'),
        new OA\Property(property: 'trip', type: 'object', nullable: true, ref: '#/components/schemas/Trip', description: 'Associated trip (when loaded)'),
        new OA\Property(property: 'rated_by_user_id', type: 'integer', example: 1, description: 'ID of the user who submitted the rating'),
        new OA\Property(property: 'rated_by', type: 'object', nullable: true, ref: '#/components/schemas/User', description: 'User who submitted the rating (when loaded)'),
        new OA\Property(property: 'rated_driver_id', type: 'integer', nullable: true, example: 2, description: 'ID of the driver being rated (if rating a driver)'),
        new OA\Property(property: 'rated_driver', type: 'object', nullable: true, description: 'Driver being rated (when loaded)'),
        new OA\Property(property: 'rated_user_id', type: 'integer', nullable: true, example: 1, description: 'ID of the user being rated (if rating a user)'),
        new OA\Property(property: 'rated_user', type: 'object', nullable: true, ref: '#/components/schemas/User', description: 'User being rated (when loaded)'),
        new OA\Property(property: 'overall_rating', type: 'number', format: 'float', example: 4.5, description: 'Overall rating (1.0 to 5.0)', minimum: 1, maximum: 5),
        new OA\Property(property: 'punctuality_rating', type: 'number', format: 'float', nullable: true, example: 4.0, description: 'Punctuality rating (1.0 to 5.0)', minimum: 1, maximum: 5),
        new OA\Property(property: 'service_rating', type: 'number', format: 'float', nullable: true, example: 5.0, description: 'Service quality rating (1.0 to 5.0)', minimum: 1, maximum: 5),
        new OA\Property(property: 'cleanliness_rating', type: 'number', format: 'float', nullable: true, example: 4.5, description: 'Vehicle cleanliness rating (1.0 to 5.0)', minimum: 1, maximum: 5),
        new OA\Property(property: 'communication_rating', type: 'number', format: 'float', nullable: true, example: 4.0, description: 'Communication rating (1.0 to 5.0)', minimum: 1, maximum: 5),
        new OA\Property(property: 'safety_rating', type: 'number', format: 'float', nullable: true, example: 5.0, description: 'Safety rating (1.0 to 5.0)', minimum: 1, maximum: 5),
        new OA\Property(property: 'courtesy_rating', type: 'number', format: 'float', nullable: true, example: 4.5, description: 'Courtesy/professionalism rating (1.0 to 5.0)', minimum: 1, maximum: 5),
        new OA\Property(property: 'review_text', type: 'string', nullable: true, example: 'Great driver, very professional!', description: 'Optional review text (max 2000 characters)', maxLength: 2000),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time', example: '2024-01-15T10:30:00Z'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time', example: '2024-01-15T10:30:00Z'),
    ]
)]

/*
|||--------------------------------------------------------------------------
||| Complaint Schemas
|||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'Complaint',
    type: 'object',
    description: 'Complaint entity representing a user complaint about a trip, driver, user, or general issue',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1, description: 'Complaint ID'),
        new OA\Property(property: 'subject', type: 'string', example: 'Service Issue', description: 'Complaint subject/title', maxLength: 255),
        new OA\Property(property: 'description', type: 'string', example: 'I experienced an issue with the service...', description: 'Detailed complaint description', maxLength: 2000),
        new OA\Property(property: 'status', type: 'string', enum: ['pending', 'resolved'], example: 'pending', description: 'Complaint status'),
        new OA\Property(property: 'tied_organization_id', type: 'integer', nullable: true, example: 3, description: 'organization_id of the complained-about Trip/Driver/User, if any. Null = not tied to a fleet.'),
        new OA\Property(property: 'platform_resolve_available_at', type: 'string', format: 'date-time', nullable: true, description: 'Only when pending and NOT tied to an org: earliest time SuperAdmin (Diziel) may resolve (created_at + 24h). Omitted when tied to an org or not pending.'),
        new OA\Property(property: 'can_resolve', type: 'boolean', example: false, description: 'Whether the authenticated user may call POST /admin/complaints/{id}/resolve now (org anytime if in scope; SuperAdmin immediate if tied_organization_id set, else after cooldown).'),
        new OA\Property(property: 'user', type: 'object', nullable: true, ref: '#/components/schemas/User', description: 'User who created the complaint (when loaded)'),
        new OA\Property(property: 'complaintable_type', type: 'string', nullable: true, enum: ['Trip', 'Driver', 'User'], example: 'Trip', description: 'Type of entity the complaint is about. Null for general complaints.'),
        new OA\Property(property: 'complaintable_id', type: 'integer', nullable: true, example: 1, description: 'ID of the entity the complaint is about. Required if complaintable_type is provided.'),
        new OA\Property(
            property: 'complaintable',
            type: 'object',
            nullable: true,
            description: 'The entity the complaint is about (Trip, Driver, or User). Structure varies by type.',
            properties: [
                new OA\Property(property: 'id', type: 'integer', example: 1),
                new OA\Property(property: 'trip_title', type: 'string', nullable: true, example: 'Delivery to Downtown Office', description: 'Present when complaintable_type is Trip'),
                new OA\Property(property: 'pickup_address', type: 'string', nullable: true, example: '123 Main St', description: 'Present when complaintable_type is Trip'),
                new OA\Property(property: 'destination_address', type: 'string', nullable: true, example: '456 Oak Ave', description: 'Present when complaintable_type is Trip'),
                new OA\Property(property: 'user', type: 'object', nullable: true, ref: '#/components/schemas/User', description: 'Present when complaintable_type is Driver'),
            ]
        ),
        new OA\Property(property: 'resolved_at', type: 'string', format: 'date-time', nullable: true, example: '2024-01-15T11:00:00Z', description: 'Timestamp when the complaint was resolved'),
        new OA\Property(property: 'resolver', type: 'object', nullable: true, ref: '#/components/schemas/User', description: 'User who resolved the complaint (SuperAdmin or org staff; when loaded)'),
        new OA\Property(property: 'resolution_notes', type: 'string', nullable: true, example: 'Issue has been addressed and resolved.', description: 'Notes about the resolution. Only visible to SuperAdmins and complaint creator.', maxLength: 1000),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time', example: '2024-01-15T10:30:00Z'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time', example: '2024-01-15T10:30:00Z'),
    ]
)]

/*
||--------------------------------------------------------------------------
|| Trip Photo Schemas
||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'TripPhoto',
    type: 'object',
    description: 'Trip policy photo (صور البوليصة) - policy_before, policy_after, or additional_1 to additional_6. For split trips, each segment has its own photos.',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'trip_id', type: 'integer', example: 1),
        new OA\Property(property: 'photo_type', type: 'string', enum: ['policy_before', 'policy_after', 'additional_1', 'additional_2', 'additional_3', 'additional_4', 'additional_5', 'additional_6'], example: 'policy_before', description: 'policy_before = قبل التحميل, policy_after = بعد التوقيع'),
        new OA\Property(property: 'photo_url', type: 'string', example: 'storage/trips/1/abc123_policy_before.jpg'),
        new OA\Property(property: 'description', type: 'string', nullable: true),
        new OA\Property(property: 'segment_id', type: 'integer', nullable: true, example: 5, description: 'Segment ID - present for split trips (كل segment له بوليصته)'),
        new OA\Property(property: 'uploaded_at', type: 'string', format: 'date-time'),
    ]
)]

/*
||--------------------------------------------------------------------------
|| Notification Schemas
||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'Notification',
    type: 'object',
    description: 'Notification entity representing a sent FCM push notification',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'title', type: 'string', example: 'New Update', description: 'Notification title'),
        new OA\Property(property: 'body', type: 'string', example: 'You have a new message', description: 'Notification body text'),
        new OA\Property(property: 'target_type', type: 'string', enum: ['user', 'driver', 'all_users', 'all_drivers'], example: 'user', description: 'Target type'),
        new OA\Property(property: 'target_user', type: 'object', nullable: true, description: 'Target user (when target_type is user)'),
        new OA\Property(property: 'target_driver', type: 'object', nullable: true, description: 'Target driver (when target_type is driver)'),
        new OA\Property(property: 'sent_count', type: 'integer', example: 5, description: 'Number of notifications sent successfully'),
        new OA\Property(property: 'total_count', type: 'integer', example: 5, description: 'Total number of targets'),
        new OA\Property(property: 'data', type: 'object', nullable: true, example: ['type' => 'custom'], description: 'Additional data payload'),
        new OA\Property(property: 'sender', type: 'object', nullable: true, ref: '#/components/schemas/User', description: 'User who sent the notification'),
        new OA\Property(property: 'recipients', type: 'array', nullable: true, items: new OA\Items(
            type: 'object',
            properties: [
                new OA\Property(property: 'id', type: 'integer', example: 1),
                new OA\Property(property: 'user', type: 'object', nullable: true, ref: '#/components/schemas/User'),
                new OA\Property(property: 'sent_successfully', type: 'boolean', example: true),
                new OA\Property(property: 'error_message', type: 'string', nullable: true),
                new OA\Property(property: 'sent_at', type: 'string', format: 'date-time', nullable: true),
            ]
        ), description: 'List of recipients and their delivery status'),
        new OA\Property(property: 'sent_at', type: 'string', format: 'date-time', nullable: true, example: '2024-01-15T10:30:00Z'),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time', example: '2024-01-15T10:30:00Z'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time', example: '2024-01-15T10:30:00Z'),
    ]
)]

/*
||--------------------------------------------------------------------------
|| Store (Product & Order) Schemas
||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'Product',
    type: 'object',
    description: 'Store product entity',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'name_ar', type: 'string', example: 'منتج تجريبي'),
        new OA\Property(property: 'name_en', type: 'string', example: 'Sample Product'),
        new OA\Property(property: 'description_ar', type: 'string', nullable: true),
        new OA\Property(property: 'description_en', type: 'string', nullable: true),
        new OA\Property(property: 'price', type: 'number', format: 'float', example: 99.99),
        new OA\Property(property: 'image_url', type: 'string', nullable: true),
        new OA\Property(property: 'is_active', type: 'boolean', example: true),
        new OA\Property(property: 'stock_quantity', type: 'integer', example: 50),
        new OA\Property(property: 'created_by', type: 'integer', nullable: true),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time'),
    ]
)]

#[OA\Schema(
    schema: 'OrderItem',
    type: 'object',
    description: 'Order line item',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'product_id', type: 'integer', example: 1),
        new OA\Property(property: 'product', type: 'object', nullable: true, ref: '#/components/schemas/Product'),
        new OA\Property(property: 'quantity', type: 'integer', example: 2),
        new OA\Property(property: 'unit_price', type: 'number', format: 'float', example: 99.99),
        new OA\Property(property: 'total_price', type: 'number', format: 'float', example: 199.98),
    ]
)]

#[OA\Schema(
    schema: 'Order',
    type: 'object',
    description: 'Store order entity',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'user_id', type: 'integer', example: 1),
        new OA\Property(property: 'user', type: 'object', nullable: true, ref: '#/components/schemas/User'),
        new OA\Property(property: 'status', type: 'string', enum: ['pending', 'confirmed', 'processing', 'completed', 'cancelled'], example: 'pending'),
        new OA\Property(property: 'status_label', type: 'string', example: 'Pending'),
        new OA\Property(property: 'status_label_ar', type: 'string', example: 'قيد الانتظار'),
        new OA\Property(property: 'total_amount', type: 'number', format: 'float', example: 199.98),
        new OA\Property(property: 'shipping_address', type: 'string', nullable: true),
        new OA\Property(property: 'phone', type: 'string', nullable: true),
        new OA\Property(property: 'notes', type: 'string', nullable: true),
        new OA\Property(property: 'items', type: 'array', items: new OA\Items(ref: '#/components/schemas/OrderItem')),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time'),
    ]
)]

/*
||--------------------------------------------------------------------------
|| Organization Schemas
||--------------------------------------------------------------------------
*/

#[OA\Schema(
    schema: 'Organization',
    type: 'object',
    description: 'Organization/company entity - شركة، مقاول، مصنع، مالك، مؤسسة، مخزن، وكيل',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'name', type: 'string', example: 'شركة النقل السريع', description: 'Organization name'),
        new OA\Property(property: 'phone', type: 'string', example: '+201234567890', description: 'Organization phone (used for TenantAdmin login)'),
        new OA\Property(property: 'email', type: 'string', nullable: true, example: 'info@company.com'),
        new OA\Property(property: 'address', type: 'string', nullable: true),
        new OA\Property(property: 'governorate_id', type: 'integer', nullable: true, example: 1),
        new OA\Property(property: 'governorate', type: 'object', nullable: true, description: 'Governorate object when loaded'),
        new OA\Property(property: 'type', type: 'string', enum: ['company', 'contractor', 'factory', 'owner', 'establishment', 'warehouse', 'agent'], example: 'company', description: 'company=شركة, contractor=مقاول, factory=مصنع, owner=مالك, establishment=مؤسسة, warehouse=مخزن, agent=وكيل'),
        new OA\Property(property: 'type_label', type: 'string', nullable: true, example: 'شركة', description: 'Localized type label'),
        new OA\Property(property: 'status', type: 'string', enum: ['active', 'inactive'], example: 'active'),
        new OA\Property(property: 'id_card_image', type: 'string', nullable: true, description: 'Full URL to ID card image'),
        new OA\Property(property: 'utility_receipt', type: 'string', nullable: true, description: 'Full URL to utility receipt'),
        new OA\Property(property: 'commercial_register', type: 'string', nullable: true, description: 'Full URL to commercial register'),
        new OA\Property(property: 'tax_card', type: 'string', nullable: true, description: 'Full URL to tax card'),
        new OA\Property(property: 'tenant_admin', type: 'object', nullable: true, ref: '#/components/schemas/User', description: 'TenantAdmin user when loaded'),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time'),
    ]
)]

#[OA\Schema(
    schema: 'StoreOrganizationRequest',
    type: 'object',
    required: ['name', 'phone', 'password', 'password_confirmation', 'type'],
    description: 'Request body for creating an organization. File requirements by type: company/factory/establishment → commercial_register + tax_card required. contractor → id_card_image + utility_receipt required. owner/warehouse/agent → no required files.',
    properties: [
        new OA\Property(property: 'name', type: 'string', example: 'شركة النقل السريع', maxLength: 255),
        new OA\Property(property: 'phone', type: 'string', example: '+201234567890', description: 'Unique phone, 10-20 chars, digits/+/()-/space only', minLength: 10, maxLength: 20),
        new OA\Property(property: 'email', type: 'string', nullable: true, format: 'email'),
        new OA\Property(property: 'password', type: 'string', format: 'password', minLength: 8),
        new OA\Property(property: 'password_confirmation', type: 'string', format: 'password'),
        new OA\Property(property: 'id_card_image', type: 'string', format: 'binary', nullable: true, description: 'صورة البطاقة. Required when type=contractor. jpeg,jpg,png,pdf, max 5MB'),
        new OA\Property(property: 'utility_receipt', type: 'string', format: 'binary', nullable: true, description: 'إيصال مرافق. Required when type=contractor.'),
        new OA\Property(property: 'commercial_register', type: 'string', format: 'binary', nullable: true, description: 'السجل التجاري. Required when type=company|factory|establishment.'),
        new OA\Property(property: 'tax_card', type: 'string', format: 'binary', nullable: true, description: 'البطاقة الضريبية. Required when type=company|factory|establishment.'),
        new OA\Property(property: 'address', type: 'string', nullable: true, maxLength: 500),
        new OA\Property(property: 'governorate_id', type: 'integer', nullable: true),
        new OA\Property(property: 'type', type: 'string', enum: ['company', 'contractor', 'factory', 'owner', 'establishment', 'warehouse', 'agent'], description: 'company=شركة, contractor=مقاول, factory=مصنع, owner=مالك, establishment=مؤسسة, warehouse=مخزن, agent=وكيل'),
        new OA\Property(property: 'status', type: 'string', nullable: true, enum: ['active', 'inactive'], default: 'active'),
    ]
)]

#[OA\Schema(
    schema: 'StoreOrganizationAdminRequest',
    type: 'object',
    required: ['name', 'email', 'password', 'password_confirmation', 'phone'],
    description: 'Body for POST /admin/organization-admins (multipart/form-data). Creates user type `admin`. Org staff: do not send organization_id (inferred from session). SuperAdmin: must send organization_id.',
    properties: [
        new OA\Property(property: 'name', type: 'string', example: 'مدير مالي', maxLength: 255),
        new OA\Property(property: 'email', type: 'string', format: 'email', example: 'finance@company.com'),
        new OA\Property(property: 'password', type: 'string', format: 'password', minLength: 8, example: 'password123'),
        new OA\Property(property: 'password_confirmation', type: 'string', format: 'password', example: 'password123'),
        new OA\Property(property: 'phone', type: 'string', example: '+201234567891', description: 'Unique; used for POST /auth/login with password', minLength: 10, maxLength: 20),
        new OA\Property(property: 'organization_id', type: 'integer', nullable: true, example: 1, description: 'Required when authenticated as SuperAdmin. Prohibited for organization staff (tenantAdmin/admin).'),
        new OA\Property(
            property: 'role_ids',
            type: 'array',
            nullable: true,
            items: new OA\Items(type: 'integer'),
            example: [1, 2],
            description: 'Optional role IDs; must belong to the same organization. In form-data use role_ids[] repeated or role_ids[0], role_ids[1]'
        ),
        new OA\Property(property: 'photo', type: 'string', format: 'binary', nullable: true, description: 'Optional profile image (jpeg,png,gif,webp max 5MB)'),
    ]
)]

#[OA\Schema(
    schema: 'ApiValidationError',
    type: 'object',
    description: 'Validation or business-rule error (HTTP 422). `message` is a readable summary; `errors` holds field keys → string arrays.',
    properties: [
        new OA\Property(property: 'success', type: 'boolean', example: false),
        new OA\Property(property: 'message', type: 'string', example: 'The organization id field is required.'),
        new OA\Property(
            property: 'errors',
            type: 'object',
            additionalProperties: new OA\AdditionalProperties(
                type: 'array',
                items: new OA\Items(type: 'string')
            )
        ),
    ]
)]

#[OA\Schema(
    schema: 'OrganizationAdminsListData',
    type: 'object',
    description: 'Payload inside `data` for GET /admin/organization-admins.',
    properties: [
        new OA\Property(
            property: 'organization_admins',
            type: 'array',
            items: new OA\Items(ref: '#/components/schemas/OrganizationAdmin')
        ),
        new OA\Property(
            property: 'pagination',
            type: 'object',
            properties: [
                new OA\Property(property: 'current_page', type: 'integer', example: 1),
                new OA\Property(property: 'last_page', type: 'integer', example: 3),
                new OA\Property(property: 'per_page', type: 'integer', example: 15),
                new OA\Property(property: 'total', type: 'integer', example: 40),
            ]
        ),
    ]
)]

#[OA\Schema(
    schema: 'OrganizationAdminSuccessEnvelope',
    type: 'object',
    description: 'Standard success JSON for a single organization admin (create / block / unblock).',
    properties: [
        new OA\Property(property: 'success', type: 'boolean', example: true),
        new OA\Property(property: 'message', type: 'string'),
        new OA\Property(property: 'data', ref: '#/components/schemas/OrganizationAdmin'),
    ]
)]

#[OA\Schema(
    schema: 'OrganizationAdmin',
    type: 'object',
    description: 'Dashboard admin user (`type` = admin). `blocked` / `blocked_at` reflect Laravel soft delete.',
    properties: [
        new OA\Property(property: 'id', type: 'integer', example: 1),
        new OA\Property(property: 'name', type: 'string', example: 'Finance Admin'),
        new OA\Property(property: 'email', type: 'string', format: 'email'),
        new OA\Property(property: 'phone', type: 'string', example: '+201234567891'),
        new OA\Property(property: 'type', type: 'string', example: 'admin', enum: ['admin']),
        new OA\Property(property: 'organization_id', type: 'integer', nullable: true, example: 1),
        new OA\Property(property: 'blocked', type: 'boolean', description: 'True when soft-deleted (حظر)'),
        new OA\Property(property: 'blocked_at', type: 'string', format: 'date-time', nullable: true),
        new OA\Property(property: 'roles', type: 'array', items: new OA\Items(type: 'object'), description: 'Assigned roles when relation is loaded'),
        new OA\Property(property: 'created_at', type: 'string', format: 'date-time'),
        new OA\Property(property: 'updated_at', type: 'string', format: 'date-time'),
    ]
)]

#[OA\Schema(
    schema: 'UpdateOrganizationRequest',
    type: 'object',
    description: 'Request body for updating an organization. All fields optional. File requirements follow same rules as Store: company/factory/establishment need commercial_register+tax_card (required if not already present); contractor needs id_card_image+utility_receipt (required if not already present).',
    properties: [
        new OA\Property(property: 'name', type: 'string', nullable: true, maxLength: 255),
        new OA\Property(property: 'phone', type: 'string', nullable: true, minLength: 10, maxLength: 20),
        new OA\Property(property: 'email', type: 'string', nullable: true, format: 'email'),
        new OA\Property(property: 'password', type: 'string', nullable: true, format: 'password', minLength: 8),
        new OA\Property(property: 'password_confirmation', type: 'string', nullable: true, format: 'password'),
        new OA\Property(property: 'id_card_image', type: 'string', format: 'binary', nullable: true, description: 'Required when type=contractor and org has none'),
        new OA\Property(property: 'utility_receipt', type: 'string', format: 'binary', nullable: true),
        new OA\Property(property: 'commercial_register', type: 'string', format: 'binary', nullable: true, description: 'Required when type=company|factory|establishment and org has none'),
        new OA\Property(property: 'tax_card', type: 'string', format: 'binary', nullable: true),
        new OA\Property(property: 'address', type: 'string', nullable: true, maxLength: 500),
        new OA\Property(property: 'governorate_id', type: 'integer', nullable: true),
        new OA\Property(property: 'type', type: 'string', nullable: true, enum: ['company', 'contractor', 'factory', 'owner', 'establishment', 'warehouse', 'agent']),
        new OA\Property(property: 'status', type: 'string', nullable: true, enum: ['active', 'inactive']),
    ]
)]
class SwaggerSchemas
{
    // This class only exists to hold OpenAPI schema annotations
    // The schemas are automatically discovered by l5-swagger
}
