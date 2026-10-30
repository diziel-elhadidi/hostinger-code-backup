<?php

namespace App\Http\Controllers\Vehicle;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Vehicle\StoreVehicleRequest;
use App\Http\Requests\Vehicle\UpdateVehicleRequest;
use App\Http\Requests\Vehicle\VerifyVehicleRequest;
use App\Http\Resources\Vehicle\VehicleCollection;
use App\Http\Resources\Vehicle\VehicleResource;
use App\Http\Resources\Vehicle\CompositeVehicleResource;
use App\Models\Driver;
use App\Models\Vehicle;
use App\Services\Vehicle\VehicleService;
use App\Traits\ChecksDriverOwnership;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use OpenApi\Attributes as OA;

/**
 * Controller for managing vehicles.
 *
 * Handles CRUD operations for vehicles. Drivers can manage their own vehicles,
 * while super admins can manage all vehicles.
 */
class VehicleController extends Controller
{
    use ChecksDriverOwnership;

    public function __construct(
        private readonly VehicleService $vehicleService
    ) {}

    #[OA\Get(
        path: '/vehicles',
        summary: 'Get all vehicles',
        description: 'Retrieve a paginated list of all vehicles in the system. Results are ordered by creation date (latest first). Eager loads relationships including driver user information, verifier, creator, and updater. Supports pagination with configurable page size. All authenticated users can access this endpoint.',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'page',
                in: 'query',
                description: 'Page number for pagination (default: 1)',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1, minimum: 1)
            ),
            new OA\Parameter(
                name: 'per_page',
                in: 'query',
                description: 'Number of items per page (default: 15)',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 15, minimum: 1, maximum: 100)
            ),
            new OA\Parameter(
                name: 'driver_id',
                in: 'query',
                description: 'Filter vehicles by driver ID',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'status',
                in: 'query',
                description: 'Filter vehicles by status',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['active', 'inactive', 'maintenance', 'suspended'], example: 'active')
            ),
            new OA\Parameter(
                name: 'verification_status',
                in: 'query',
                description: 'Filter vehicles by verification status',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['pending', 'verified', 'rejected'], example: 'verified')
            ),
            new OA\Parameter(
                name: 'vehicle_type_id',
                in: 'query',
                description: 'Filter vehicles by vehicle type ID',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'part_type',
                in: 'query',
                description: 'Filter vehicles by part type: regular, head, or trailer',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['regular', 'head', 'trailer'], example: 'head')
            ),
            new OA\Parameter(
                name: 'make',
                in: 'query',
                description: 'Filter vehicles by make (partial match)',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'Toyota')
            ),
            new OA\Parameter(
                name: 'model',
                in: 'query',
                description: 'Filter vehicles by model (partial match)',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'Camry')
            ),
            new OA\Parameter(
                name: 'license_plate',
                in: 'query',
                description: 'Filter vehicles by license plate (partial match)',
                required: false,
                schema: new OA\Schema(type: 'string', example: 'ABC-1234')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Vehicles retrieved successfully. Returns paginated collection with vehicle data including driver, verifier, creator, and updater relationships.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Vehicles retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            description: 'Paginated response containing vehicles array and pagination metadata',
                            properties: [
                                new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/Vehicle')),
                                new OA\Property(property: 'current_page', type: 'integer', example: 1),
                                new OA\Property(property: 'per_page', type: 'integer', example: 15),
                                new OA\Property(property: 'total', type: 'integer', example: 50),
                                new OA\Property(property: 'last_page', type: 'integer', example: 4),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
        ]
    )]
    public function index(): JsonResponse
    {
        $perPage = request()->get('limit', request()->get('per_page', 15));
        $user = request()->user();
        $organizationId = $user?->organizationScopeId();

        $vehicles = $this->vehicleService->getAll(
            perPage: (int) $perPage,
            organizationId: $organizationId
        );

        return ApiResponse::success(new VehicleCollection($vehicles), 'messages.vehicles_retrieved_successfully');
    }

    /**
     * Get a single composite vehicle (head+trailer as single unit).
     * This endpoint shows a single vehicle as a merged head+trailer unit.
     */
    #[OA\Get(
        path: '/vehicles/composite/{vehicle}',
        summary: 'Get single composite vehicle (head+trailer merged)',
        description: 'Retrieve a single vehicle as a composite unit (head+trailer merged). Only works with head vehicles that have trailers.',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'vehicle',
                in: 'path',
                required: true,
                description: 'Head Vehicle ID (must be a head vehicle)',
                schema: new OA\Schema(type: 'integer', example: 47)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Composite vehicle retrieved successfully. Returns the same format as when creating a vehicle (head + trailer as separate objects).',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Vehicle retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            description: 'Head and trailer vehicle data (same format as creation)',
                            properties: [
                                new OA\Property(property: 'head', ref: '#/components/schemas/Vehicle'),
                                new OA\Property(property: 'trailer', ref: '#/components/schemas/Vehicle'),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 400, description: 'Vehicle is not a head or has no trailer'),
            new OA\Response(response: 404, description: 'Vehicle not found'),
        ]
    )]
    public function showComposite(Vehicle $vehicle): JsonResponse
    {
        // Check authorization
        $response = $this->authorizeDriverAccess($vehicle->driver);
        if ($response) {
            return $response;
        }

        // Verify that this is a head vehicle
        if (!$vehicle->isHead()) {
            return ApiResponse::error(__('messages.vehicle_not_head'), 400);
        }

        // Verify that it has a trailer
        if ($vehicle->trailers()->count() === 0) {
            return ApiResponse::error(__('messages.head_has_no_trailer'), 400);
        }

        // Load relationships for head vehicle
        $vehicle->load(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater', 'trailers']);
        
        // Get the first trailer (assuming one trailer per head for composite vehicles)
        $trailer = $vehicle->trailers->first();
        
        if (!$trailer) {
            return ApiResponse::error(__('messages.head_has_no_trailer'), 400);
        }
        
        // Load relationships for trailer
        $trailer->load(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater']);

        // Return the same format as when creating a vehicle (head + trailer)
        return ApiResponse::success([
            'head' => new VehicleResource($vehicle),
            'trailer' => new VehicleResource($trailer),
        ], 'messages.vehicle_retrieved_successfully');
    }

    /**
     * Get vehicles grouped by composite units (head+trailer as single entries).
     * This endpoint is optimized for frontend display where head+trailer should appear as one vehicle.
     */
    #[OA\Get(
        path: '/vehicles/composite',
        summary: 'Get vehicles as composite units (head+trailer grouped)',
        description: 'Retrieve vehicles grouped by composite units. Head+trailer combinations appear as single entries, regular vehicles appear normally. This endpoint is optimized for frontend display to avoid showing duplicate vehicle entries.',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar)',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(name: 'page', in: 'query', required: false, schema: new OA\Schema(type: 'integer', example: 1)),
            new OA\Parameter(name: 'per_page', in: 'query', required: false, schema: new OA\Schema(type: 'integer', example: 15)),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Composite vehicles retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Vehicles retrieved successfully'),
                        new OA\Property(property: 'data', type: 'object', description: 'Paginated collection with head+trailer as single units'),
                    ]
                )
            ),
        ]
    )]
    public function indexComposite(): JsonResponse
    {
        $perPage = request()->get('limit', request()->get('per_page', 15));
        $user = request()->user();
        $organizationId = $user?->organizationScopeId();

        $vehicles = $this->vehicleService->getCompositeUnits(
            perPage: (int) $perPage,
            organizationId: $organizationId
        );

        return ApiResponse::success(new VehicleCollection($vehicles), 'messages.vehicles_retrieved_successfully');
    }

    #[OA\Get(
        path: '/drivers/{driver}/vehicles',
        summary: 'Get all vehicles for a driver',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'driver',
                in: 'path',
                required: true,
                description: 'Driver ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'page',
                in: 'query',
                description: 'Page number',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'per_page',
                in: 'query',
                description: 'Items per page',
                required: false,
                schema: new OA\Schema(type: 'integer', example: 15)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Vehicles retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Vehicles retrieved successfully'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Driver not found'),
        ]
    )]
    public function indexByDriver(Driver $driver): JsonResponse
    {
        // Get all head vehicles for the driver with their trailers
        // Only head vehicles are returned (trailers are included as relationships)
        $headVehicles = Vehicle::where('driver_id', $driver->id)
            ->where('part_type', \App\Enums\Vehicle\PartType::Head->value)
            ->with([
                'driver.user',
                'vehicleType',
                'verifier',
                'creator',
                'updater',
                'trailers' => function($query) {
                    $query->with(['driver.user', 'vehicleType', 'verifier', 'creator', 'updater']);
                }
            ])
            ->get();

        // Format all vehicles as composite (head + trailer)
        $formattedVehicles = $headVehicles->map(function ($vehicle) {
            return new CompositeVehicleResource($vehicle);
        });

        return ApiResponse::success($formattedVehicles->values()->all(), 'messages.vehicles_retrieved_successfully');
    }

    #[OA\Post(
        path: '/vehicles',
        summary: 'Create a new vehicle',
        description: 'Create a new vehicle for a driver. Supports regular vehicles, heavy transport heads, and trailers. For heavy transport with head+trailer: provide vehicle-level fields (driver_id, color, make, vehicle_type_id) at root level, then provide head and trailer objects with their specific data. Vehicle-level fields apply to the entire vehicle combination. The operation is performed within a database transaction. If is_primary is set to true, all other vehicles for the same driver will automatically be set to non-primary. The driver vehicle types cache is cleared after creation. The created_by field is automatically set to the authenticated user\'s ID. Drivers can only create vehicles for themselves (authorization checked in FormRequest).',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['driver_id', 'make', 'model', 'year', 'license_plate', 'vehicle_type_id'],
                properties: [
                    new OA\Property(property: 'driver_id', type: 'integer', example: 1, description: 'ID of the driver who owns this vehicle (required at vehicle level for head+trailer format). Must match authenticated driver or require SuperAdmin access.'),
                    new OA\Property(property: 'color', type: 'string', nullable: true, example: 'Blue', description: 'Vehicle color (at vehicle level for head+trailer format)'),
                    new OA\Property(property: 'make', type: 'string', example: 'Toyota', description: 'Vehicle manufacturer/brand (required at vehicle level for head+trailer format)'),
                    new OA\Property(property: 'vehicle_type_id', type: 'integer', example: 5, description: 'Vehicle type ID (required at vehicle level for head+trailer format)'),
                    new OA\Property(property: 'model', type: 'string', example: 'Camry', description: 'Vehicle model name'),
                    new OA\Property(property: 'year', type: 'integer', example: 2020, description: 'Manufacturing year of the vehicle', minimum: 1900, maximum: 2100),
                    new OA\Property(property: 'license_plate', type: 'string', example: 'ABC-1234', description: 'License plate number (unique per driver)'),
                    new OA\Property(property: 'vin', type: 'string', nullable: true, example: '1HGBH41JXMN109186', description: 'Vehicle Identification Number (VIN)'),
                    new OA\Property(property: 'chassis_number', type: 'string', nullable: true, example: 'CH123456789', description: 'Chassis number (required for head and trailer)'),
                    new OA\Property(property: 'engine_number', type: 'string', nullable: true, example: 'ENG987654321', description: 'Engine number (required for head, prohibited for trailer)'),
                    new OA\Property(property: 'part_type', type: 'string', nullable: true, enum: ['regular', 'head', 'trailer'], example: 'regular', description: 'Vehicle part type: regular (default), head (for heavy transport), or trailer'),
                    new OA\Property(property: 'head_id', type: 'integer', nullable: true, example: 123, description: 'ID of the head vehicle (required for trailers, must be a head vehicle belonging to the same driver)'),
                    new OA\Property(property: 'head', type: 'object', nullable: true, description: 'Head vehicle data (راس) - Required for head+trailer format. Vehicle-level fields (driver_id, color, make, vehicle_type_id) should be at root level, not inside head object.', properties: [
                        new OA\Property(property: 'model', type: 'string', example: 'Actros', description: 'Head vehicle model'),
                        new OA\Property(property: 'year', type: 'integer', example: 2024, description: 'Head vehicle manufacturing year'),
                        new OA\Property(property: 'license_plate', type: 'string', example: 'ABC-1234', description: 'Head vehicle license plate (unique)'),
                        new OA\Property(property: 'vin', type: 'string', nullable: true, example: '1HGBH41JXMN109186', description: 'Head vehicle VIN'),
                        new OA\Property(property: 'chassis_number', type: 'string', example: 'CH123456789', description: 'Head vehicle chassis number (required)'),
                        new OA\Property(property: 'engine_number', type: 'string', example: 'ENG987654321', description: 'Head vehicle engine number (required)'),
                        new OA\Property(property: 'number_of_axles', type: 'integer', example: 3, description: 'Head vehicle number of axles (required)', minimum: 2, maximum: 10),
                        new OA\Property(property: 'max_load', type: 'number', format: 'float', example: 25.5, description: 'Head vehicle max load capacity in tons (required)', minimum: 0),
                        new OA\Property(property: 'length', type: 'number', format: 'float', example: 6.5, description: 'Head vehicle length in meters (required)', minimum: 0),
                        new OA\Property(property: 'photos', type: 'object', description: 'Head vehicle photos (required)', properties: [
                            new OA\Property(property: 'license_front', type: 'string', example: 'https://example.com/front.jpg', description: 'Front license photo URL (required)'),
                            new OA\Property(property: 'license_back', type: 'string', example: 'https://example.com/back.jpg', description: 'Back license photo URL (required)'),
                            new OA\Property(property: 'four_sides', type: 'array', nullable: true, items: new OA\Items(type: 'string', example: 'https://example.com/side.jpg'), description: 'Four side photos (optional)'),
                        ]),
                    ]),
                    new OA\Property(property: 'trailer', type: 'object', nullable: true, description: 'Trailer vehicle data (مقطوره) - Required for head+trailer format. Vehicle-level fields (driver_id, color, make, vehicle_type_id) should be at root level, not inside trailer object.', properties: [
                        new OA\Property(property: 'model', type: 'string', example: 'Cargobull', description: 'Trailer vehicle model'),
                        new OA\Property(property: 'year', type: 'integer', example: 2024, description: 'Trailer vehicle manufacturing year'),
                        new OA\Property(property: 'license_plate', type: 'string', example: 'XYZ-5678', description: 'Trailer vehicle license plate (unique)'),
                        new OA\Property(property: 'vin', type: 'string', nullable: true, example: '1HGBH41JXMN109187', description: 'Trailer vehicle VIN'),
                        new OA\Property(property: 'chassis_number', type: 'string', example: 'CH987654321', description: 'Trailer vehicle chassis number (required)'),
                        new OA\Property(property: 'number_of_axles', type: 'integer', example: 3, description: 'Trailer vehicle number of axles (required)', minimum: 2, maximum: 10),
                        new OA\Property(property: 'max_load', type: 'number', format: 'float', example: 30.0, description: 'Trailer vehicle max load capacity in tons (required)', minimum: 0),
                        new OA\Property(property: 'length', type: 'number', format: 'float', example: 13.5, description: 'Trailer vehicle length in meters (required)', minimum: 0),
                        new OA\Property(property: 'photos', type: 'object', description: 'Trailer vehicle photos (required)', properties: [
                            new OA\Property(property: 'license_front', type: 'string', example: 'https://example.com/front.jpg', description: 'Front license photo URL (required)'),
                            new OA\Property(property: 'license_back', type: 'string', example: 'https://example.com/back.jpg', description: 'Back license photo URL (required)'),
                            new OA\Property(property: 'four_sides', type: 'array', nullable: true, items: new OA\Items(type: 'string', example: 'https://example.com/side.jpg'), description: 'Four side photos (optional)'),
                        ]),
                    ]),
                    new OA\Property(property: 'fuel_type', type: 'string', nullable: true, example: 'gasoline', description: 'Type of fuel the vehicle uses'),
                    new OA\Property(property: 'transmission', type: 'string', nullable: true, enum: ['automatic', 'manual', 'cvt'], example: 'automatic', description: 'Transmission type'),
                    new OA\Property(property: 'doors', type: 'integer', nullable: true, example: 4, description: 'Number of doors', minimum: 2, maximum: 6),
                    new OA\Property(property: 'seats', type: 'integer', nullable: true, example: 5, description: 'Number of passenger seats', minimum: 2, maximum: 20),
                    new OA\Property(property: 'number_of_axles', type: 'integer', nullable: true, example: 3, description: 'Number of axles (required for head and trailer)', minimum: 2, maximum: 10),
                    new OA\Property(property: 'max_load', type: 'number', format: 'float', nullable: true, example: 25.5, description: 'Maximum load capacity in tons (required for head and trailer)', minimum: 0, maximum: 999999.99),
                    new OA\Property(property: 'length', type: 'number', format: 'float', nullable: true, example: 6.5, description: 'Length in meters (required for head and trailer)', minimum: 0, maximum: 9999.99),
                    new OA\Property(property: 'is_primary', type: 'boolean', nullable: true, example: false, description: 'Set as primary vehicle. If true, automatically sets all other vehicles for this driver to non-primary.'),
                    new OA\Property(property: 'status', type: 'string', nullable: true, enum: ['active', 'inactive', 'maintenance', 'suspended'], description: 'Vehicle status. Defaults to active if not specified.'),
                    new OA\Property(property: 'registration_number', type: 'string', nullable: true, description: 'Vehicle registration number'),
                    new OA\Property(property: 'registration_expiry', type: 'string', format: 'date', nullable: true, description: 'Registration expiration date (YYYY-MM-DD)'),
                    new OA\Property(property: 'insurance_provider', type: 'string', nullable: true, description: 'Insurance company name'),
                    new OA\Property(property: 'insurance_expiry', type: 'string', format: 'date', nullable: true, description: 'Insurance expiration date (YYYY-MM-DD)'),
                    new OA\Property(property: 'mileage', type: 'integer', nullable: true, example: 50000, description: 'Current vehicle mileage in kilometers', minimum: 0),
                    new OA\Property(
                        property: 'photos',
                        type: 'object',
                        nullable: true,
                        description: 'Vehicle photos structure (required for head and trailer)',
                        properties: [
                            new OA\Property(property: 'license_front', type: 'string', nullable: true, example: 'https://example.com/license-front.jpg', description: 'Front license photo URL (required for head and trailer)'),
                            new OA\Property(property: 'license_back', type: 'string', nullable: true, example: 'https://example.com/license-back.jpg', description: 'Back license photo URL (required for head and trailer)'),
                            new OA\Property(property: 'four_sides', type: 'array', nullable: true, items: new OA\Items(type: 'string', example: 'https://example.com/front.jpg'), description: 'Array of four side photos (optional)'),
                        ]
                    ),
                    new OA\Property(property: 'features', type: 'array', nullable: true, items: new OA\Items(type: 'string', example: 'GPS Navigation'), description: 'Array of vehicle features/amenities'),
                    new OA\Property(property: 'notes', type: 'string', nullable: true, description: 'Additional notes about the vehicle', maxLength: 1000),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Vehicle created successfully. Returns the created vehicle with all relationships loaded (driver, verifier, creator, updater).',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Vehicle created successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Vehicle'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Drivers can only create vehicles for themselves. SuperAdmins can create for any driver.'),
            new OA\Response(response: 422, description: 'Validation error - Check request body for required fields and valid formats'),
        ]
    )]
    public function store(StoreVehicleRequest $request): JsonResponse
    {
        $data = $request->validated();

        // Extract vehicle-level fields (apply to entire vehicle)
        $vehicleLevelFields = [
            'driver_id' => $data['driver_id'] ?? null,
            'color' => $data['color'] ?? null,
            'make' => $data['make'] ?? null,
            'vehicle_type_id' => $data['vehicle_type_id'] ?? null,
        ];

        $driverId = $data['driver_id'];

        // Extract head photos from request (only license_front and license_back)
        $headPhotos = [];
        $allData = $request->all();
        
        if (isset($allData['head']['photos'])) {
            $headPhotosData = $allData['head']['photos'];
            
            if (isset($headPhotosData['license_front']) && $headPhotosData['license_front'] instanceof \Illuminate\Http\UploadedFile) {
                $headPhotos['license_front'] = $headPhotosData['license_front'];
            }
            
            if (isset($headPhotosData['license_back']) && $headPhotosData['license_back'] instanceof \Illuminate\Http\UploadedFile) {
                $headPhotos['license_back'] = $headPhotosData['license_back'];
            }
        }

        // Extract trailer photos from request (only license_front and license_back)
        $trailerPhotos = [];
        
        if (isset($allData['trailer']['photos'])) {
            $trailerPhotosData = $allData['trailer']['photos'];
            
            if (isset($trailerPhotosData['license_front']) && $trailerPhotosData['license_front'] instanceof \Illuminate\Http\UploadedFile) {
                $trailerPhotos['license_front'] = $trailerPhotosData['license_front'];
            }
            
            if (isset($trailerPhotosData['license_back']) && $trailerPhotosData['license_back'] instanceof \Illuminate\Http\UploadedFile) {
                $trailerPhotos['license_back'] = $trailerPhotosData['license_back'];
            }
        }

        // Extract four_sides photos from vehicle level (apply to entire vehicle)
        $fourSidesPhotos = [];
        if (isset($allData['photos']['four_sides']) && is_array($allData['photos']['four_sides'])) {
            $fourSidesPhotos = array_filter($allData['photos']['four_sides'], function($file) {
                return $file instanceof \Illuminate\Http\UploadedFile;
            });
        }

        // Process head photos (license_front and license_back only)
        if (!empty($headPhotos)) {
            $processedHeadPhotos = $this->processVehiclePhotos($headPhotos, 'head', $driverId);
            $data['head']['photos'] = $processedHeadPhotos;
        }

        // Process trailer photos (license_front and license_back only)
        if (!empty($trailerPhotos)) {
            $processedTrailerPhotos = $this->processVehiclePhotos($trailerPhotos, 'trailer', $driverId);
            $data['trailer']['photos'] = $processedTrailerPhotos;
        }

        // Process four_sides photos (vehicle level - saved in head vehicle)
        if (!empty($fourSidesPhotos)) {
            $processedFourSides = $this->processFourSidesPhotos($fourSidesPhotos, 'head', $driverId);
            // Add four_sides to head vehicle photos
            if (!isset($data['head']['photos'])) {
                $data['head']['photos'] = [];
            }
            $data['head']['photos']['four_sides'] = $processedFourSides;
        }

        // Merge vehicle-level fields into head and trailer data
        $headData = array_merge($vehicleLevelFields, $data['head'] ?? []);
        $trailerData = array_merge($vehicleLevelFields, $data['trailer'] ?? []);

        $userId = $request->user()?->id;
        $result = $this->vehicleService->createHeadAndTrailer($headData, $trailerData, $userId);

        return ApiResponse::created([
            'head' => new VehicleResource($result['head']),
            'trailer' => new VehicleResource($result['trailer']),
        ], 'messages.vehicles_created_successfully');
    }
    #[OA\Get(
        path: '/vehicles/{vehicle}',
        summary: 'Get a specific vehicle',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'vehicle',
                in: 'path',
                required: true,
                description: 'Vehicle ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Vehicle retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Vehicle retrieved successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Vehicle'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Vehicle not found'),
        ]
    )]
    public function show(Vehicle $vehicle): JsonResponse
    {
        // Check authorization
        $response = $this->authorizeDriverAccess($vehicle->driver);
        if ($response) {
            return $response;
        }

        $vehicle = $this->vehicleService->getById($vehicle->id);

        // Verify that this is a head vehicle
        if (!$vehicle->isHead()) {
            return ApiResponse::error(__('messages.vehicle_not_head'), 400);
        }

        // Verify that it has a trailer
        if ($vehicle->trailers->count() === 0) {
            return ApiResponse::error(__('messages.head_has_no_trailer'), 400);
        }

        // Return composite format (head + trailer)
        return ApiResponse::success(new CompositeVehicleResource($vehicle), 'messages.vehicle_retrieved_successfully');
    }

    #[OA\Put(
        path: '/vehicles/{vehicle}',
        summary: 'Update a vehicle',
        description: 'Update an existing vehicle. Supports regular vehicles, heavy transport heads, and trailers. For heads: engine_number can be updated (required). For trailers: head_id can be changed (must reference a head vehicle, engine_number is prohibited). Changing part_type between head/trailer/regular requires proper field validation. The operation is performed within a database transaction. If is_primary is set to true, all other vehicles for the same driver are automatically set to non-primary. If vehicle_type_id, status, verification_status, or part_type are changed, the driver vehicle types cache is cleared. The updated_by field is automatically set to the authenticated user\'s ID. Drivers can only update their own vehicles (authorization checked in FormRequest).',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'vehicle',
                in: 'path',
                required: true,
                description: 'Vehicle ID to update',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'make', type: 'string', example: 'Toyota', description: 'Vehicle manufacturer/brand'),
                    new OA\Property(property: 'model', type: 'string', example: 'Camry', description: 'Vehicle model name'),
                    new OA\Property(property: 'year', type: 'integer', example: 2020, description: 'Manufacturing year', minimum: 1900, maximum: 2100),
                    new OA\Property(property: 'color', type: 'string', nullable: true, description: 'Vehicle color'),
                    new OA\Property(property: 'license_plate', type: 'string', example: 'ABC-1234', description: 'License plate number'),
                    new OA\Property(property: 'vin', type: 'string', nullable: true, description: 'Vehicle Identification Number'),
                    new OA\Property(property: 'chassis_number', type: 'string', nullable: true, description: 'Chassis number (required for head and trailer)'),
                    new OA\Property(property: 'engine_number', type: 'string', nullable: true, description: 'Engine number (required for head, prohibited for trailer)'),
                    new OA\Property(property: 'vehicle_type_id', type: 'integer', nullable: true, description: 'Vehicle type ID. Changing this clears the driver vehicle types cache.'),
                    new OA\Property(property: 'part_type', type: 'string', nullable: true, enum: ['regular', 'head', 'trailer'], description: 'Vehicle part type: regular, head, or trailer'),
                    new OA\Property(property: 'head_id', type: 'integer', nullable: true, description: 'ID of the head vehicle (required for trailers, must be a head vehicle)'),
                    new OA\Property(property: 'fuel_type', type: 'string', nullable: true, description: 'Type of fuel'),
                    new OA\Property(property: 'transmission', type: 'string', nullable: true, enum: ['automatic', 'manual', 'cvt'], description: 'Transmission type'),
                    new OA\Property(property: 'doors', type: 'integer', nullable: true, minimum: 2, maximum: 6, description: 'Number of doors'),
                    new OA\Property(property: 'seats', type: 'integer', nullable: true, minimum: 2, maximum: 20, description: 'Number of passenger seats'),
                    new OA\Property(property: 'number_of_axles', type: 'integer', nullable: true, minimum: 2, maximum: 10, description: 'Number of axles (required for head and trailer)'),
                    new OA\Property(property: 'max_load', type: 'number', format: 'float', nullable: true, minimum: 0, maximum: 999999.99, description: 'Maximum load capacity in tons (required for head and trailer)'),
                    new OA\Property(property: 'length', type: 'number', format: 'float', nullable: true, minimum: 0, maximum: 9999.99, description: 'Length in meters (required for head and trailer)'),
                    new OA\Property(property: 'is_primary', type: 'boolean', nullable: true, description: 'Set as primary. If true, sets all other vehicles for this driver to non-primary.'),
                    new OA\Property(property: 'status', type: 'string', nullable: true, enum: ['active', 'inactive', 'maintenance', 'suspended'], description: 'Vehicle status. Changing this clears the driver vehicle types cache.'),
                    new OA\Property(property: 'registration_number', type: 'string', nullable: true, description: 'Registration number'),
                    new OA\Property(property: 'registration_expiry', type: 'string', format: 'date', nullable: true, description: 'Registration expiration date'),
                    new OA\Property(property: 'insurance_provider', type: 'string', nullable: true, description: 'Insurance company name'),
                    new OA\Property(property: 'insurance_expiry', type: 'string', format: 'date', nullable: true, description: 'Insurance expiration date'),
                    new OA\Property(property: 'mileage', type: 'integer', nullable: true, minimum: 0, description: 'Current mileage in kilometers'),
                    new OA\Property(
                        property: 'photos',
                        type: 'object',
                        nullable: true,
                        description: 'Vehicle photos structure (required for head and trailer)',
                        properties: [
                            new OA\Property(property: 'license_front', type: 'string', nullable: true, description: 'Front license photo URL (required for head and trailer)'),
                            new OA\Property(property: 'license_back', type: 'string', nullable: true, description: 'Back license photo URL (required for head and trailer)'),
                            new OA\Property(property: 'four_sides', type: 'array', nullable: true, items: new OA\Items(type: 'string'), description: 'Array of four side photos (optional)'),
                        ]
                    ),
                    new OA\Property(property: 'features', type: 'array', nullable: true, items: new OA\Items(type: 'string'), description: 'Array of vehicle features'),
                    new OA\Property(property: 'notes', type: 'string', nullable: true, maxLength: 1000, description: 'Additional notes'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Vehicle updated successfully. Returns the updated vehicle with all relationships loaded.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Vehicle updated successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Vehicle'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Drivers can only update their own vehicles. SuperAdmins can update any vehicle.'),
            new OA\Response(response: 404, description: 'Vehicle not found - The specified vehicle ID does not exist'),
            new OA\Response(response: 422, description: 'Validation error - Check request body for valid formats and constraints'),
        ]
    )]
    public function update(UpdateVehicleRequest $request, Vehicle $vehicle): JsonResponse
    {
        $data = $request->validated();

        // Set updated_by if user is authenticated
        if ($request->user()) {
            $data['updated_by'] = $request->user()->id;
        }

        $vehicle = $this->vehicleService->update($vehicle, $data);

        return ApiResponse::success(new VehicleResource($vehicle), 'messages.vehicle_updated_successfully');
    }

    /**
     * Update a head+trailer combination as a single composite unit.
     * This endpoint allows updating vehicle-level fields (make, color) that should be synchronized.
     */
    #[OA\Put(
        path: '/vehicles/composite/{vehicle}',
        summary: 'Update head+trailer combination as single unit',
        description: 'Update a head vehicle and its associated trailer as a composite unit. Vehicle-level fields (make, color, vehicle_type_id) are synchronized across both vehicles. Only works with head vehicles that have trailers.',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'vehicle',
                in: 'path',
                required: true,
                description: 'Head Vehicle ID (must be a head vehicle with trailer)',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'make', type: 'string', example: 'Mercedes-Benz', description: 'Vehicle manufacturer (applied to both head and trailer)'),
                    new OA\Property(property: 'color', type: 'string', example: 'White', description: 'Vehicle color (applied to both head and trailer)'),
                    new OA\Property(property: 'vehicle_type_id', type: 'integer', example: 5, description: 'Vehicle type (applied to both head and trailer)'),
                    new OA\Property(property: 'head', type: 'object', description: 'Head-specific updates', properties: [
                        new OA\Property(property: 'model', type: 'string', example: 'Actros', description: 'Head vehicle model'),
                        new OA\Property(property: 'year', type: 'integer', example: 2024, description: 'Head vehicle year'),
                        new OA\Property(property: 'license_plate', type: 'string', example: 'ABC-1234', description: 'Head vehicle license plate'),
                        new OA\Property(property: 'engine_number', type: 'string', example: 'ENG123', description: 'Head vehicle engine number'),
                        new OA\Property(property: 'max_load', type: 'number', example: 25.5, description: 'Head max load in tons'),
                    ]),
                    new OA\Property(property: 'trailer', type: 'object', description: 'Trailer-specific updates', properties: [
                        new OA\Property(property: 'model', type: 'string', example: 'Cargobull', description: 'Trailer vehicle model'),
                        new OA\Property(property: 'year', type: 'integer', example: 2024, description: 'Trailer vehicle year'),
                        new OA\Property(property: 'license_plate', type: 'string', example: 'XYZ-5678', description: 'Trailer vehicle license plate'),
                        new OA\Property(property: 'max_load', type: 'number', example: 30.0, description: 'Trailer max load in tons'),
                    ]),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Composite vehicle updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Composite vehicle updated successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'head', ref: '#/components/schemas/Vehicle'),
                                new OA\Property(property: 'trailer', ref: '#/components/schemas/Vehicle'),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 400, description: 'Vehicle is not a head or has no trailer'),
            new OA\Response(response: 403, description: 'Forbidden - Can only update own vehicles'),
            new OA\Response(response: 404, description: 'Vehicle not found'),
        ]
    )]
    public function updateComposite(UpdateVehicleRequest $request, Vehicle $vehicle): JsonResponse
    {
        // Verify that this is a head vehicle
        if (!$vehicle->isHead()) {
            return ApiResponse::error(__('messages.vehicle_not_head'), 400);
        }

        // Verify that it has a trailer
        if ($vehicle->trailers()->count() === 0) {
            return ApiResponse::error(__('messages.head_has_no_trailer'), 400);
        }

        $data = $request->validated();
        $userId = $request->user()?->id;

        // Extract head and trailer specific data
        // Handle multipart/form-data - Laravel doesn't parse it for PUT requests
        $allInput = $request->all();
        
        // For multipart/form-data PUT requests, parse manually
        if (empty($allInput) && $request->header("Content-Type") && strpos($request->header("Content-Type"), "multipart/form-data") !== false && $request->method() === "PUT") {
            
            // Read raw content
            $rawContent = $request->getContent();
            $boundary = null;
            
            // Extract boundary from Content-Type header
            if (preg_match('/boundary=(.+)$/i', $request->header("Content-Type"), $matches)) {
                $boundary = "--" . trim($matches[1]);
            }
            
            if ($boundary && !empty($rawContent)) {
                // Parse multipart data
                $parts = explode($boundary, $rawContent);
                $parsedData = [];
                
                foreach ($parts as $part) {
                    $part = trim($part);
                    if (empty($part) || $part === "--") continue;
                    
                    // Split headers and body
                    if (strpos($part, "\r\n\r\n") !== false) {
                        list($headers, $body) = explode("\r\n\r\n", $part, 2);
                    } elseif (strpos($part, "\n\n") !== false) {
                        list($headers, $body) = explode("\n\n", $part, 2);
                    } else {
                        continue;
                    }
                    
                    // Extract field name from Content-Disposition
                    if (preg_match('/name="([^"]+)"/', $headers, $nameMatches)) {
                        $fieldName = $nameMatches[1];
                        $value = trim($body);
                        
                        // Handle nested arrays (head[model])
                        if (preg_match('/^head\[(.+)\]$/', $fieldName, $headMatches)) {
                            $parsedData['head'][$headMatches[1]] = $value;
                        } elseif (preg_match('/^trailer\[(.+)\]$/', $fieldName, $trailerMatches)) {
                            $parsedData['trailer'][$trailerMatches[1]] = $value;
                        } else {
                            $parsedData[$fieldName] = $value;
                        }
                    }
                }
                
                $allInput = $parsedData;
            }
        }
        
        // Extract nested arrays manually if needed
        $headData = [];
        $trailerData = [];
        
        // Check if data is in nested format (head[model])
        foreach ($allInput as $key => $value) {
            if (strpos($key, 'head[') === 0) {
                // Extract field name from head[field]
                $fieldName = preg_replace('/^head\[(.*?)\]$/', '$1', $key);
                if ($fieldName !== $key) {
                    $headData[$fieldName] = $value;
                }
            } elseif (strpos($key, 'trailer[') === 0) {
                // Extract field name from trailer[field]
                $fieldName = preg_replace('/^trailer\[(.*?)\]$/', '$1', $key);
                if ($fieldName !== $key) {
                    $trailerData[$fieldName] = $value;
                }
            }
        }
        
        // Also check if Laravel already parsed it as nested array
        if (isset($allInput['head']) && is_array($allInput['head'])) {
            $headData = array_merge($headData, $allInput['head']);
        }
        if (isset($allInput['trailer']) && is_array($allInput['trailer'])) {
            $trailerData = array_merge($trailerData, $allInput['trailer']);
        }
        
        // Merge with validated data (validated takes precedence for security)
        if (isset($data['head']) && is_array($data['head'])) {
            $headData = array_merge($headData, $data['head']);
        }
        if (isset($data['trailer']) && is_array($data['trailer'])) {
            $trailerData = array_merge($trailerData, $data['trailer']);
        }
        
        // Ensure we have arrays
        $headData = is_array($headData) ? $headData : [];
        $trailerData = is_array($trailerData) ? $trailerData : [];

        
        // Debug raw input for multipart/form-data
        $rawContent = $request->getContent();
        

        // Add any vehicle-level fields to both head and trailer
        // Get from both validated data and parsed input (for multipart/form-data)
        $vehicleLevelFields = ['driver_id', 'make', 'color', 'vehicle_type_id', 'is_primary', 'status'];
        foreach ($vehicleLevelFields as $field) {
            // Check validated data first (has priority)
            if (isset($data[$field])) {
                $headData[$field] = $data[$field];
                $trailerData[$field] = $data[$field];
            }
            // Also check parsed input (for multipart/form-data PUT requests)
            elseif (isset($allInput[$field])) {
                $headData[$field] = $allInput[$field];
                $trailerData[$field] = $allInput[$field];
            }
        }

        
        $result = $this->vehicleService->updateHeadAndTrailer($vehicle->id, $headData, $trailerData, $userId);
        

        return ApiResponse::success([
            'head' => new VehicleResource($result['head']),
            'trailer' => $result['trailer'] ? new VehicleResource($result['trailer']) : null,
        ], 'messages.composite_vehicle_updated_successfully');
    }

    #[OA\Delete(
        path: '/vehicles/{vehicle}',
        summary: 'Delete a vehicle',
        description: 'Permanently delete a vehicle from the system. The operation is performed within a database transaction. After successful deletion, the driver vehicle types cache is cleared to ensure trip matching no longer includes this vehicle. Drivers can only delete their own vehicles (authorization checked in controller). This action cannot be undone.',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'vehicle',
                in: 'path',
                required: true,
                description: 'Vehicle ID to delete',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Vehicle deleted successfully. The vehicle and its associated data have been permanently removed from the system.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Vehicle deleted successfully'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Drivers can only delete their own vehicles. SuperAdmins can delete any vehicle.'),
            new OA\Response(response: 404, description: 'Vehicle not found - The specified vehicle ID does not exist'),
        ]
    )]
    public function destroy(Vehicle $vehicle): JsonResponse
    {
        // Check authorization
        $response = $this->authorizeDriverAccess($vehicle->driver);
        if ($response) {
            return $response;
        }

        $this->vehicleService->delete($vehicle);

        return ApiResponse::success(null, 'messages.vehicle_deleted_successfully');
    }

    /**
     * Delete a head+trailer combination as a single composite unit.
     * This ensures both head and trailer are deleted together.
     */
    #[OA\Delete(
        path: '/vehicles/composite/{vehicle}',
        summary: 'Delete head+trailer combination as single unit',
        description: 'Delete a head vehicle and its associated trailers as a composite unit. This ensures proper cleanup of head-trailer relationships.',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'vehicle',
                in: 'path',
                required: true,
                description: 'Head Vehicle ID (must be a head vehicle)',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Composite vehicle deleted successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Composite vehicle deleted successfully'),
                    ]
                )
            ),
            new OA\Response(response: 400, description: 'Vehicle is not a head vehicle'),
            new OA\Response(response: 403, description: 'Forbidden - Can only delete own vehicles'),
            new OA\Response(response: 404, description: 'Vehicle not found'),
        ]
    )]
    public function destroyComposite(Vehicle $vehicle): JsonResponse
    {
        // Check authorization
        $response = $this->authorizeDriverAccess($vehicle->driver);
        if ($response) {
            return $response;
        }

        // Verify that this is a head vehicle
        if (!$vehicle->isHead()) {
            return ApiResponse::error(__('messages.vehicle_not_head'), 400);
        }

        $this->vehicleService->deleteComposite($vehicle);

        return ApiResponse::success(null, 'messages.composite_vehicle_deleted_successfully');
    }

    #[OA\Post(
        path: '/vehicles/{vehicle}/verify',
        summary: 'Verify or reject a vehicle (SuperAdmin only)',
        description: 'Verify or reject a vehicle. This operation is performed within a database transaction. When verifying (action: "verify"), the vehicle status is set to "active" and verification_status to "verified". When rejecting (action: "reject" with notes), the vehicle status is set to "inactive" and verification_status to "rejected". The verification_date and verified_by fields are automatically set. The driver vehicle types cache is cleared after verification to ensure trip matching reflects the new verification status. Only SuperAdmins can perform this operation.',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'vehicle',
                in: 'path',
                required: true,
                description: 'Vehicle ID to verify or reject',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['action'],
                properties: [
                    new OA\Property(property: 'action', type: 'string', enum: ['verify', 'reject'], example: 'verify', description: 'Action to perform: "verify" to approve the vehicle, "reject" to reject it'),
                    new OA\Property(property: 'notes', type: 'string', nullable: true, example: 'Vehicle does not meet requirements', description: 'Rejection reason (required when action is "reject", optional when "verify"). If provided during verification, notes are cleared. If provided during rejection, stored as verification_notes.', maxLength: 1000),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Vehicle verification updated successfully. Returns updated vehicle with verification_status, status, verification_date, and verified_by fields updated. Message varies based on action (verify/reject).',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Vehicle verified successfully', description: 'Message indicating verification or rejection success'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Vehicle'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required. Only users with SuperAdmin role can verify/reject vehicles.'),
            new OA\Response(response: 404, description: 'Vehicle not found - The specified vehicle ID does not exist'),
            new OA\Response(response: 422, description: 'Validation error - Invalid action value or missing required fields'),
        ]
    )]
    public function verify(VerifyVehicleRequest $request, Vehicle $vehicle): JsonResponse
    {
        $verifiedBy = $request->user()->id;
        $action = $request->input('action');
        $notes = $request->input('notes');

        $rejectionReason = $action === 'reject' ? $notes : null;

        $vehicle = $this->vehicleService->verify($vehicle, $verifiedBy, $rejectionReason);

        $message = $action === 'reject'
            ? 'messages.vehicle_rejected_successfully'
            : 'messages.vehicle_verified_successfully';

        return ApiResponse::success(new VehicleResource($vehicle), $message);
    }

    #[OA\Post(
        path: '/vehicles/{vehicle}/set-primary',
        summary: 'Set vehicle as primary',
        description: 'Set a vehicle as the primary vehicle for its driver. This operation is performed within a database transaction. When a vehicle is set as primary, all other vehicles belonging to the same driver are automatically set to non-primary (is_primary = false). Only the vehicle owner (driver) can set their own vehicle as primary. The operation ensures that each driver has at most one primary vehicle at any time.',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
            new OA\Parameter(
                name: 'vehicle',
                in: 'path',
                required: true,
                description: 'Vehicle ID to set as primary',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Vehicle set as primary successfully. Returns the updated vehicle with is_primary set to true. All other vehicles for the same driver now have is_primary set to false.',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Vehicle set as primary successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/Vehicle'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated - Session cookie required'),
            new OA\Response(response: 403, description: 'Forbidden - Drivers can only set their own vehicles as primary. SuperAdmins can set any vehicle as primary.'),
            new OA\Response(response: 404, description: 'Vehicle not found - The specified vehicle ID does not exist'),
        ]
    )]

    /**
     * Process and store vehicle photos.
     */
    private function processVehiclePhotos(array $photosData, string $vehicleType, int $driverId): array
    {
        $processedPhotos = [];
        $basePath = "vehicles/{$driverId}/{$vehicleType}";
        
        if (isset($photosData['license_front'])) {
            $file = $photosData['license_front'];
            if ($file instanceof \Illuminate\Http\UploadedFile) {
                $processedPhotos['license_front'] = $this->storePhoto($file, $basePath, 'license_front');
            } elseif (is_string($file)) {
                $processedPhotos['license_front'] = $file;
            }
        }
        
        if (isset($photosData['license_back'])) {
            $file = $photosData['license_back'];
            if ($file instanceof \Illuminate\Http\UploadedFile) {
                $processedPhotos['license_back'] = $this->storePhoto($file, $basePath, 'license_back');
            } elseif (is_string($file)) {
                $processedPhotos['license_back'] = $file;
            }
        }
        

        
        return $processedPhotos;
    }
    
    /**
     * Store a single photo file.
     */

    /**
     * Process four sides photos (vehicle level).
     */
    private function processFourSidesPhotos(array $fourSidesFiles, string $vehicleType, int $driverId): array
    {
        $processedPhotos = [];
        $basePath = "vehicles/{$driverId}/{$vehicleType}";
        
        foreach ($fourSidesFiles as $index => $file) {
            if ($file instanceof \Illuminate\Http\UploadedFile) {
                $processedPhotos[] = $this->storePhoto($file, $basePath, "side_{$index}");
            } elseif (is_string($file)) {
                $processedPhotos[] = $file;
            }
        }
        
        return $processedPhotos;
    }

        private function storePhoto(\Illuminate\Http\UploadedFile $file, string $basePath, string $photoType): string
    {
        $extension = $file->getClientOriginalExtension() ?: 'jpg';
        $fileName = Str::uuid() . '_' . $photoType . '.' . $extension;
        
        if (!Storage::disk('public')->exists($basePath)) {
            Storage::disk('public')->makeDirectory($basePath, 0755, true);
        }
        
        $path = $file->storeAs($basePath, $fileName, 'public');
        
        if (!$path) {
            throw new \RuntimeException(__('messages.photo_upload_failed'));
        }
        
        return Storage::disk('public')->url($path);
    }
    public function setPrimary(Vehicle $vehicle): JsonResponse
    {
        // Check authorization
        $response = $this->authorizeDriverAccess($vehicle->driver);
        if ($response) {
            return $response;
        }

        $vehicle = $this->vehicleService->setAsPrimary($vehicle);

        return ApiResponse::success(new VehicleResource($vehicle), 'messages.vehicle_set_primary_successfully');
    }

    #[OA\Post(
        path: '/vehicles/import',
        summary: 'Import vehicles from Excel file',
        description: 'Import multiple vehicles (head + trailer) from an Excel file. The file should contain driver phone number and vehicle details. The system will find the driver by phone number and create head + trailer vehicles for them.',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                description: 'Language preference (en or ar). Can also use ?locale=en or ?locale=ar query parameter.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                description: 'Language preference (en or ar). Takes precedence over Accept-Language header.',
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(
                    type: 'object',
                    properties: [
                        new OA\Property(
                            property: 'file',
                            type: 'string',
                            format: 'binary',
                            description: 'Excel file (.xlsx, .xls, or .csv) containing vehicle data'
                        ),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Vehicles imported successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'تم استيراد المركبات بنجاح'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'imported', type: 'integer', example: 10),
                                new OA\Property(property: 'failed', type: 'integer', example: 2),
                                new OA\Property(
                                    property: 'failures',
                                    type: 'array',
                                    items: new OA\Items(
                                        type: 'object',
                                        properties: [
                                            new OA\Property(property: 'row', type: 'integer', example: 5),
                                            new OA\Property(property: 'errors', type: 'array', items: new OA\Items(type: 'string')),
                                            new OA\Property(property: 'values', type: 'array', items: new OA\Items(type: 'string')),
                                        ]
                                    )
                                ),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'Forbidden - SuperAdmin access required'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function import(\Illuminate\Http\Request $request): JsonResponse
    {
        $request->validate([
            'file' => 'required|file|mimes:xlsx,xls,csv|max:10240', // 10MB max
        ]);

        try {
            $file = $request->file('file');
            
            $import = new \App\Imports\VehiclesImport();
            \Maatwebsite\Excel\Facades\Excel::import($import, $file);

            $imported = $import->getRowCount() ?? 0;
            $failures = $import->failures();

            $response = [
                'imported' => $imported,
                'failed' => count($failures),
                'failures' => [],
            ];

            if (count($failures) > 0) {
                foreach ($failures as $failure) {
                    $response['failures'][] = [
                        'row' => $failure->row(),
                        'errors' => $failure->errors(),
                        'values' => $failure->values(),
                    ];
                }
            }

            return ApiResponse::success(
                $response,
                trans('messages.vehicles.imported_successfully', ['count' => $imported], 'ar') ?: "تم استيراد {$imported} مركبة بنجاح",
                200
            );
        } catch (\Exception $e) {
            return ApiResponse::error(
                trans('messages.vehicles.import_failed', ['error' => $e->getMessage()], 'ar') ?: "فشل استيراد المركبات: {$e->getMessage()}",
                ['error' => $e->getMessage()],
                500
            );
        }
    }
}
