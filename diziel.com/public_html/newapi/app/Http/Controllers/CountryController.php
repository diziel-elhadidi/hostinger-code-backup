<?php

namespace App\Http\Controllers;

use App\Helpers\ApiResponse;
use App\Models\Country;
use Illuminate\Http\JsonResponse;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Countries & Governorates', description: 'الدول والمحافظات — قوائم مرجعية عامة')]
class CountryController extends Controller
{
    #[OA\Get(
        path: '/countries',
        summary: 'List all countries',
        description: 'Returns active countries ordered for dropdowns (ISO 3166-1 alpha-2 `code`). Public endpoint.',
        tags: ['Countries & Governorates'],
        parameters: [
            new OA\Parameter(
                name: 'Accept-Language',
                in: 'header',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar', 'en-US', 'ar-SA'], example: 'en')
            ),
            new OA\Parameter(
                name: 'locale',
                in: 'query',
                required: false,
                schema: new OA\Schema(type: 'string', enum: ['en', 'ar'], example: 'en')
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Countries retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string'),
                        new OA\Property(
                            property: 'data',
                            type: 'array',
                            items: new OA\Items(
                                properties: [
                                    new OA\Property(property: 'id', type: 'integer', example: 1),
                                    new OA\Property(property: 'name_ar', type: 'string'),
                                    new OA\Property(property: 'name_en', type: 'string'),
                                    new OA\Property(property: 'code', type: 'string', example: 'EG'),
                                    new OA\Property(property: 'phone_prefix', type: 'string', nullable: true, example: '+20'),
                                    new OA\Property(property: 'is_active', type: 'boolean'),
                                    new OA\Property(property: 'sort_order', type: 'integer'),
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
        $countries = Country::query()
            ->active()
            ->ordered()
            ->get(['id', 'name_ar', 'name_en', 'code', 'phone_prefix', 'is_active', 'sort_order']);

        return ApiResponse::success(
            $countries,
            __('messages.countries_retrieved_successfully')
        );
    }
}
