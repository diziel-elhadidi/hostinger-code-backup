<?php

namespace App\Http\Controllers;

use App\Helpers\ApiResponse;
use App\Models\Country;
use App\Models\Governorate;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Countries & Governorates', description: 'الدول والمحافظات')]
class GovernorateController extends Controller
{
    #[OA\Get(
        path: '/governorates',
        summary: 'List governorates (all or by country)',
        description: 'Returns active governorates. Without filters: all countries, ordered by country then governorate. Use `country_id` (numeric) or `country_code` (ISO2, e.g. EG) to limit to one country.',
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
            new OA\Parameter(
                name: 'country_id',
                in: 'query',
                required: false,
                description: 'Filter by country primary key',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
            new OA\Parameter(
                name: 'country_code',
                in: 'query',
                required: false,
                description: 'Filter by ISO 3166-1 alpha-2 (e.g. EG, SA). Ignored if `country_id` is sent.',
                schema: new OA\Schema(type: 'string', example: 'EG', maxLength: 2)
            ),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Governorates retrieved successfully',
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
                                    new OA\Property(property: 'country_id', type: 'integer', nullable: true),
                                    new OA\Property(property: 'name_ar', type: 'string'),
                                    new OA\Property(property: 'name_en', type: 'string'),
                                    new OA\Property(property: 'code', type: 'string', nullable: true),
                                    new OA\Property(property: 'is_active', type: 'boolean'),
                                    new OA\Property(property: 'sort_order', type: 'integer'),
                                    new OA\Property(
                                        property: 'country',
                                        type: 'object',
                                        nullable: true,
                                        properties: [
                                            new OA\Property(property: 'id', type: 'integer'),
                                            new OA\Property(property: 'code', type: 'string'),
                                            new OA\Property(property: 'name_ar', type: 'string'),
                                            new OA\Property(property: 'name_en', type: 'string'),
                                        ]
                                    ),
                                ]
                            )
                        ),
                    ]
                )
            ),
            new OA\Response(response: 422, description: 'Invalid country_id or country_code'),
        ]
    )]
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'country_id' => ['sometimes', 'integer', 'exists:countries,id'],
            'country_code' => ['sometimes', 'string', 'size:2'],
        ]);

        $query = Governorate::query()
            ->active()
            ->with(['country' => fn ($q) => $q->select('id', 'code', 'name_ar', 'name_en', 'sort_order')])
            ->leftJoin('countries', 'countries.id', '=', 'governorates.country_id')
            ->orderBy('countries.sort_order')
            ->orderBy('governorates.sort_order')
            ->select('governorates.*');

        if (! empty($validated['country_id'])) {
            $query->where('governorates.country_id', (int) $validated['country_id']);
        } elseif (! empty($validated['country_code'])) {
            $code = strtoupper($validated['country_code']);
            $countryId = Country::query()->where('code', $code)->value('id');
            if ($countryId === null) {
                return ApiResponse::error(__('messages.country_not_found'), null, 422);
            }
            $query->where('governorates.country_id', $countryId);
        }

        $governorates = $query->get();

        $data = $governorates->map(function (Governorate $g) {
            $c = $g->country;

            return [
                'id' => $g->id,
                'country_id' => $g->country_id,
                'name_ar' => $g->name_ar,
                'name_en' => $g->name_en,
                'code' => $g->code,
                'is_active' => $g->is_active,
                'sort_order' => $g->sort_order,
                'country' => $c ? [
                    'id' => $c->id,
                    'code' => $c->code,
                    'name_ar' => $c->name_ar,
                    'name_en' => $c->name_en,
                ] : null,
            ];
        });

        return ApiResponse::success(
            $data,
            __('messages.governorates_retrieved_successfully')
        );
    }
}
