<?php

namespace App\Http\Controllers\Ad;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Ad\StoreAdRequest;
use App\Http\Requests\Ad\UpdateAdRequest;
use App\Http\Resources\Ad\AdCollection;
use App\Http\Resources\Ad\AdResource;
use App\Models\Ad;
use App\Services\Ad\AdService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Ads', description: 'Ad management endpoints')]
class AdController extends Controller
{
    public function __construct(
        private readonly AdService $adService
    ) {}

    #[OA\Get(
        path: '/ads',
        summary: 'Get active ads',
        description: 'Retrieve a list of active and valid ads. Public endpoint.',
        tags: ['Ads'],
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
        responses: [
            new OA\Response(response: 200, description: 'Ads retrieved successfully'),
        ]
    )]
    public function index(): JsonResponse
    {
        $ads = $this->adService->getActiveAds();

        return ApiResponse::success(
            AdCollection::make($ads),
            __('messages.ads_retrieved_successfully')
        );
    }

    #[OA\Get(
        path: '/admin/ads',
        summary: 'Get all ads (Admin)',
        tags: ['Ads'],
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
        responses: [
            new OA\Response(response: 200, description: 'Ads retrieved successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function adminIndex(Request $request): JsonResponse
    {
        $perPage = $request->get('limit', 15);
        $organizationId = $request->user()?->organizationScopeId();
        $ads = $this->adService->getAll((int) $perPage, $organizationId);

        return ApiResponse::success(
            new AdCollection($ads),
            __('messages.ads_retrieved_successfully')
        );
    }

    #[OA\Post(
        path: '/admin/ads',
        summary: 'Create ad (Admin)',
        tags: ['Ads'],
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
        responses: [
            new OA\Response(response: 201, description: 'Ad created successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 422, description: 'Validation failed'),
        ]
    )]
    public function store(StoreAdRequest $request): JsonResponse
    {
        $data = $request->validated();
        $data['created_by'] = $request->user()->id;
        if ($request->user()->isOrganizationStaff()) {
            $data['organization_id'] = $request->user()->organization_id;
        }
        $image = $request->file('image');

        $ad = $this->adService->create($data, $image);

        return ApiResponse::success(
            new AdResource($ad),
            __('messages.ad_created_successfully'),
            201
        );
    }

    #[OA\Get(
        path: '/admin/ads/{id}',
        summary: 'Get ad by ID (Admin)',
        tags: ['Ads'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'id',
                in: 'path',
                required: true,
                description: 'Ad ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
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
        responses: [
            new OA\Response(response: 200, description: 'Ad retrieved successfully'),
            new OA\Response(response: 404, description: 'Ad not found'),
        ]
    )]
    public function show(Ad $ad): JsonResponse
    {
        $ad = $this->adService->getById($ad->id);

        return ApiResponse::success(
            new AdResource($ad),
            __('messages.ad_retrieved_successfully')
        );
    }

    #[OA\Post(
        path: '/admin/ads/{id}',
        summary: 'Update ad (Admin) - POST for file uploads',
        description: 'Update an existing ad. Supports file uploads via multipart/form-data. Use _method=PUT in form data for method spoofing.',
        tags: ['Ads'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'id',
                in: 'path',
                required: true,
                description: 'Ad ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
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
                    properties: [
                        new OA\Property(property: '_method', type: 'string', enum: ['PUT'], example: 'PUT', description: 'Method spoofing for PUT request'),
                        new OA\Property(property: 'title_en', type: 'string', example: 'Updated English Ad Title'),
                        new OA\Property(property: 'title_ar', type: 'string', example: 'عنوان الإعلان العربي المحدث'),
                        new OA\Property(property: 'description_en', type: 'string', nullable: true, example: 'Updated English description'),
                        new OA\Property(property: 'description_ar', type: 'string', nullable: true, example: 'الوصف العربي المحدث'),
                        new OA\Property(property: 'link', type: 'string', nullable: true, example: 'https://updated.example.com/ad'),
                        new OA\Property(property: 'image', type: 'string', format: 'binary', nullable: true, description: 'New ad image file'),
                        new OA\Property(property: 'is_active', type: 'boolean', example: true),
                        new OA\Property(property: 'valid_from', type: 'string', format: 'date-time', example: '2025-01-01T00:00:00Z'),
                        new OA\Property(property: 'valid_until', type: 'string', format: 'date-time', example: '2025-12-31T23:59:59Z'),
                        new OA\Property(property: 'order', type: 'integer', example: 2),
                        new OA\Property(property: 'remove_image', type: 'boolean', example: false, description: 'Set to true to remove existing image'),
                    ]
                )
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Ad updated successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Ad not found'),
            new OA\Response(response: 422, description: 'Validation failed'),
        ]
    )]
    #[OA\Put(
        path: '/admin/ads/{id}',
        summary: 'Update ad (Admin)',
        tags: ['Ads'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Ad updated successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Ad not found'),
            new OA\Response(response: 422, description: 'Validation failed'),
        ]
    )]
    public function update(UpdateAdRequest $request, Ad $ad): JsonResponse
    {
        $data = $request->validated();
        $image = $request->file('image');

        $ad = $this->adService->update($ad, $data, $image);

        return ApiResponse::success(
            new AdResource($ad),
            __('messages.ad_updated_successfully')
        );
    }

    #[OA\Delete(
        path: '/admin/ads/{id}',
        summary: 'Delete ad (Admin)',
        tags: ['Ads'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(
                name: 'id',
                in: 'path',
                required: true,
                description: 'Ad ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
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
        responses: [
            new OA\Response(response: 200, description: 'Ad deleted successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Ad not found'),
        ]
    )]
    public function destroy(Ad $ad): JsonResponse
    {
        $this->adService->delete($ad);

        return ApiResponse::success(null, __('messages.ad_deleted_successfully'));
    }
}

