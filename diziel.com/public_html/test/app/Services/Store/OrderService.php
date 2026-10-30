<?php

namespace App\Services\Store;

use App\Enums\Order\Status as OrderStatus;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Traits\HandlesPagination;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class OrderService
{
    use HandlesPagination;

    /**
     * Create a new order for a user.
     *
     * @param  array<int, array{product_id: int, quantity: int}>  $items
     */
    public function createOrder(int $userId, array $items, ?string $shippingAddress = null, ?string $phone = null, ?string $notes = null): Order
    {
        return DB::transaction(function () use ($userId, $items, $shippingAddress, $phone, $notes) {
            $productService = app(ProductService::class);
            $totalAmount = 0;
            $orderItems = [];

            foreach ($items as $item) {
                $product = $productService->getActiveById($item['product_id']);
                $quantity = (int) $item['quantity'];

                if ($quantity < 1) {
                    continue;
                }

                // Optional: check stock
                if ($product->stock_quantity > 0 && ! $product->isInStock($quantity)) {
                    throw new \InvalidArgumentException(__('messages.product_out_of_stock', ['name' => $product->name_en]));
                }

                $unitPrice = (float) $product->price;
                $itemTotal = $unitPrice * $quantity;
                $totalAmount += $itemTotal;

                $orderItems[] = [
                    'product_id' => $product->id,
                    'quantity' => $quantity,
                    'unit_price' => $unitPrice,
                    'total_price' => $itemTotal,
                ];
            }

            if (empty($orderItems)) {
                throw new \InvalidArgumentException(__('messages.order_items_required'));
            }

            $order = Order::create([
                'user_id' => $userId,
                'status' => OrderStatus::Pending,
                'total_amount' => $totalAmount,
                'shipping_address' => $shippingAddress,
                'phone' => $phone,
                'notes' => $notes,
            ]);

            foreach ($orderItems as $itemData) {
                $order->items()->create($itemData);
            }

            return $order->load(['items.product', 'user']);
        });
    }

    /**
     * Get all orders for admin with pagination.
     */
    public function getAdminOrders(?int $perPage = null): LengthAwarePaginator
    {
        $pagination = $this->getPaginationParams($perPage);

        $query = Order::query()
            ->with(['user', 'items.product'])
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
            ->with(['items.product'])
            ->latest()
            ->paginate($pagination['perPage'], ['*'], 'page', $pagination['page']);
    }

    /**
     * Get order by ID.
     */
    public function getById(int $id): Order
    {
        $order = Order::with(['user', 'items.product'])->find($id);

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

        return $order->load(['items.product', 'user']);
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

        return $order->load(['items.product', 'user']);
    }
}
