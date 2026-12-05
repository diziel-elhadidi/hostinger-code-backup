<?php

$file = 'app/Http/Controllers/Vehicle/VehicleController.php';
$content = file_get_contents($file);

// Define the new properties section for head and trailer
$newProperties = <<<'PROPERTIES'
                properties: [
                    new OA\Property(
                        property: 'head',
                        type: 'object',
                        required: ['driver_id', 'make', 'model', 'year', 'license_plate', 'vehicle_type_id', 'engine_number', 'chassis_number', 'number_of_axles', 'max_load', 'length'],
                        description: 'Head vehicle data (required for heavy transport)',
                        properties: [
                            new OA\Property(property: 'driver_id', type: 'integer', example: 1, description: 'ID of the driver who owns this vehicle. Must match authenticated driver or require SuperAdmin access.'),
                            new OA\Property(property: 'make', type: 'string', example: 'Mercedes-Benz', description: 'Vehicle manufacturer/brand'),
                            new OA\Property(property: 'model', type: 'string', example: 'Actros', description: 'Vehicle model name'),
                            new OA\Property(property: 'year', type: 'integer', example: 2023, description: 'Manufacturing year of the vehicle', minimum: 1900, maximum: 2100),
                            new OA\Property(property: 'color', type: 'string', nullable: true, example: 'White', description: 'Vehicle color'),
                            new OA\Property(property: 'license_plate', type: 'string', example: 'ABC-1234', description: 'License plate number (unique per driver)'),
                            new OA\Property(property: 'vin', type: 'string', nullable: true, example: 'WDB9066331F123456', description: 'Vehicle Identification Number (VIN)'),
                            new OA\Property(property: 'chassis_number', type: 'string', example: 'CH123456789', description: 'Chassis number (required for head)'),
                            new OA\Property(property: 'engine_number', type: 'string', example: 'ENG123456789', description: 'Engine number (required for head)'),
                            new OA\Property(property: 'vehicle_type_id', type: 'integer', example: 1, description: 'Vehicle type ID'),
                            new OA\Property(property: 'part_type', type: 'string', nullable: true, enum: ['head'], example: 'head', description: 'Vehicle part type: head (auto-set if not provided)'),
                            new OA\Property(property: 'fuel_type', type: 'string', nullable: true, example: 'Diesel', description: 'Type of fuel the vehicle uses'),
                            new OA\Property(property: 'transmission', type: 'string', nullable: true, enum: ['automatic', 'manual', 'cvt'], example: 'automatic', description: 'Transmission type'),
                            new OA\Property(property: 'doors', type: 'integer', nullable: true, example: 4, description: 'Number of doors', minimum: 2, maximum: 6),
                            new OA\Property(property: 'seats', type: 'integer', nullable: true, example: 5, description: 'Number of passenger seats', minimum: 2, maximum: 20),
                            new OA\Property(property: 'number_of_axles', type: 'integer', example: 3, description: 'Number of axles (required for head)', minimum: 2, maximum: 10),
                            new OA\Property(property: 'max_load', type: 'number', format: 'float', example: 25000.00, description: 'Maximum load capacity in kg (required for head)', minimum: 0, maximum: 999999.99),
                            new OA\Property(property: 'length', type: 'number', format: 'float', example: 6.5, description: 'Length in meters (required for head)', minimum: 0, maximum: 9999.99),
                            new OA\Property(property: 'is_primary', type: 'boolean', nullable: true, example: true, description: 'Set as primary vehicle. If true, automatically sets all other vehicles for this driver to non-primary.'),
                            new OA\Property(property: 'status', type: 'string', nullable: true, enum: ['active', 'inactive', 'maintenance', 'suspended'], example: 'active', description: 'Vehicle status. Defaults to active if not specified.'),
                            new OA\Property(property: 'registration_number', type: 'string', nullable: true, description: 'Vehicle registration number'),
                            new OA\Property(property: 'registration_expiry', type: 'string', format: 'date', nullable: true, description: 'Registration expiration date (YYYY-MM-DD)'),
                            new OA\Property(property: 'registration_state', type: 'string', nullable: true, description: 'Registration state/province'),
                            new OA\Property(property: 'insurance_provider', type: 'string', nullable: true, description: 'Insurance company name'),
                            new OA\Property(property: 'insurance_policy_number', type: 'string', nullable: true, description: 'Insurance policy number'),
                            new OA\Property(property: 'insurance_expiry', type: 'string', format: 'date', nullable: true, description: 'Insurance expiration date (YYYY-MM-DD)'),
                            new OA\Property(property: 'inspection_date', type: 'string', format: 'date', nullable: true, description: 'Inspection date (YYYY-MM-DD)'),
                            new OA\Property(property: 'inspection_expiry', type: 'string', format: 'date', nullable: true, description: 'Inspection expiration date (YYYY-MM-DD)'),
                            new OA\Property(property: 'inspection_certificate', type: 'string', nullable: true, description: 'Inspection certificate URL'),
                            new OA\Property(property: 'mileage', type: 'integer', nullable: true, example: 50000, description: 'Current vehicle mileage in kilometers', minimum: 0),
                            new OA\Property(property: 'condition_rating', type: 'number', format: 'float', nullable: true, example: 4.5, description: 'Vehicle condition rating (0-5)', minimum: 0, maximum: 5),
                            new OA\Property(property: 'last_maintenance_date', type: 'string', format: 'date', nullable: true, description: 'Last maintenance date (YYYY-MM-DD)'),
                            new OA\Property(property: 'next_maintenance_due', type: 'string', format: 'date', nullable: true, description: 'Next maintenance due date (YYYY-MM-DD)'),
                            new OA\Property(
                                property: 'photos',
                                type: 'object',
                                required: ['license_front', 'license_back'],
                                description: 'Vehicle photos structure (required for head)',
                                properties: [
                                    new OA\Property(property: 'license_front', type: 'string', example: 'https://example.com/license-front.jpg', description: 'Front license photo URL (required for head)'),
                                    new OA\Property(property: 'license_back', type: 'string', example: 'https://example.com/license-back.jpg', description: 'Back license photo URL (required for head)'),
                                    new OA\Property(property: 'four_sides', type: 'array', nullable: true, items: new OA\Items(type: 'string', example: 'https://example.com/front.jpg'), description: 'Array of four side photos (optional)'),
                                ]
                            ),
                            new OA\Property(property: 'features', type: 'array', nullable: true, items: new OA\Items(type: 'string', example: 'GPS Navigation'), description: 'Array of vehicle features/amenities'),
                            new OA\Property(property: 'notes', type: 'string', nullable: true, description: 'Additional notes about the vehicle', maxLength: 1000),
                        ]
                    ),
                    new OA\Property(
                        property: 'trailer',
                        type: 'object',
                        required: ['driver_id', 'make', 'model', 'year', 'license_plate', 'vehicle_type_id', 'chassis_number', 'number_of_axles', 'max_load', 'length'],
                        description: 'Trailer vehicle data (required for heavy transport). Note: head_id will be set automatically after head creation.',
                        properties: [
                            new OA\Property(property: 'driver_id', type: 'integer', example: 1, description: 'ID of the driver who owns this vehicle. Must match head driver_id and authenticated driver.'),
                            new OA\Property(property: 'make', type: 'string', example: 'Schmitz', description: 'Vehicle manufacturer/brand'),
                            new OA\Property(property: 'model', type: 'string', example: 'Cargobull', description: 'Vehicle model name'),
                            new OA\Property(property: 'year', type: 'integer', example: 2023, description: 'Manufacturing year of the vehicle', minimum: 1900, maximum: 2100),
                            new OA\Property(property: 'color', type: 'string', nullable: true, example: 'White', description: 'Vehicle color'),
                            new OA\Property(property: 'license_plate', type: 'string', example: 'XYZ-5678', description: 'License plate number (unique per driver)'),
                            new OA\Property(property: 'chassis_number', type: 'string', example: 'CH987654321', description: 'Chassis number (required for trailer)'),
                            new OA\Property(property: 'vehicle_type_id', type: 'integer', example: 2, description: 'Vehicle type ID'),
                            new OA\Property(property: 'part_type', type: 'string', nullable: true, enum: ['trailer'], example: 'trailer', description: 'Vehicle part type: trailer (auto-set if not provided). Note: engine_number is prohibited for trailers.'),
                            new OA\Property(property: 'number_of_axles', type: 'integer', example: 4, description: 'Number of axles (required for trailer)', minimum: 2, maximum: 10),
                            new OA\Property(property: 'max_load', type: 'number', format: 'float', example: 30000.00, description: 'Maximum load capacity in kg (required for trailer)', minimum: 0, maximum: 999999.99),
                            new OA\Property(property: 'length', type: 'number', format: 'float', example: 13.6, description: 'Length in meters (required for trailer)', minimum: 0, maximum: 9999.99),
                            new OA\Property(property: 'is_primary', type: 'boolean', nullable: true, example: false, description: 'Set as primary vehicle'),
                            new OA\Property(property: 'status', type: 'string', nullable: true, enum: ['active', 'inactive', 'maintenance', 'suspended'], example: 'active', description: 'Vehicle status. Defaults to active if not specified.'),
                            new OA\Property(property: 'registration_number', type: 'string', nullable: true, description: 'Vehicle registration number'),
                            new OA\Property(property: 'registration_expiry', type: 'string', format: 'date', nullable: true, description: 'Registration expiration date (YYYY-MM-DD)'),
                            new OA\Property(property: 'registration_state', type: 'string', nullable: true, description: 'Registration state/province'),
                            new OA\Property(property: 'insurance_provider', type: 'string', nullable: true, description: 'Insurance company name'),
                            new OA\Property(property: 'insurance_policy_number', type: 'string', nullable: true, description: 'Insurance policy number'),
                            new OA\Property(property: 'insurance_expiry', type: 'string', format: 'date', nullable: true, description: 'Insurance expiration date (YYYY-MM-DD)'),
                            new OA\Property(property: 'inspection_date', type: 'string', format: 'date', nullable: true, description: 'Inspection date (YYYY-MM-DD)'),
                            new OA\Property(property: 'inspection_expiry', type: 'string', format: 'date', nullable: true, description: 'Inspection expiration date (YYYY-MM-DD)'),
                            new OA\Property(property: 'inspection_certificate', type: 'string', nullable: true, description: 'Inspection certificate URL'),
                            new OA\Property(property: 'mileage', type: 'integer', nullable: true, example: 50000, description: 'Current vehicle mileage in kilometers', minimum: 0),
                            new OA\Property(property: 'condition_rating', type: 'number', format: 'float', nullable: true, example: 4.5, description: 'Vehicle condition rating (0-5)', minimum: 0, maximum: 5),
                            new OA\Property(property: 'last_maintenance_date', type: 'string', format: 'date', nullable: true, description: 'Last maintenance date (YYYY-MM-DD)'),
                            new OA\Property(property: 'next_maintenance_due', type: 'string', format: 'date', nullable: true, description: 'Next maintenance due date (YYYY-MM-DD)'),
                            new OA\Property(
                                property: 'photos',
                                type: 'object',
                                required: ['license_front', 'license_back'],
                                description: 'Vehicle photos structure (required for trailer)',
                                properties: [
                                    new OA\Property(property: 'license_front', type: 'string', example: 'https://example.com/license-front.jpg', description: 'Front license photo URL (required for trailer)'),
                                    new OA\Property(property: 'license_back', type: 'string', example: 'https://example.com/license-back.jpg', description: 'Back license photo URL (required for trailer)'),
                                    new OA\Property(property: 'four_sides', type: 'array', nullable: true, items: new OA\Items(type: 'string', example: 'https://example.com/front.jpg'), description: 'Array of four side photos (optional)'),
                                ]
                            ),
                            new OA\Property(property: 'features', type: 'array', nullable: true, items: new OA\Items(type: 'string', example: 'GPS Tracker'), description: 'Array of vehicle features/amenities'),
                            new OA\Property(property: 'notes', type: 'string', nullable: true, description: 'Additional notes about the vehicle', maxLength: 1000),
                        ]
                    ),
                ]
