<?php

namespace App\Http\Controllers;

use App\Helpers\ApiResponse;
use App\Http\Resources\WeightUnitResource;
use App\Models\WeightUnit;
use Illuminate\Http\JsonResponse;
use OpenApi\Attributes as OA;

class WeightUnitController extends Controller
{
    #[OA\Get(
        path: '/weight-units',
        summary: 'List all weight units',
        tags: ['Weight Units'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'page', in: 'query', required: false, schema: new OA\Schema(type: 'integer')),
            new OA\Parameter(name: 'per_page', in: 'query', required: false, schema: new OA\Schema(type: 'integer')),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Weight units retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/WeightUnit')),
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
        $weightUnits = WeightUnit::active()
            ->ordered()
            ->paginate(request('per_page', 50));

        return ApiResponse::success(
            WeightUnitResource::collection($weightUnits)->response()->getData(true),
            __('messages.weight_units_retrieved_successfully')
        );
    }

    #[OA\Get(
        path: '/weight-units/active',
        summary: 'Get active weight units only',
        tags: ['Weight Units'],
        security: [['session' => []]],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Active weight units retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string'),
                        new OA\Property(property: 'data', type: 'array', items: new OA\Items(ref: '#/components/schemas/WeightUnit')),
                    ]
                )
            ),
        ]
    )]
    public function active(): JsonResponse
    {
        $weightUnits = WeightUnit::active()
            ->ordered()
            ->get();

        return ApiResponse::success(
            WeightUnitResource::collection($weightUnits),
            __('messages.active_weight_units_retrieved_successfully')
        );
    }

    #[OA\Get(
        path: '/weight-units/{weightUnit}',
        summary: 'Get a single weight unit',
        tags: ['Weight Units'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'weightUnit', in: 'path', required: true, description: 'Weight unit ID', schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Weight unit retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string'),
                        new OA\Property(property: 'data', ref: '#/components/schemas/WeightUnit'),
                    ]
                )
            ),
            new OA\Response(response: 404, description: 'Weight unit not found'),
        ]
    )]
    public function show(WeightUnit $weightUnit): JsonResponse
    {
        return ApiResponse::success(
            new WeightUnitResource($weightUnit),
            __('messages.retrieved_successfully')
        );
    }
}
