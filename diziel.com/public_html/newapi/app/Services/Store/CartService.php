<?php

namespace App\Services\Store;

use App\Models\Cart;
use App\Models\CartItem;
use App\Models\User;
use App\Services\Payment\CouponService;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\DB;

class CartService
{
    public function __construct(
        private readonly ProductService $productService,
        private readonly CouponService $couponService,
        private readonly OrderService $orderService
    ) {}

    public function getOrCreateCart(User $user): Cart
    {
        return Cart::query()->firstOrCreate(
            ['user_id' => $user->id],
            ['coupon_code' => null]
        );
    }

    /**
     * @return array{subtotal: float, discount_amount: float, total: float, coupon: \App\Models\Coupon|null}
     */
    public function summarizeCart(Cart $cart): array
    {
        $cart->load(['items.product', 'user']);
        $subtotal = 0.0;
        foreach ($cart->items as $item) {
            $product = $item->product;
            if (! $product || ! $product->is_active) {
                continue;
            }
            $subtotal += (float) $product->price * (int) $item->quantity;
        }

        $coupon = null;
        $discount = 0.0;
        if ($cart->coupon_code) {
            try {
                $coupon = $this->couponService->validateCouponForStore(
                    $cart->coupon_code,
                    $subtotal,
                    $cart->user,
                    true
                );
                $discount = $this->couponService->calculateDiscount($coupon, $subtotal);
            } catch (\Throwable) {
                // Stale or invalid code on cart — show subtotal only (client can re-apply)
                $coupon = null;
                $discount = 0.0;
            }
        }

        return [
            'subtotal' => round($subtotal, 2),
            'discount_amount' => round($discount, 2),
            'total' => round(max(0, $subtotal - $discount), 2),
            'coupon' => $coupon,
        ];
    }

    public function addItem(User $user, int $productId, int $quantity): Cart
    {
        if ($quantity < 1) {
            throw new \InvalidArgumentException(__('messages.cart_quantity_invalid'));
        }

        $this->productService->getActiveById($productId);

        return DB::transaction(function () use ($user, $productId, $quantity) {
            $cart = $this->getOrCreateCart($user);
            $item = CartItem::query()
                ->where('cart_id', $cart->id)
                ->where('product_id', $productId)
                ->first();

            if ($item) {
                $item->update(['quantity' => $item->quantity + $quantity]);
            } else {
                $cart->items()->create([
                    'product_id' => $productId,
                    'quantity' => $quantity,
                ]);
            }

            return $cart->load(['items.product']);
        });
    }

    public function updateItemQuantity(User $user, CartItem $cartItem, int $quantity): Cart
    {
        if ($quantity < 1) {
            throw new \InvalidArgumentException(__('messages.cart_quantity_invalid'));
        }

        $cart = $this->getOrCreateCart($user);
        if ($cartItem->cart_id !== $cart->id) {
            throw new AuthorizationException;
        }

        $this->productService->getActiveById($cartItem->product_id);

        $cartItem->update(['quantity' => $quantity]);

        return $cart->load(['items.product']);
    }

    public function removeItem(User $user, CartItem $cartItem): Cart
    {
        $cart = $this->getOrCreateCart($user);
        if ($cartItem->cart_id !== $cart->id) {
            throw new AuthorizationException;
        }

        $cartItem->delete();

        return $cart->load(['items.product']);
    }

    public function applyCoupon(User $user, string $code): Cart
    {
        $cart = $this->getOrCreateCart($user);
        $cart->load('items');
        $subtotal = 0.0;
        foreach ($cart->items as $item) {
            $product = $this->productService->getActiveById($item->product_id);
            $subtotal += (float) $product->price * (int) $item->quantity;
        }

        $enforceMin = $cart->items->isNotEmpty();
        $this->couponService->validateCouponForStore($code, $subtotal, $user, $enforceMin);
        $cart->update(['coupon_code' => $code]);

        return $cart->fresh(['items.product']);
    }

    public function removeCoupon(User $user): Cart
    {
        $cart = $this->getOrCreateCart($user);
        $cart->update(['coupon_code' => null]);

        return $cart->load(['items.product']);
    }

    /**
     * @param  array{shipping_address?: string|null, phone?: string|null, notes?: string|null, coupon_code?: string|null}  $checkout
     */
    public function checkout(User $user, array $checkout): \App\Models\Order
    {
        return $this->orderService->checkoutFromCart($user, $checkout);
    }
}
