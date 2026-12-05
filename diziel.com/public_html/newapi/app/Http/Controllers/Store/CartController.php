<?php

namespace App\Http\Controllers\Store;

use App\Exceptions\Payment\CouponExpiredException;
use App\Exceptions\Payment\CouponMinimumAmountException;
use App\Exceptions\Payment\CouponNotApplicableException;
use App\Exceptions\Payment\CouponNotFoundException;
use App\Exceptions\Payment\CouponUsageLimitExceededException;
use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\Store\AddCartItemRequest;
use App\Http\Requests\Store\ApplyCartCouponRequest;
use App\Http\Requests\Store\CheckoutCartRequest;
use App\Http\Requests\Store\RemoveCartItemRequest;
use App\Http\Requests\Store\UpdateCartItemRequest;
use App\Http\Resources\Payment\CouponResource;
use App\Http\Resources\Store\CartItemResource;
use App\Http\Resources\Store\OrderResource;
use App\Models\CartItem;
use App\Services\Store\CartService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use OpenApi\Attributes as OA;

#[OA\Tag(name: 'Store Cart', description: 'سلة المشتريات — إضافة منتجات، كوبون، إتمام الشراء')]
class CartController extends Controller
{
    public function __construct(
        private readonly CartService $cartService
    ) {}

