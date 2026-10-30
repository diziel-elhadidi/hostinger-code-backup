<?php

namespace App\Http\Controllers\Vehicle;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Vehicle\StoreVehicleTypeRequest;
use App\Http\Requests\Vehicle\UpdateVehicleTypeRequest;
use App\Http\Resources\Vehicle\VehicleTypeResource;
use App\Models\User;
use App\Models\VehicleType;
use App\Services\Vehicle\VehicleTypeService;
use Illuminate\Http\JsonResponse;
use OpenApi\Attributes as OA;

class VehicleTypeController extends Controller
{
    public function __construct(
        private readonly VehicleTypeService $vehicleTypeService
    ) {}

    #[OA\Get(
        path: '/vehicle-types',
        summary: 'List all vehicle types',
        tags: ['Vehicle Types'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'status', in: 'query', required: false, schema: new OA\Schema(type: 'string', enum: ['active', 'inactive'])),
            new OA\Parameter(name: 'page', in: 'query', required: false, schema: new OA\Schema(type: 'integer')),
            new OA\Parameter(name: 'per_page', in: 'query', required: false, schema: new OA\Schema(type: 'integer')),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Vehicle types retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/VehicleType')),
                                new OA\Property(property: 'current_page', type: 'integer'),
                                new OA\Property(property: 'per_page', type: 'integer'),
                                new OA\Property(property: 'total', type: 'integer'),
                            ]
                        ),
                    ]
                )
            ),
        ]
    )]
    public function index(): JsonResponse
    {
        $user = auth()->user();
        $platformCatalogOnly = ! ($user instanceof User && $user->isSuperAdmin());

        $vehicleTypes = $this->vehicleTypeService->getAll(
            perPage: null,
            organizationId: null,
            platformCatalogOnly: $platformCatalogOnly
        );

        return ApiResponse::success(
            VehicleTypeResource::collection($vehicleTypes)->response()->getData(true),
            __('messages.vehicle_types_retrieved_successfully')
        );
    }

    #[OA\Get(
        path: '/vehicle-types/active',
        summary: 'Get active vehicle types only',
        tags: ['Vehicle Types'],
        security: [['session' => []]],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Active vehicle types retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string'),
                        new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/VehicleType')),
                    ]
                )
            ),
        ]
    )]
    public function active(): JsonResponse
    {
        $user = auth()->user();
        $platformCatalogOnly = ! ($user instanceof User && $user->isSuperAdmin());

        $vehicleTypes = $this->vehicleTypeService->getActive(
            organizationId: null,
            platformCatalogOnly: $platformCatalogOnly
        );

        return ApiResponse::success(
            VehicleTypeResource::collection($vehicleTypes),
            __('messages.active_vehicle_types_retrieved_successfully')
        );
    }

    #[OA\Get(
        path: '/vehicle-types/{id}',
        summary: 'Get a single vehicle type',
        tags: ['Vehicle Types'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'id', in: 'path', required: true, schema: new OA\Schema(type: 'integer')),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Vehicle type retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/VehicleType'),
                    ]
                )
            ),
            new OA\Response(response: 404, description: 'Vehicle type not found'),
        ]
    )]
    public function show(VehicleType $vehicleType): JsonResponse
    {
        if ($denied = $this->denyUnlessTenantOwnsVehicleType($vehicleType)) {
            return $denied;
        }

        return ApiResponse::success(
            new VehicleTypeResource($vehicleType),
            __('messages.retrieved_successfully')
        );
    }

    #[OA\Post(
        path: '/vehicle-types',
        summary: 'Create a new vehicle type (SuperAdmin only — platform-wide catalog)',
        tags: ['Vehicle Types'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['name', 'name_ar'],
                properties: [
                    new OA\Property(property: 'name', type: 'string', example: 'Sedan'),
                    new OA\Property(property: 'name_ar', type: 'string', example: 'سيارات سيدان'),
                    new OA\Property(property: 'status', type: 'string', enum: ['active', 'inactive'], example: 'active'),
                    new OA\Property(property: 'order', type: 'integer', example: 1),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 201,
                description: 'Vehicle type created successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/VehicleType'),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Validation error'),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function store(StoreVehicleTypeRequest $request): JsonResponse
    {
        $user = $request->user();
        $organizationId = $user instanceof User ? $user->organizationScopeId() : null;

        $vehicleType = $this->vehicleTypeService->create($request->validated(), $organizationId);

        return ApiResponse::success(
            new VehicleTypeResource($vehicleType),
            __('messages.vehicle_type_created_successfully'),
            201
        );
    }

    #[OA\Put(
        path: '/vehicle-types/{id}',
        summary: 'Update a vehicle type (SuperAdmin only)',
        tags: ['Vehicle Types'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'id', in: 'path', required: true, schema: new OA\Schema(type: 'integer')),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'name', type: 'string', example: 'Sedan'),
                    new OA\Property(property: 'name_ar', type: 'string', example: 'سيارات سيدان'),
                    new OA\Property(property: 'status', type: 'string', enum: ['active', 'inactive'], example: 'active'),
                    new OA\Property(property: 'order', type: 'integer', example: 1),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Vehicle type updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/VehicleType'),
                    ]
                )
            ),
            new OA\Response(response: 404, description: 'Vehicle type not found'),
            new OA\Response(response: 422, description: 'Validation error'),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function update(UpdateVehicleTypeRequest $request, VehicleType $vehicleType): JsonResponse
    {
        $vehicleType = $this->vehicleTypeService->update($vehicleType, $request->validated());

        return ApiResponse::success(
            new VehicleTypeResource($vehicleType),
            __('messages.vehicle_type_updated_successfully')
        );
    }

    #[OA\Delete(
        path: '/vehicle-types/{id}',
        summary: 'Delete (deactivate) a vehicle type (SuperAdmin only)',
        tags: ['Vehicle Types'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'id', in: 'path', required: true, schema: new OA\Schema(type: 'integer')),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Vehicle type deleted successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string'),
                    ]
                )
            ),
            new OA\Response(response: 404, description: 'Vehicle type not found'),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function destroy(VehicleType $vehicleType): JsonResponse
    {
        if ($denied = $this->denyUnlessTenantOwnsVehicleType($vehicleType)) {
            return $denied;
        }

        $this->vehicleTypeService->delete($vehicleType);

        return ApiResponse::success(
            null,
            __('messages.vehicle_type_deleted_successfully')
        );
    }

    /**
     * SuperAdmin may access any vehicle type. Others may only read platform catalog types or legacy org-scoped rows for their org.
     */
    protected function denyUnlessTenantOwnsVehicleType(VehicleType $vehicleType): ?JsonResponse
    {
        $user = auth()->user();
        if (! $user instanceof User) {
            return ApiResponse::forbidden(trans('messages.forbidden'));
        }
        if ($user->isSuperAdmin()) {
            return null;
        }
        if ($vehicleType->organization_id === null) {
            return null;
        }
        if ($user->isOrganizationStaff()
            && (int) $vehicleType->organization_id === (int) $user->organization_id) {
            return null;
        }

        return ApiResponse::forbidden(trans('messages.forbidden'));
    }
}
