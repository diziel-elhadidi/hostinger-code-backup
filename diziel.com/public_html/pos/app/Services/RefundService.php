<?php

namespace App\Services;

use App\Events\RefundCompleted as RefundCompletedEvent;
use App\Models\Customer;
use App\Services\ActivityLogService;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Refund;
use App\Models\RefundItem;
use App\Models\RefundPayment;
use App\Models\StockMovement;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class RefundService
{
    public function __construct(
        private readonly InventoryBalanceService $balances,
        private readonly FifoCostingService $fifoCosting
    ) {}

    public function createRefund(string $orderId, array $data, User $user): Refund
    {
        $refund = DB::transaction(function () use ($orderId, $data, $user) {

            // Lock the order row for the duration of the transaction.
            // Any concurrent refund request for the same order will block here,
            // preventing two requests from both passing the double-refund check.
            $order = Order::where('vendor_id', $user->vendor_id)
                ->whereIn('status', ['paid', 'partially_refunded'])
                ->lockForUpdate()
                ->find($orderId);

            if (! $order) {
                throw ValidationException::withMessages([
                    'order_id' => ['Order not found or is not eligible for a refund.'],
                ]);
            }

            // Eager-load product on each item to avoid N+1 queries in restoreStock.
            $orderItems = $order->items()->with('product')->get()->keyBy('id');

            $this->validateItemsBelongToOrder($data['items'], $orderItems);

            // Build a map of how much has already been refunded per order_item.
            // Scoped to completed refunds only — rejected/pending don't count.
            $alreadyRefunded = $this->loadAlreadyRefunded($orderItems->keys()->all());

            $refundLines = $this->resolveRefundLines(
                $data['items'],
                $orderItems,
                $alreadyRefunded,
            );

            $total = $refundLines->sum('amount');

            $refund = Refund::create([
                'vendor_id' => $user->vendor_id,
                'order_id'  => $order->id,
                'user_id'   => $user->id,
                'shift_id'  => $data['shift_id'] ?? null,
                'reason'    => $data['reason'],
                'total'     => $total,
                'status'    => 'completed',
            ]);

            $this->createRefundItems($refund, $refundLines);

            RefundPayment::create([
                'refund_id' => $refund->id,
                'method'    => $data['payment_method'],
                'amount'    => $total,
            ]);

            $warehouseId = $this->resolveWarehouseId($order->vendor_id, $order->branch_id);
            $this->restoreStock($refund, $refundLines, $orderItems, $order, $warehouseId, $user->id);

            $this->updateOrderStatus($order, $orderItems);

            if ($order->customer_id) {
                Customer::where('id', $order->customer_id)
                    ->where('total_spent', '>=', $total)
                    ->decrement('total_spent', $total);
            }

            return $refund->load(['items.orderItem', 'payments', 'user']);
        });

        // Fire AFTER commit — never fires on rollback.
        RefundCompletedEvent::dispatch($refund);
        app(ActivityLogService::class)->log('orders.refund', $refund, $user);

        return $refund;
    }

    // ─────────────────────────────────────────────
    // Private steps
    // ─────────────────────────────────────────────

    private function validateItemsBelongToOrder(array $items, Collection $orderItems): void
    {
        foreach ($items as $item) {
            if (! $orderItems->has($item['order_item_id'])) {
                throw ValidationException::withMessages([
                    'items' => ["Order item {$item['order_item_id']} does not belong to this order."],
                ]);
            }
        }
    }

    /**
     * Returns total quantity already refunded per order_item_id.
     * Only completed refunds are counted.
     */
    private function loadAlreadyRefunded(array $orderItemIds): Collection
    {
        return RefundItem::whereIn('order_item_id', $orderItemIds)
            ->whereHas('refund', fn ($q) => $q->where('status', 'completed'))
            ->selectRaw('order_item_id, SUM(quantity) as refunded_qty')
            ->groupBy('order_item_id')
            ->pluck('refunded_qty', 'order_item_id');
    }

    /**
     * Validate each requested item against remaining refundable quantity,
     * then build the lines (quantity + calculated amount) used for all subsequent writes.
     */
    private function resolveRefundLines(array $items, Collection $orderItems, Collection $alreadyRefunded): Collection
    {
        return collect($items)->map(function ($item) use ($orderItems, $alreadyRefunded) {
            $orderItem        = $orderItems[$item['order_item_id']];
            $alreadyQty       = (float) ($alreadyRefunded[$orderItem->id] ?? 0);
            $remainingQty     = (float) $orderItem->quantity - $alreadyQty;
            $requestedQty     = (float) $item['quantity'];

            if ($requestedQty > $remainingQty + 0.0001) {
                throw ValidationException::withMessages([
                    'items' => [
                        "Cannot refund {$requestedQty} of \"{$orderItem->product_name}\". "
                        . "Remaining refundable quantity: {$remainingQty}.",
                    ],
                ]);
            }

            // Proportional amount: keep discount distribution consistent with original sale.
            $unitRefundAmount = (float) $orderItem->total / (float) $orderItem->quantity;
            $amount           = round($unitRefundAmount * $requestedQty, 2);

            return [
                'order_item_id' => $orderItem->id,
                'quantity'      => $requestedQty,
                'amount'        => $amount,
                'product'       => $orderItem,
            ];
        });
    }

    private function createRefundItems(Refund $refund, Collection $lines): void
    {
        foreach ($lines as $line) {
            RefundItem::create([
                'refund_id'     => $refund->id,
                'order_item_id' => $line['order_item_id'],
                'quantity'      => $line['quantity'],
                'amount'        => $line['amount'],
            ]);
        }
    }

    private function restoreStock(Refund $refund, Collection $lines, Collection $orderItems, Order $order, string $warehouseId, string $userId): void
    {
        foreach ($lines as $line) {
            $orderItem = $orderItems[$line['order_item_id']];

            $product = $orderItem->product;

            if (! $product || ! $product->track_stock) {
                continue;
            }

            // FIFO refund policy: restore as a fresh inbound layer at original sold unit_cost.
            $unitCost = (float) ($orderItem->unit_cost ?? 0);
            if ($unitCost <= 0) {
                $unitCost = $this->balances->averageCost($warehouseId, $product->id);
            }
            ['before' => $before, 'after' => $after] = $this->balances->apply(
                $order->vendor_id,
                $order->branch_id,
                $warehouseId,
                $product->id,
                (float) $line['quantity'],
                $unitCost
            );

            $this->fifoCosting->addLayer(
                $order->vendor_id,
                $order->branch_id,
                $warehouseId,
                $product->id,
                (float) $line['quantity'],
                $unitCost,
                Refund::class,
                $refund->id
            );

            StockMovement::create([
                'vendor_id'       => $order->vendor_id,
                'branch_id'       => $order->branch_id,
                'warehouse_id'    => $warehouseId,
                'product_id'      => $product->id,
                'user_id'         => $userId,
                'type'            => 'return',
                'quantity'        => $line['quantity'],
                'quantity_before' => $before,
                'quantity_after'  => $after,
                'unit_cost'       => $unitCost,
                'total_cost'      => round((float) $line['quantity'] * $unitCost, 4),
                'avg_cost_after'  => $this->balances->averageCost($warehouseId, $product->id),
                'reference_type'  => Refund::class,
                'reference_id'    => $refund->id,
            ]);
        }
    }

    /**
     * Compare total sold vs total refunded across all completed refunds to set the right status.
     */
    private function updateOrderStatus(Order $order, Collection $orderItems): void
    {
        $totalSoldQty = $orderItems->sum('quantity');

        $totalRefundedQty = RefundItem::whereIn('order_item_id', $orderItems->keys())
            ->whereHas('refund', fn ($q) => $q->where('status', 'completed'))
            ->sum('quantity');

        $status = $totalRefundedQty >= $totalSoldQty ? 'refunded' : 'partially_refunded';

        $order->update(['status' => $status]);
    }

    private function resolveWarehouseId(string $vendorId, string $branchId): string
    {
        $warehouseId = Warehouse::where('vendor_id', $vendorId)
            ->where('branch_id', $branchId)
            ->where('is_default', true)
            ->value('id');

        if (! $warehouseId) {
            $warehouseId = Warehouse::where('vendor_id', $vendorId)
                ->where('branch_id', $branchId)
                ->value('id');
        }

        if (! $warehouseId) {
            throw ValidationException::withMessages([
                'warehouse_id' => ['No warehouse found for selected branch.'],
            ]);
        }

        return $warehouseId;
    }
}
