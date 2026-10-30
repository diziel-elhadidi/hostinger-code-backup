<?php

namespace App\Http\Controllers\Vehicle;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Resources\Vehicle\VehicleMaintenanceCollection;
use App\Http\Resources\Vehicle\VehicleMaintenanceResource;
use App\Models\Vehicle;
use App\Services\Vehicle\VehicleMaintenanceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Maatwebsite\Excel\Facades\Excel;
use App\Exports\Vehicle\VehicleMaintenanceExport;
use OpenApi\Attributes as OA;

class VehicleMaintenanceController extends Controller
{
    public function __construct(
        private readonly VehicleMaintenanceService $maintenanceService
    ) {}

    #[OA\Get(
        path: '/vehicles/{vehicle}/maintenance',
        summary: 'Get vehicle maintenance history',
        description: 'Retrieve paginated maintenance history for a specific vehicle, with optional filters by date range, maintenance type, and cost range.',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'vehicle',
                in: 'path',
                required: true,
                description: 'Vehicle ID',
                schema: new OA\Schema(type: 'integer', example: 10)
            ),
            new OA\Parameter(
                name: 'page',
                in: 'query',
                required: false,
                description: 'Page number (default: 1)',
                schema: new OA\Schema(type: 'integer', example: 1, minimum: 1)
            ),
            new OA\Parameter(
                name: 'per_page',
                in: 'query',
                required: false,
                description: 'Items per page (default: 15)',
                schema: new OA\Schema(type: 'integer', example: 15, minimum: 1, maximum: 100)
            ),
            new OA\Parameter(
                name: 'from_date',
                in: 'query',
                required: false,
                description: 'Filter by performed_at >= this date (YYYY-MM-DD)',
                schema: new OA\Schema(type: 'string', format: 'date', example: '2026-03-01')
            ),
            new OA\Parameter(
                name: 'to_date',
                in: 'query',
                required: false,
                description: 'Filter by performed_at <= this date (YYYY-MM-DD)',
                schema: new OA\Schema(type: 'string', format: 'date', example: '2026-03-31')
            ),
            new OA\Parameter(
                name: 'maintenance_type',
                in: 'query',
                required: false,
                description: 'Filter by maintenance type (periodic, emergency, inspection, ...)',
                schema: new OA\Schema(type: 'string', example: 'periodic')
            ),
            new OA\Parameter(
                name: 'min_cost',
                in: 'query',
                required: false,
                description: 'Filter by minimum cost',
                schema: new OA\Schema(type: 'number', format: 'float', example: 100.0)
            ),
            new OA\Parameter(
                name: 'max_cost',
                in: 'query',
                required: false,
                description: 'Filter by maximum cost',
                schema: new OA\Schema(type: 'number', format: 'float', example: 1000.0)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Maintenance history retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'messages.vehicle_maintenance_retrieved_successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(
                                    property: 'data',
                                    type: 'array',
                                    items: new OA\Items(ref: '#/components/schemas/VehicleMaintenance')
                                ),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 404, description: 'Vehicle not found'),
        ]
    )]
    public function index(Request $request, Vehicle $vehicle): JsonResponse
    {
        $user = $request->user();
        $organizationId = $user?->organizationScopeId();

        if ($organizationId !== null) {
            $this->ensureVehicleBelongsToOrganization($vehicle, $organizationId);
        }

        $perPage = (int) $request->get('per_page', 15);

        $history = $this->maintenanceService->getHistory(
            $vehicle,
            $request->only(['from_date', 'to_date', 'maintenance_type', 'min_cost', 'max_cost']),
            $perPage
        );

        return ApiResponse::success(
            new VehicleMaintenanceCollection($history),
            'messages.vehicle_maintenance_retrieved_successfully'
        );
    }

    #[OA\Post(
        path: '/vehicles/{vehicle}/maintenance',
        summary: 'Create a new maintenance record',
        description: 'Create a new maintenance record for the given vehicle.',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'vehicle',
                in: 'path',
                required: true,
                description: 'Vehicle ID',
                schema: new OA\Schema(type: 'integer', example: 10)
            ),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(ref: '#/components/schemas/StoreVehicleMaintenanceRequest')
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Maintenance record created successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'messages.vehicle_maintenance_created_successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/VehicleMaintenance'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 404, description: 'Vehicle not found'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function store(Request $request, Vehicle $vehicle): JsonResponse
    {
        $data = $request->validate([
            'performed_at' => ['nullable', 'date'],
            'maintenance_type' => ['required', 'string', 'max:50'],
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'parts_changed' => ['nullable', 'array'],
            'parts_changed.*' => ['nullable', 'string'],
            'cost' => ['nullable', 'numeric', 'min:0'],
            'odometer_km' => ['nullable', 'integer', 'min:0'],
            'technician_name' => ['nullable', 'string', 'max:255'],
            'notes' => ['nullable', 'string'],
        ]);

        $user = $request->user();
        $organizationId = $user?->organizationScopeId();

        if ($organizationId !== null) {
            $this->ensureVehicleBelongsToOrganization($vehicle, $organizationId);
        }

        $maintenance = $this->maintenanceService->createMaintenance($vehicle, $data, $user);

        return ApiResponse::created(
            new VehicleMaintenanceResource($maintenance),
            'messages.vehicle_maintenance_created_successfully'
        );
    }

    #[OA\Get(
        path: '/vehicles/{vehicle}/maintenance/summary',
        summary: 'Get maintenance summary for a vehicle',
        description: 'Get aggregated maintenance statistics (total cost, total count, and daily/monthly/yearly breakdown) for a vehicle.',
        tags: ['Vehicles'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'vehicle',
                in: 'path',
                required: true,
                description: 'Vehicle ID',
                schema: new OA\Schema(type: 'integer', example: 10)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Maintenance summary retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'messages.vehicle_maintenance_summary_retrieved_successfully'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/VehicleMaintenanceSummary'),
                    ]
                )
            ),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 404, description: 'Vehicle not found'),
        ]
    )]
    public function summary(Request $request, Vehicle $vehicle): JsonResponse
    {
        $user = $request->user();
        $organizationId = $user?->organizationScopeId();

        if ($organizationId !== null) {
            $this->ensureVehicleBelongsToOrganization($vehicle, $organizationId);
        }

        $summary = $this->maintenanceService->getSummary($vehicle);

        return ApiResponse::success(
            $summary,
            'messages.vehicle_maintenance_summary_retrieved_successfully'
        );
    }

    private function ensureVehicleBelongsToOrganization(Vehicle $vehicle, int $organizationId): void
    {
        $vehicle->loadMissing('driver');

        if (! $vehicle->driver || $vehicle->driver->organization_id !== $organizationId) {
            abort(404);
        }
    }
}

