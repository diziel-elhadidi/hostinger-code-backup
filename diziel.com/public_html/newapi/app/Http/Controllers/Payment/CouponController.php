<?php

namespace App\Http\Controllers\Payment;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Payment\ApplyCouponRequest;
use App\Http\Requests\Payment\StoreCouponRequest;
use App\Http\Resources\Payment\CouponCollection;
use App\Http\Resources\Payment\CouponResource;
use App\Models\Coupon;
use App\Models\Trip;
use App\Services\Payment\CouponService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Coupons', description: 'Coupon management endpoints')]
class CouponController extends Controller
{
    public function __construct(
        private readonly CouponService $couponService
    ) {}

    #[OA\Get(
        path: '/coupons',
        summary: 'Get available coupons',
        description: 'Retrieve a list of available coupons. Public endpoint.',
        tags: ['Coupons'],
        parameters: [
            new OA\Parameter(
                name: 'vehicle_type_id',
                in: 'query',
                required: false,
                description: 'Filter coupons by vehicle type ID',
                schema: new OA\Schema(type: 'integer', example: 1)
            ),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Coupons retrieved successfully'),
        ]
    )]
    public function index(Request $request): JsonResponse
    {
        $vehicleTypeId = $request->has('vehicle_type_id')
            ? (int) $request->get('vehicle_type_id')
            : null;

        $coupons = $this->couponService->getAvailableCoupons($vehicleTypeId);

        return ApiResponse::success(
            CouponCollection::make($coupons),
            __('messages.coupons_retrieved_successfully')
        );
    }

    #[OA\Post(
        path: '/coupons/validate',
        summary: 'Validate coupon code',
        description: 'Validates a coupon code for a specific trip. Checks validity, expiration, usage limits, minimum amount, and vehicle type restrictions. Returns coupon details and calculated discount.',
        tags: ['Coupons'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['code', 'trip_id'],
                properties: [
                    new OA\Property(property: 'code', type: 'string', example: 'SAVE20', description: 'Coupon code to validate'),
                    new OA\Property(property: 'trip_id', type: 'integer', example: 1, description: 'Trip ID to validate coupon for'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Coupon is valid',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Coupon is valid'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'coupon', ref: '#/components/schemas/Coupon'),
                                new OA\Property(property: 'discount_amount', type: 'number', format: 'float', example: 5.00, description: 'Calculated discount amount'),
                                new OA\Property(property: 'final_price', type: 'number', format: 'float', example: 20.50, description: 'Trip price after discount'),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 404, description: 'Coupon not found'),
            new OA\Response(response: 422, description: 'Coupon validation failed'),
        ]
    )]
    public function validate(Request $request): JsonResponse
    {
        $request->validate([
            'code' => 'required|string',
            'trip_id' => 'required|exists:trips,id',
        ]);

        $trip = Trip::findOrFail($request->trip_id);
        $coupon = $this->couponService->validateCoupon(
            $request->code,
            $trip->base_price,
            $trip->vehicle_type_id,
            $request->user()
        );

        $discount = $this->couponService->calculateDiscount($coupon, $trip->base_price);

        return ApiResponse::success([
            'coupon' => new CouponResource($coupon),
            'discount_amount' => $discount,
            'final_price' => max(0, $trip->base_price - $discount),
        ], 'Coupon is valid');
    }

    #[OA\Post(
        path: '/trips/{trip}/apply-coupon',
        summary: 'Apply coupon to trip',
        description: 'Applies a validated coupon code to a trip. Updates trip with discount amount and final price. Coupon must be valid and applicable to the trip.',
        tags: ['Coupons'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'trip', in: 'path', required: true, description: 'Trip ID', schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['code'],
                properties: [
                    new OA\Property(property: 'code', type: 'string', example: 'SAVE20', description: 'Coupon code to apply'),
                ]
            )
        ),
        responses: [
            new OA\Response(
                response: 200,
                description: 'Coupon applied successfully',
                content: new OA\JsonContent(
                    properties: [
                        new OA\Property(property: 'success', type: 'boolean', example: true),
                        new OA\Property(property: 'message', type: 'string', example: 'Coupon applied successfully'),
                        new OA\Property(
                            property: 'data',
                            type: 'object',
                            properties: [
                                new OA\Property(property: 'coupon', ref: '#/components/schemas/Coupon'),
                                new OA\Property(property: 'discount_amount', type: 'number', format: 'float'),
                                new OA\Property(property: 'final_price', type: 'number', format: 'float'),
                                new OA\Property(property: 'trip', ref: '#/components/schemas/Trip'),
                            ]
                        ),
                    ]
                )
            ),
            new OA\Response(response: 404, description: 'Trip or coupon not found'),
            new OA\Response(response: 422, description: 'Coupon validation failed'),
        ]
    )]
    public function apply(ApplyCouponRequest $request, Trip $trip): JsonResponse
    {
        $result = $this->couponService->applyCoupon($trip, $request->code);

        return ApiResponse::success($result, 'Coupon applied successfully');
    }

    #[OA\Get(
        path: '/admin/coupons',
        summary: 'Get all coupons (Admin)',
        tags: ['Coupons'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Coupons retrieved successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function adminIndex(Request $request): JsonResponse
    {
        $perPage = $request->get('limit', 15);
        $coupons = $this->couponService->getAll((int) $perPage);

        return ApiResponse::success(
            new CouponCollection($coupons),
            'Coupons retrieved successfully'
        );
    }

    #[OA\Post(
        path: '/admin/coupons',
        summary: 'Create coupon (Admin)',
        tags: ['Coupons'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 201, description: 'Coupon created successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function store(StoreCouponRequest $request): JsonResponse
    {
        $data = $request->validated();
        $data['created_by'] = $request->user()->id;

        $coupon = $this->couponService->create($data);

        return ApiResponse::success(
            new CouponResource($coupon),
            'Coupon created successfully',
            201
        );
    }

    #[OA\Get(
        path: '/admin/coupons/{id}',
        summary: 'Get coupon by ID (Admin)',
        tags: ['Coupons'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Coupon retrieved successfully'),
            new OA\Response(response: 404, description: 'Coupon not found'),
        ]
    )]
    public function show(Coupon $coupon): JsonResponse
    {
        $coupon = $this->couponService->getById($coupon->id);
        $stats = $this->couponService->getUsageStats($coupon);

        return ApiResponse::success([
            'coupon' => new CouponResource($coupon),
            'usage_stats' => $stats,
        ], 'Coupon retrieved successfully');
    }

    #[OA\Put(
        path: '/admin/coupons/{id}',
        summary: 'Update coupon (Admin)',
        tags: ['Coupons'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Coupon updated successfully'),
        ]
    )]
    public function update(StoreCouponRequest $request, Coupon $coupon): JsonResponse
    {
        $coupon = $this->couponService->update($coupon, $request->validated());

        return ApiResponse::success(
            new CouponResource($coupon),
            'Coupon updated successfully'
        );
    }

    #[OA\Delete(
        path: '/admin/coupons/{id}',
        summary: 'Delete coupon (Admin)',
        tags: ['Coupons'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Coupon deleted successfully'),
        ]
    )]
    public function destroy(Coupon $coupon): JsonResponse
    {
        $this->couponService->delete($coupon);

        return ApiResponse::success(null, 'Coupon deleted successfully');
    }
}