PROPERTIES;

// Find and replace the old properties section
// We need to find from "properties: [" to the closing "]"
$pattern = '/properties:\s*\[(.*?)\]\s*\)\s*\)\s*,/s';
preg_match($pattern, $content, $matches, PREG_OFFSET_CAPTURE);

if (isset($matches[0])) {
    $oldProperties = $matches[0][0];
    $replacement = $newProperties . "\n            )\n        ),";
    $content = str_replace($oldProperties, $replacement, $content);
    echo "✓ Updated properties section\n";
} else {
    echo "✗ Could not find properties section to replace\n";
    exit(1);
}

// Update response description and structure
$oldResponse = "description: 'Vehicle created successfully. Returns the created vehicle with all relationships loaded (driver, verifier, creator, updater).',";
$newResponse = "description: 'Vehicles created successfully. Returns both created head and trailer vehicles with all relationships loaded (driver, verifier, creator, updater).',";
$content = str_replace($oldResponse, $newResponse, $content);
echo "✓ Updated response description\n";

// Update response data structure
$oldResponseData = <<<'OLDRESPONSE'
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Vehicle created successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Vehicle'),
                    ]
OLDRESPONSE;

$newResponseData = <<<'NEWRESPONSE'
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Vehicles created successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'head', ref: '#/components/schemas/Vehicle'),
                                new OA\Property(property: 'trailer', ref: '#/components/schemas/Vehicle'),
                            ]
                        ),
                    ]
NEWRESPONSE;

$content = str_replace($oldResponseData, $newResponseData, $content);
echo "✓ Updated response data structure\n";

// Save the file
file_put_contents($file, $content);
echo "✓ File saved successfully!\n";
echo "\nSwagger documentation has been updated to match the actual API code.\n";