    #[OA\Get(
        path: '/cart',
        summary: 'Get current shopping cart',
        description: 'Returns cart lines, optional applied coupon code, subtotal, discount preview, and total (مثل شاشة سلة المشتريات).',
        tags: ['Store Cart'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Cart retrieved'),
            new OA\Response(response: 401, description: 'Unauthenticated'),
        ]
    )]
    public function show(Request $request): JsonResponse
    {
        $cart = $this->cartService->getOrCreateCart($request->user());
        $cart->load(['items.product']);
        $summary = $this->cartService->summarizeCart($cart);

        return ApiResponse::success([
            'cart_id' => $cart->id,
            'items' => CartItemResource::collection($cart->items),
            'coupon_code' => $cart->coupon_code,
            'subtotal' => $summary['subtotal'],
            'discount_amount' => $summary['discount_amount'],
            'total' => $summary['total'],
            'coupon' => $summary['coupon'] ? new CouponResource($summary['coupon']) : null,
        ], __('messages.cart_retrieved_successfully'));
    }

    #[OA\Post(
        path: '/cart/items',
        summary: 'Add product to cart',
        tags: ['Store Cart'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['product_id', 'quantity'],
                properties: [
                    new OA\Property(property: 'product_id', type: 'integer', example: 1),
                    new OA\Property(property: 'quantity', type: 'integer', example: 1, minimum: 1),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Item added'),
            new OA\Response(response: 422, description: 'Validation error'),
        ]
    )]
    public function addItem(AddCartItemRequest $request): JsonResponse
    {
        $data = $request->validated();
        $cart = $this->cartService->addItem(
            $request->user(),
            (int) $data['product_id'],
            (int) $data['quantity']
        );
        $summary = $this->cartService->summarizeCart($cart);

        return ApiResponse::success([
            'cart_id' => $cart->id,
            'items' => CartItemResource::collection($cart->items),
            'coupon_code' => $cart->coupon_code,
            'subtotal' => $summary['subtotal'],
            'discount_amount' => $summary['discount_amount'],
            'total' => $summary['total'],
            'coupon' => $summary['coupon'] ? new CouponResource($summary['coupon']) : null,
        ], __('messages.cart_item_added'));
    }

    #[OA\Patch(
        path: '/cart/items/{cartItem}',
        summary: 'Update cart line quantity',
        tags: ['Store Cart'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'cartItem', in: 'path', required: true, schema: new OA\Schema(type: 'integer')),
        ],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['quantity'],
                properties: [
                    new OA\Property(property: 'quantity', type: 'integer', minimum: 1, example: 2),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Updated'),
            new OA\Response(response: 403, description: 'Not your cart item'),
        ]
    )]
    public function updateItem(UpdateCartItemRequest $request, CartItem $cartItem): JsonResponse
    {
        $cart = $this->cartService->updateItemQuantity(
            $request->user(),
            $cartItem,
            (int) $request->validated()['quantity']
        );
        $summary = $this->cartService->summarizeCart($cart);

        return ApiResponse::success([
            'cart_id' => $cart->id,
            'items' => CartItemResource::collection($cart->items),
            'coupon_code' => $cart->coupon_code,
            'subtotal' => $summary['subtotal'],
            'discount_amount' => $summary['discount_amount'],
            'total' => $summary['total'],
            'coupon' => $summary['coupon'] ? new CouponResource($summary['coupon']) : null,
        ], __('messages.cart_updated'));
    }

    #[OA\Delete(
        path: '/cart/items/{cartItem}',
        summary: 'Remove line from cart',
        tags: ['Store Cart'],
        security: [['session' => []]],
        parameters: [
            new OA\Parameter(name: 'cartItem', in: 'path', required: true, schema: new OA\Schema(type: 'integer')),
        ],
        responses: [
            new OA\Response(response: 200, description: 'Removed'),
            new OA\Response(response: 403, description: 'Forbidden'),
        ]
    )]
    public function removeItem(RemoveCartItemRequest $request, CartItem $cartItem): JsonResponse
    {
        $cart = $this->cartService->removeItem($request->user(), $cartItem);
        $summary = $this->cartService->summarizeCart($cart);

        return ApiResponse::success([
            'cart_id' => $cart->id,
            'items' => CartItemResource::collection($cart->items),
            'coupon_code' => $cart->coupon_code,
            'subtotal' => $summary['subtotal'],
            'discount_amount' => $summary['discount_amount'],
            'total' => $summary['total'],
            'coupon' => $summary['coupon'] ? new CouponResource($summary['coupon']) : null,
        ], __('messages.cart_item_removed'));
    }

    #[OA\Post(
        path: '/cart/coupon',
        summary: 'Apply discount code to cart',
        description: 'Optional كود الخصم — يُحفظ على السلة ويُعاد احتساب الإجمالي. كوبونات نوعها "رحلات فقط" (مركبة محددة) لا تُقبل في المتجر.',
        tags: ['Store Cart'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            required: true,
            content: new OA\JsonContent(
                required: ['code'],
                properties: [
                    new OA\Property(property: 'code', type: 'string', example: 'SAVE10'),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 200, description: 'Coupon applied'),
            new OA\Response(response: 422, description: 'Invalid coupon'),
        ]
    )]
    public function applyCoupon(ApplyCartCouponRequest $request): JsonResponse
    {
        try {
            $cart = $this->cartService->applyCoupon($request->user(), $request->validated()['code']);
        } catch (CouponNotFoundException|CouponExpiredException|CouponMinimumAmountException|CouponNotApplicableException|CouponUsageLimitExceededException $e) {
            throw ValidationException::withMessages([
                'code' => [$e->getMessage()],
            ]);
        }

        $summary = $this->cartService->summarizeCart($cart);

        return ApiResponse::success([
            'cart_id' => $cart->id,
            'items' => CartItemResource::collection($cart->items),
            'coupon_code' => $cart->coupon_code,
            'subtotal' => $summary['subtotal'],
            'discount_amount' => $summary['discount_amount'],
            'total' => $summary['total'],
            'coupon' => $summary['coupon'] ? new CouponResource($summary['coupon']) : null,
        ], __('messages.cart_coupon_applied'));
    }

    #[OA\Delete(
        path: '/cart/coupon',
        summary: 'Remove coupon from cart',
        tags: ['Store Cart'],
        security: [['session' => []]],
        responses: [
            new OA\Response(response: 200, description: 'Coupon removed'),
        ]
    )]
    public function removeCoupon(Request $request): JsonResponse
    {
        $cart = $this->cartService->removeCoupon($request->user());
        $summary = $this->cartService->summarizeCart($cart);

        return ApiResponse::success([
            'cart_id' => $cart->id,
            'items' => CartItemResource::collection($cart->items),
            'coupon_code' => $cart->coupon_code,
            'subtotal' => $summary['subtotal'],
            'discount_amount' => $summary['discount_amount'],
            'total' => $summary['total'],
            'coupon' => null,
        ], __('messages.cart_coupon_removed'));
    }

    #[OA\Post(
        path: '/cart/checkout',
        summary: 'Complete purchase from cart (إتمام الشراء)',
        description: 'Creates an order from the current cart, records coupon usage if any, then clears the cart. Optional coupon_code overrides the saved cart coupon for this checkout only.',
        tags: ['Store Cart'],
        security: [['session' => []]],
        requestBody: new OA\RequestBody(
            content: new OA\JsonContent(
                properties: [
                    new OA\Property(property: 'shipping_address', type: 'string', nullable: true),
                    new OA\Property(property: 'phone', type: 'string', nullable: true),
                    new OA\Property(property: 'notes', type: 'string', nullable: true, description: 'مثلاً معلومات التوصيل / الوصيل'),
                    new OA\Property(property: 'coupon_code', type: 'string', nullable: true, description: 'Overrides cart coupon if sent'),
                ]
            )
        ),
        responses: [
            new OA\Response(response: 201, description: 'Order created'),
            new OA\Response(response: 422, description: 'Empty cart or invalid coupon'),
        ]
    )]
    public function checkout(CheckoutCartRequest $request): JsonResponse
    {
        try {
            $order = $this->cartService->checkout($request->user(), $request->validated());
        } catch (CouponNotFoundException|CouponExpiredException|CouponMinimumAmountException|CouponNotApplicableException|CouponUsageLimitExceededException $e) {
            throw ValidationException::withMessages([
                'coupon_code' => [$e->getMessage()],
            ]);
        } catch (\InvalidArgumentException $e) {
            throw ValidationException::withMessages([
                'cart' => [$e->getMessage()],
            ]);
        }

        return ApiResponse::created(
            new OrderResource($order),
            __('messages.order_created_successfully')
        );
    }
}
