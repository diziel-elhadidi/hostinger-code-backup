<?php

namespace App\Http\Controllers\Admin;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\StoreOrganizationRequest;
use App\Http\Requests\Admin\UpdateOrganizationRequest;
use App\Http\Resources\Organization\OrganizationCollection;
use App\Http\Resources\Organization\OrganizationResource;
use App\Models\Organization;
use App\Services\Organization\OrganizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

class OrganizationController extends Controller
{
    public function __construct(
        private readonly OrganizationService $organizationService
    ) {}

    /**
     * Display a listing of organizations.
     */
    #[OA\Get(
        path: '/admin/organizations',
        summary: 'List organizations',
        description: 'Retrieve a paginated list of organizations. SuperAdmin only. Filter by type, status, or search by name/phone.',
        tags: ['Organizations'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'Accept-Language', in: 'header', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')),
            new OA\Parameter(name: 'locale', in: 'query', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar'])),
            new OA\Parameter(name: 'page', in: 'query', required: false, schema: new OA\Schema(type: 'integer', example: 1, minimum: 1)),
            new OA\Parameter(name: 'per_page', in: 'query', required: false, schema: new OA\Schema(type: 'integer', example: 15, minimum: 1, maximum: 100)),
            new OA\Parameter(name: 'type', in: 'query', required: false, description: 'Filter by type: company, contractor, factory, owner, establishment, warehouse, agent', schema: new OA\Schema(type: 'string', enum: ['company', 'contractor', 'factory', 'owner', 'establishment', 'warehouse', 'agent'])),
            new OA\Parameter(name: 'status', in: 'query', required: false, schema: new OA\Schema(type: 'string', enum: ['active', 'inactive'])),
            new OA\Parameter(name: 'search', in: 'query', required: false, description: 'Search by name or phone', schema: new OA\Schema(type: 'string')),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Organizations retrieved successfully', content: new OA\JsonContent(properties: [
                new OA\Property(property: 'success', type: 'boolean', example: true),
                new OA\Property(property: 'message', type: 'string'),
                new OA\Property(property: 'data', type: 'object', properties: [
                    new OA\Property(property: 'organizations', type: 'array', items: new OA\Items(ref: '#/components/schemas/Organization')),
                    new OA\Property(property: 'pagination', type: 'object', properties: [
                        new OA\Property(property: 'current_page', type: 'integer'),
                        new OA\Property(property: 'last_page', type: 'integer'),
                        new OA\Property(property: 'per_page', type: 'integer'),
                        new OA\Property(property: 'total', type: 'integer'),
                    ]),
                ]),
            ])),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'SuperAdmin only'),
        ]
    )]
    public function index(Request $request): JsonResponse
    {
        $filters = [
            'type' => $request->get('type'),
            'status' => $request->get('status'),
            'search' => $request->get('search'),
        ];
        $perPage = (int) $request->get('per_page', 15);

        $organizations = $this->organizationService->getAll($filters, $perPage);

        return ApiResponse::success(
            new OrganizationCollection($organizations),
            trans('messages.organizations_retrieved_successfully')
        );
    }

    /**
     * Store a newly created organization.
     */
    #[OA\Post(
        path: '/admin/organizations',
        summary: 'Create organization',
        description: 'Create a new organization. A TenantAdmin user is automatically created with the same phone and password for organization login. SuperAdmin only. Use multipart/form-data. Required files by type: company/factory/establishment → commercial_register, tax_card; contractor → id_card_image, utility_receipt; owner/warehouse/agent → none.',
        tags: ['Organizations'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(ref: '#/components/schemas/StoreOrganizationRequest')
            )
        ),
        responses: [
            new OA\Response(response: 201, description: 'Organization created successfully', content: new OA\JsonContent(properties: [
                new OA\Property(property: 'success', type: 'boolean', example: true),
                new OA\Property(property: 'message', type: 'string'),
                new OA\Property(property: 'data', ref: '#/components/schemas/Organization'),
            ])),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'SuperAdmin only'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function store(StoreOrganizationRequest $request): JsonResponse
    {
        $data = $request->validated();

        $files = [];
        foreach (['id_card_image', 'utility_receipt', 'commercial_register', 'tax_card'] as $field) {
            if ($request->hasFile($field)) {
                $files[$field] = $request->file($field);
            }
        }

        $organization = $this->organizationService->create($data, $files);

        return ApiResponse::created(
            new OrganizationResource($organization),
            trans('messages.organization_created_successfully')
        );
    }

    /**
     * Display the specified organization.
     */
    #[OA\Get(
        path: '/admin/organizations/{id}',
        summary: 'Get organization',
        description: 'Retrieve a single organization by ID. SuperAdmin only.',
        tags: ['Organizations'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'id', in: 'path', required: true, description: 'Organization ID', schema: new OA\Schema(type: 'integer', example: 1)),
            new OA\Parameter(name: 'Accept-Language', in: 'header', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar'])),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Organization retrieved successfully', content: new OA\JsonContent(properties: [
                new OA\Property(property: 'success', type: 'boolean', example: true),
                new OA\Property(property: 'message', type: 'string'),
                new OA\Property(property: 'data', ref: '#/components/schemas/Organization'),
            ])),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'SuperAdmin only'),
            new OA\Response(response: 404, description: 'Organization not found'),
        ]
    )]
    public function show(Organization $organization): JsonResponse
    {
        $organization = $this->organizationService->getById($organization->id);

        return ApiResponse::success(
            new OrganizationResource($organization),
            trans('messages.organization_retrieved_successfully')
        );
    }

    /**
     * Update the specified organization.
     */
    #[OA\Put(
        path: '/admin/organizations/{id}',
        summary: 'Update organization',
        description: 'Update an existing organization. All fields optional. Use multipart/form-data when uploading files. SuperAdmin only. File requirements follow Store rules; files required only if org does not already have them.',
        tags: ['Organizations'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'id', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 1)),
            new OA\Parameter(name: 'Accept-Language', in: 'header', required: false, schema: new OA\Schema(type: 'string', enum: ['en', 'ar'])),
        ],
        requestBody: new OA\RequestBody(
            content: new OA\MediaType(
                mediaType: 'multipart/form-data',
                schema: new OA\Schema(ref: '#/components/schemas/UpdateOrganizationRequest')
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Organization updated successfully', content: new OA\JsonContent(properties: [
                new OA\Property(property: 'success', type: 'boolean', example: true),
                new OA\Property(property: 'message', type: 'string'),
                new OA\Property(property: 'data', ref: '#/components/schemas/Organization'),
            ])),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'SuperAdmin only'),
            new OA\Response(response: 404, description: 'Organization not found'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function update(UpdateOrganizationRequest $request, Organization $organization): JsonResponse
    {
        $data = $request->validated();

        $files = [];
        foreach (['id_card_image', 'utility_receipt', 'commercial_register', 'tax_card'] as $field) {
            if ($request->hasFile($field)) {
                $files[$field] = $request->file($field);
            }
        }

        $organization = $this->organizationService->update($organization, $data, $files);

        return ApiResponse::success(
            new OrganizationResource($organization),
            trans('messages.organization_updated_successfully')
        );
    }

    /**
     * Remove the specified organization.
     */
    #[OA\Delete(
        path: '/admin/organizations/{id}',
        summary: 'Delete organization',
        description: 'Soft delete an organization. SuperAdmin only.',
        tags: ['Organizations'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'id', in: 'path', required: true, schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Organization deleted successfully', content: new OA\JsonContent(properties: [
                new OA\Property(property: 'success', type: 'boolean', example: true),
                new OA\Property(property: 'message', type: 'string'),
                new OA\Property(property: 'data', type: 'object', nullable: true),
            ])),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 403, description: 'SuperAdmin only'),
            new OA\Response(response: 404, description: 'Organization not found'),
        ]
    )]
    public function destroy(Organization $organization): JsonResponse
    {
        $this->organizationService->delete($organization);

        return ApiResponse::success(null, trans('messages.organization_deleted_successfully'));
    }
}
