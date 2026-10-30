<?php

namespace App\Http\Controllers\Admin;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\UpdateSettingsRequest;
use App\Services\Settings\SettingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Settings', description: 'System settings management endpoints (Admin only)')]
class SettingsController extends Controller
{
    public function __construct(
        private readonly SettingsService $settingsService
    ) {}

    #[OA\Get(
        path: '/admin/settings',
        summary: 'Get all settings',
        description: 'Retrieve all system settings. Only SuperAdmins can access this endpoint.',
        tags: ['Settings'],
        security: [['session' => []]],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Settings retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Settings retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'array',
                            items: new OA\Items(
                                properties: [
                                    new OA\Property(property: 'id', type: 'integer', example: 1),
                                    new OA\Property(property: 'key', type: 'string', example: 'platform_fee_percentage'),
                                    new OA\Property(property: 'value', type: 'string', example: '15'),
                                    new OA\Property(property: 'type', type: 'string', example: 'number'),
                                    new OA\Property(property: 'description', type: 'string', nullable: true, example: 'Platform commission percentage'),
                                ]
                            )
                        ),
                    ]
                )
            ),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function index(Request $request): JsonResponse
    {
        $settings = $this->settingsService->getAll();

        return ApiResponse::success($settings, 'Settings retrieved successfully');
    }

    #[OA\Get(
        path: '/admin/settings/{key}',
        summary: 'Get setting by key',
        description: 'Retrieve a specific setting by its key. Only SuperAdmins can access this endpoint.',
        tags: ['Settings'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'key', in: 'path', required: true, description: 'Setting key', schema: new OA\Schema(type: 'string', example: 'platform_fee_percentage')),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Setting retrieved successfully'),
            new OA\Response(response: 404, description: 'Setting not found'),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function show(string $key, Request $request): JsonResponse
    {
        $value = $this->settingsService->get($key);

        if ($value === null) {
            return ApiResponse::error('Setting not found', 404);
        }

        return ApiResponse::success([
            'key' => $key,
            'value' => $value,
        ], 'Setting retrieved successfully');
    }

    #[OA\Put(
        path: '/admin/settings/platform-fee-percentage',
        summary: 'Update platform fee percentage',
        description: 'Update the platform commission percentage. Only SuperAdmins can access this endpoint. The value should be between 0 and 100 (e.g., 15 for 15%).',
        tags: ['Settings'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['platform_fee_percentage'],
                properties: [
                    new OA\Property(property: 'platform_fee_percentage', type: 'number', format: 'float', example: 15, description: 'Platform commission percentage (0-100)', minimum: 0, maximum: 100),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Platform fee percentage updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Platform fee percentage updated successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'key', type: 'string', example: 'platform_fee_percentage'),
                                new OA\Property(property: 'value', type: 'number', format: 'float', example: 15),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function updatePlatformFeePercentage(UpdateSettingsRequest $request): JsonResponse
    {
        $percentage = $request->validated()['platform_fee_percentage'];

        $setting = $this->settingsService->setPlatformFeePercentage($percentage);

        return ApiResponse::success([
            'key' => $setting->key,
            'value' => (float) $setting->value,
        ], 'Platform fee percentage updated successfully');
    }

    #[OA\Get(
        path: '/admin/settings/platform-fee-percentage',
        summary: 'Get platform fee percentage',
        description: 'Get the current platform commission percentage. Only SuperAdmins can access this endpoint.',
        tags: ['Settings'],
        security: [['session' => []]],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Platform fee percentage retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Platform fee percentage retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'platform_fee_percentage', type: 'number', format: 'float', example: 15),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function getPlatformFeePercentage(Request $request): JsonResponse
    {
        try {
            $percentage = $this->settingsService->getPlatformFeePercentage();

            return ApiResponse::success([
                'platform_fee_percentage' => $percentage,
            ], 'Platform fee percentage retrieved successfully');
        } catch (\Exception $e) {
            \Illuminate\Support\Facades\Log::error('Error getting platform fee percentage', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
            ]);

            return ApiResponse::error('Failed to retrieve platform fee percentage', $e->getMessage(), 500);
        }
    }

    #[OA\Get(
        path: '/admin/settings/max-driver-debt-limit',
        summary: 'Get maximum driver debt limit',
        description: 'Get the maximum allowed debt limit for drivers. Only SuperAdmins can access this endpoint.',
        tags: ['Settings'],
        security: [['session' => []]],
        responses: [
            new OA\Response(
                response: 200,
                description: 'Max driver debt limit retrieved successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Max driver debt limit retrieved successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'max_driver_debt_limit', type: 'number', format: 'float', example: 50000),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function getMaxDriverDebtLimit(Request $request): JsonResponse
    {
        $limit = $this->settingsService->getMaxDriverDebtLimit();

        return ApiResponse::success([
            'max_driver_debt_limit' => $limit,
        ], 'Max driver debt limit retrieved successfully');
    }

    #[OA\Put(
        path: '/admin/settings/max-driver-debt-limit',
        summary: 'Update maximum driver debt limit',
        description: 'Update the maximum allowed debt limit for drivers. Only SuperAdmins can access this endpoint. Set to 0 to disable limit (unlimited debt allowed).',
        tags: ['Settings'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['max_driver_debt_limit'],
                properties: [
                    new OA\Property(property: 'max_driver_debt_limit', type: 'number', format: 'float', example: 50000, description: 'Maximum allowed debt limit (0 = unlimited)', minimum: 0),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Max driver debt limit updated successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Max driver debt limit updated successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'key', type: 'string', example: 'max_driver_debt_limit'),
                                new OA\Property(property: 'value', type: 'number', format: 'float', example: 50000),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function updateMaxDriverDebtLimit(Request $request): JsonResponse
    {
        $request->validate([
            'max_driver_debt_limit' => ['required', 'numeric', 'min:0'],
        ]);

        $limit = (float) $request->input('max_driver_debt_limit');
        $setting = $this->settingsService->setMaxDriverDebtLimit($limit);

        return ApiResponse::success([
            'key' => $setting->key,
            'value' => (float) $setting->value,
        ], 'Max driver debt limit updated successfully');
    }
}
