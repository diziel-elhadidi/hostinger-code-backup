<?php

namespace App\Services\Store;

use App\Enums\Order\Status as OrderStatus;
use App\Models\Cart;
use App\Models\Order;
use App\Models\User;
use App\Services\Payment\CouponService;
use App\Traits\HandlesPagination;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class OrderService
{
    use HandlesPagination;

    public function __construct(
        private readonly ProductService $productService,
        private readonly CouponService $couponService
    ) {}

    /**
     * Create a new order for a user (direct checkout with item list).
     *
     * @param  array<int, array{product_id: int, quantity: int}>  $items
     */
    public function createOrder(
        int $userId,
        array $items,
        ?string $shippingAddress = null,
        ?string $phone = null,
        ?string $notes = null,
        ?string $couponCode = null
    ): Order {
        return DB::transaction(function () use ($userId, $items, $shippingAddress, $phone, $notes, $couponCode) {
            [$orderItems, $subtotal] = $this->buildLinesFromRequestItems($items);

            return $this->placeOrder(
                $userId,
                $orderItems,
                $subtotal,
                $couponCode !== null && $couponCode !== '' ? trim($couponCode) : null,
                $shippingAddress,
                $phone,
                $notes
            );
        });
    }

    /**
     * Checkout from persisted cart (سلة المشتريات).
     *
     * @param  array{shipping_address?: string|null, phone?: string|null, notes?: string|null, coupon_code?: string|null}  $checkout
     */
    public function checkoutFromCart(User $user, array $checkout): Order
    {
        return DB::transaction(function () use ($user, $checkout) {
            $cart = Cart::query()
                ->where('user_id', $user->id)
                ->lockForUpdate()
                ->with('items')
                ->first();

            if (! $cart || $cart->items->isEmpty()) {
                throw new \InvalidArgumentException(__('messages.cart_empty'));
            }

            $items = $cart->items->map(fn ($i) => [
                'product_id' => (int) $i->product_id,
                'quantity' => (int) $i->quantity,
            ])->all();

            [$orderItems, $subtotal] = $this->buildLinesFromRequestItems($items);

            $code = $checkout['coupon_code'] ?? $cart->coupon_code;
            if (is_string($code)) {
                $code = trim($code);
            }
            if ($code === '') {
                $code = null;
            }

            $order = $this->placeOrder(
                $user->id,
                $orderItems,
                $subtotal,
                $code,
                $checkout['shipping_address'] ?? null,
                $checkout['phone'] ?? null,
                $checkout['notes'] ?? null
            );

            $cart->items()->delete();
            $cart->update(['coupon_code' => null]);

            return $order;
        });
    }

    /**
     * @param  array<int, array{product_id: int, quantity: int}>  $items
     * @return array{0: array<int, array<string, mixed>>, 1: float}
     */
    private function buildLinesFromRequestItems(array $items): array
    {
        $orderItems = [];
        $subtotal = 0.0;

        foreach ($items as $item) {
            $product = $this->productService->getActiveById((int) $item['product_id']);
            $quantity = (int) $item['quantity'];

            if ($quantity < 1) {
                continue;
            }

            if ($product->stock_quantity > 0 && ! $product->isInStock($quantity)) {
                throw new \InvalidArgumentException(__('messages.product_out_of_stock', ['name' => $product->name_en]));
            }

            $unitPrice = (float) $product->price;
            $itemTotal = $unitPrice * $quantity;
            $subtotal += $itemTotal;

            $orderItems[] = [
                'product_id' => $product->id,
                'quantity' => $quantity,
                'unit_price' => $unitPrice,
                'total_price' => $itemTotal,
            ];
        }

        if ($orderItems === []) {
            throw new \InvalidArgumentException(__('messages.order_items_required'));
        }

        return [$orderItems, round($subtotal, 2)];
    }

    /**
     * @param  array<int, array<string, mixed>>  $orderItems
     */
    private function placeOrder(
        int $userId,
        array $orderItems,
        float $subtotal,
        ?string $couponCode,
        ?string $shippingAddress,
        ?string $phone,
        ?string $notes
    ): Order {
        $user = User::query()->findOrFail($userId);

        $discount = 0.0;
        $coupon = null;
        if ($couponCode !== null) {
            $coupon = $this->couponService->validateCouponForStore($couponCode, $subtotal, $user, true);
            $discount = $this->couponService->calculateDiscount($coupon, $subtotal);
        }

        $total = max(0, round($subtotal - $discount, 2));

        $order = Order::query()->create([
            'user_id' => $userId,
            'status' => OrderStatus::Pending,
            'subtotal_amount' => $subtotal,
            'discount_amount' => round($discount, 2),
            'coupon_id' => $coupon?->id,
            'total_amount' => $total,
            'shipping_address' => $shippingAddress,
            'phone' => $phone,
            'notes' => $notes,
        ]);

        foreach ($orderItems as $itemData) {
            $order->items()->create($itemData);
        }

        if ($coupon !== null) {
            $this->couponService->recordOrderUsage($user, $coupon, $order, round($discount, 2));
        }

        return $order->load(['items.product', 'user', 'coupon']);
    }

    /**
     * Get all orders for admin with pagination.
     */
    public function getAdminOrders(?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = Order::query()
            ->with(['user', 'items.product', 'coupon'])
            ->latest();

        if (request()->filled('status')) {
            $query->where('status', request()->get('status'));
        }
        if (request()->filled('user_id')) {
            $query->where('user_id', request()->get('user_id'));
        }

        return $query->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Get user's orders.
     */
    public function getUserOrders(int $userId, ?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        return Order::query()
            ->where('user_id', $userId)
            ->with(['items.product', 'coupon'])
            ->latest()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Get order by ID.
     */
    public function getById(int $id): Order
    {
        $order = Order::query()->with(['user', 'items.product', 'coupon'])->find($id);

        if (! $order) {
            throw new \Illuminate\Database\Eloquent\ModelNotFoundException(__('messages.order_not_found'));
        }

        return $order;
    }

    /**
     * Update order status (admin).
     */
    public function updateStatus(Order $order, OrderStatus $status): Order
    {
        $order->update(['status' => $status]);
        $order->refresh();

        return $order->load(['items.product', 'user', 'coupon']);
    }

    /**
     * Cancel order (user - only if pending).
     */
    public function cancelOrder(Order $order): Order
    {
        if (! $order->canBeCancelled()) {
            throw new \InvalidArgumentException(__('messages.order_cannot_be_cancelled'));
        }

        $order->update(['status' => OrderStatus::Cancelled]);
        $order->refresh();

        return $order->load(['items.product', 'user', 'coupon']);
    }
}
