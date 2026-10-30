<?php

namespace App\Http\Controllers\Store;

use App\Enums\Order\Status as OrderStatus;
use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Store\StoreOrderRequest;
use App\Http\Requests\Store\UpdateOrderStatusRequest;
use App\Http\Resources\Store\OrderCollection;
use App\Http\Resources\Store\OrderResource;
use App\Exceptions\Payment\CouponExpiredException;
use App\Exceptions\Payment\CouponMinimumAmountException;
use App\Exceptions\Payment\CouponNotApplicableException;
use App\Exceptions\Payment\CouponNotFoundException;
use App\Exceptions\Payment\CouponUsageLimitExceededException;
use App\Models\Order;
use App\Services\Store\OrderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Orders', description: 'Store order management')]
class OrderController extends Controller
{
    public function __construct(
        private readonly OrderService $orderService
    ) {}

    #[OA\Post(
        path: '/orders',
        summary: 'Place order (User)',
        description: 'Create a new order. Requires authentication.',
        tags: ['Orders'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['items'],
                properties: [
                    new OA\Property(property: 'items', type: 'array', items: new OA\Items(
                        type: 'object',
                        required: ['product_id', 'quantity'],
                        properties: [
                            new OA\Property(property: 'product_id', type: 'integer', example: 1),
                            new OA\Property(property: 'quantity', type: 'integer', example: 2, minimum: 1),
                        ]
                    )),
                    new OA\Property(property: 'shipping_address', type: 'string', nullable: true, example: '123 Main St'),
                    new OA\Property(property: 'phone', type: 'string', nullable: true, example: '01234567890'),
                    new OA\Property(property: 'notes', type: 'string', nullable: true),
                    new OA\Property(property: 'coupon_code', type: 'string', nullable: true, description: 'Optional store coupon (not trip-only / vehicle-type coupons)'),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 201, description: 'Order created successfully'),
            new OA\Response(response: 401, description: 'Unauthenticated'),
            new OA\Response(response: 422, description: 'Validation failed'),
        ]
    )]
    public function store(StoreOrderRequest $request): JsonResponse
    {
        try {
            $data = $request->validated();
            $order = $this->orderService->createOrder(
                $request->user()->id,
                $data['items'],
                $data['shipping_address'] ?? null,
                $data['phone'] ?? null,
                $data['notes'] ?? null,
                $data['coupon_code'] ?? null
            );

            return ApiResponse::created(
                new OrderResource($order),
                __('messages.order_created_successfully')
            );
        } catch (CouponNotFoundException|CouponExpiredException|CouponMinimumAmountException|CouponNotApplicableException|CouponUsageLimitExceededException $e) {
            throw ValidationException::withMessages([
                'coupon_code' => [$e->getMessage()],
            ]);
        } catch (\InvalidArgumentException $e) {
            throw ValidationException::withMessages([
                'items' => [$e->getMessage()],
            ]);
        }
    }

    #[OA\Get(
        path: '/orders/my',
        summary: 'Get my orders',
        tags: ['Orders'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'limit', in: 'query', required: false, schema: new OA\Schema(type: 'integer', example: 15)),
            new OA\Parameter(name: 'page', in: 'query', required: false, schema: new OA\Schema(type: 'integer', example: 1)),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Orders retrieved successfully'),
            new OA\Response(response: 401, description: 'Unauthenticated'),
        ]
    )]
    public function myOrders(Request $request): JsonResponse
    {
        $perPage = $request->get('limit', 15);
        $orders = $this->orderService->getUserOrders($request->user()->id, (int) $perPage);

        return ApiResponse::success(
            new OrderCollection($orders),
            __('messages.orders_retrieved_successfully')
        );
    }

    #[OA\Get(
        path: '/orders/{id}',
        summary: 'Get order by ID',
        tags: ['Orders'],
        security: [['session' => []]],
        parameters: [new OA\Parameter(name: 'id', in: 'path', required: true, schema: new OA\Schema(type: 'integer'))],
        responses: [
            new OA\Response(response: 200, description: 'Order retrieved successfully'),
            new OA\Response(response: 403, description: 'Forbidden - own orders only'),
            new OA\Response(response: 404, description: 'Order not found'),
        ]
    )]
    public function show(Order $order): JsonResponse
    {
        if ($order->user_id !== auth()->id() && ! auth()->user()->isSuperAdmin()) {
            return ApiResponse::forbidden();
        }

        $order = $this->orderService->getById($order->id);

        return ApiResponse::success(
            new OrderResource($order),
            __('messages.order_retrieved_successfully')
        );
    }

    #[OA\Post(
        path: '/orders/{id}/cancel',
        summary: 'Cancel order (User - pending only)',
        tags: ['Orders'],
        security: [['session' => []]],
        parameters: [new OA\Parameter(name: 'id', in: 'path', required: true, schema: new OA\Schema(type: 'integer'))],
        responses: [
            new OA\Response(response: 200, description: 'Order cancelled successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 422, description: 'Order cannot be cancelled'),
        ]
    )]
    public function cancel(Order $order): JsonResponse
    {
        if ($order->user_id !== auth()->id()) {
            return ApiResponse::forbidden();
        }

        try {
            $order = $this->orderService->cancelOrder($order);

            return ApiResponse::success(
                new OrderResource($order),
                __('messages.order_cancelled_successfully')
            );
        } catch (\InvalidArgumentException $e) {
            return ApiResponse::error($e->getMessage(), null, 422);
        }
    }

    #[OA\Get(
        path: '/admin/orders',
        summary: 'Get all orders (Admin)',
        tags: ['Orders'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'limit', in: 'query', required: false, schema: new OA\Schema(type: 'integer', example: 15)),
            new OA\Parameter(name: 'page', in: 'query', required: false, schema: new OA\Schema(type: 'integer')),
            new OA\Parameter(name: 'status', in: 'query', required: false, schema: new OA\Schema(type: 'string', enum: ['pending', 'confirmed', 'processing', 'completed', 'cancelled'])),
            new OA\Parameter(name: 'user_id', in: 'query', required: false, schema: new OA\Schema(type: 'integer')),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Orders retrieved successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function adminIndex(Request $request): JsonResponse
    {
        $perPage = $request->get('limit', 15);
        $orders = $this->orderService->getAdminOrders((int) $perPage);

        return ApiResponse::success(
            new OrderCollection($orders),
            __('messages.orders_retrieved_successfully')
        );
    }

    #[OA\Put(
        path: '/admin/orders/{id}/status',
        summary: 'Update order status (Admin)',
        tags: ['Orders'],
        security: [['session' => []]],
        parameters: [new OA\Parameter(name: 'id', in: 'path', required: true, schema: new OA\Schema(type: 'integer'))],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['status'],
                properties: [
                    new OA\Property(property: 'status', type: 'string', enum: ['pending', 'confirmed', 'processing', 'completed', 'cancelled'], example: 'confirmed'),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Order status updated successfully'),
            new OA\Response(response: 403, description: 'Forbidden'),
            new OA\Response(response: 404, description: 'Order not found'),
        ]
    )]
    public function updateStatus(UpdateOrderStatusRequest $request, Order $order): JsonResponse
    {
        $status = OrderStatus::from($request->validated()['status']);
        $order = $this->orderService->updateStatus($order, $status);

        return ApiResponse::success(
            new OrderResource($order),
            __('messages.order_status_updated_successfully')
        );
    }
}
