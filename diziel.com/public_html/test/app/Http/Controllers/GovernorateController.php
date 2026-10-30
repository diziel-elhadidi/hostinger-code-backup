<?php

namespace App\Http\Controllers;

use App\Helpers\ApiResponse;
use App\Models\Governorate;
use Illuminate\Http\JsonResponse;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Governorates', description: 'Egypt governorates endpoints')]
class GovernorateController extends Controller
{
    #[OA\Get(
        path: '/governorates',
        summary: 'Get all governorates',
        description: 'Retrieve a list of all Egypt governorates. Public endpoint.',
        tags: ['Governorates'],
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
            new OA\Response(
                response: 200,
                description: 'Governorates retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Governorates retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'array',
                            items: new OA\Items(
                                properties: [
                                    new OA\Property(property: 'id', type: 'integer', example: 1),
                                    new OA\Property(property: 'name_ar', type: 'string', example: 'القاهرة'),
                                    new OA\Property(property: 'name_en', type: 'string', example: 'Cairo'),
                                    new OA\Property(property: 'code', type: 'string', example: 'CA'),
                                    new OA\Property(property: 'is_active', type: 'boolean', example: true),
                                    new OA\Property(property: 'sort_order', type: 'integer', example: 1),
                                ]
                            )
                        ),
                    ]
                )
            ),
        ]
    )]
    public function index(): JsonResponse
    {
        $governorates = Governorate::active()
            ->ordered()
            ->get();

        return ApiResponse::success(
            $governorates,
            'Governorates retrieved successfully'
        );
    }
}
