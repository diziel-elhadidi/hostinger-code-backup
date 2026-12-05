<?php

namespace App\Services;

use App\Events\LowStockDetected;
use App\Events\OrderCreated;
use App\Models\Branch;
use App\Models\Customer;
use App\Models\Vendor;
use App\Services\ActivityLogService;
use App\Support\OrderFulfillmentStatus;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Product;
use App\Models\StockMovement;
use App\Models\User;
use App\Models\Warehouse;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class OrderService
{
    public function __construct(
        private readonly InventoryBalanceService $balances,
        private readonly FifoCostingService $fifoCosting
    ) {}

    public function createOrder(array $data, User $user): array
    {
        $vendorId = $user->vendor_id;
        $branchId = (string) $data['branch_id'];
        $warehouseId = (string) $data['warehouse_id'];
        $this->assertBranchAndWarehouse($vendorId, $branchId, $warehouseId);

        $user->loadMissing('vendor');

        $result = DB::transaction(function () use ($data, $user, $vendorId, $branchId, $warehouseId) {
            $products    = $this->loadProducts($data['items'], $vendorId);
            $this->checkStock($data['items'], $products, $warehouseId);
            $amounts     = $this->calculateAmounts($data['items'], $products, $data);

            $paymentsTotal = round(collect($data['payments'])->sum('amount'), 2);
            if ($paymentsTotal < $amounts['total']) {
                throw ValidationException::withMessages([
                    'payments' => ["Payment total ({$paymentsTotal}) is less than order total ({$amounts['total']})."],
                ]);
            }

            $order = $this->createOrderRecord($data, $user, $branchId, $warehouseId, $amounts);

            if (! empty($data['customer_id'])) {
                Customer::where('id', $data['customer_id'])->increment('total_spent', $amounts['total']);
            }

            $movementResult = $this->createStockMovements($order, $data['items'], $products, $branchId, $warehouseId, $user->id);
            $this->createOrderItems($order, $data['items'], $products, $movementResult['lineCosts']);
            $this->createPayments($order, $data['payments']);
            $this->syncOrderItemFifoConsumption($order, $movementResult['consumptionRows']);

            $order->load(['items', 'payments', 'customer', 'user']);

            return [
                'order'              => $order,
                'change'             => round($paymentsTotal - $amounts['total'], 2),
                'low_stock_products' => $movementResult['lowStockProducts'],
            ];
        });

        // Fire events AFTER commit so a rollback never triggers notifications.
        OrderCreated::dispatch($result['order']);
        app(ActivityLogService::class)->log('orders.create', $result['order'], $user);

        foreach ($result['low_stock_products'] as [$product, $stockAfter]) {
            LowStockDetected::dispatch($product, $branchId, $stockAfter);
        }

        return $result;
    }

    // ─────────────────────────────────────────────
    // Private steps
    // ─────────────────────────────────────────────

    private function loadProducts(array $items, string $vendorId): Collection
    {
        $ids = collect($items)->pluck('product_id')->unique()->sort()->values();

        $products = Product::whereIn('id', $ids)
            ->where('vendor_id', $vendorId)
            ->orderBy('id')   // consistent lock order — prevents deadlocks between concurrent transactions
            ->lockForUpdate() // exclusive row lock held until transaction commits
            ->get()
            ->keyBy('id');

        $missing = $ids->diff($products->keys());
        if ($missing->isNotEmpty()) {
            throw ValidationException::withMessages([
                'items' => ["Products not found: {$missing->implode(', ')}"],
            ]);
        }

        return $products;
    }

    /**
     * Check stock availability and return current levels.
     *
     * Uses sharedLock() on the SUM to force a current read in MySQL REPEATABLE READ.
     * Without this, a transaction that started before a concurrent one committed
     * would still see the old snapshot and pass the stock check incorrectly.
     *
     */
    private function checkStock(array $items, Collection $products, string $warehouseId): void
    {
        foreach ($items as $item) {
            $product = $products[$item['product_id']];

            if (! $product->track_stock) {
                continue;
            }

            $current = $this->balances->onHand($warehouseId, $product->id);

            if ($current < $item['quantity']) {
                throw ValidationException::withMessages([
                    'items' => [
                        "Insufficient stock for \"{$product->name}\". "
                        . "Available: {$current}, requested: {$item['quantity']}.",
                    ],
                ]);
            }
        }
    }

    private function calculateAmounts(array $items, Collection $products, array $data): array
    {
        $subtotal = 0;

        foreach ($items as $item) {
            $product      = $products[$item['product_id']];
            $itemDiscount = $item['discount'] ?? 0;
            $subtotal    += round(max(0, ($product->price - $itemDiscount) * $item['quantity']), 2);
        }
        $subtotal = round($subtotal, 2);

        $orderDiscount = round($data['discount'] ?? 0, 2);
        $taxRate       = $data['tax_rate'] ?? 0;
        $taxable       = round(max(0, $subtotal - $orderDiscount), 2);
        $tax           = round($taxable * ($taxRate / 100), 2);
        $total         = round($taxable + $tax, 2);

        return compact('subtotal', 'tax', 'total') + ['discount' => $orderDiscount];
    }

    private function createOrderRecord(array $data, User $user, string $branchId, string $warehouseId, array $amounts, string $channel = 'pos'): Order
    {
        return Order::create([
            'vendor_id'        => $user->vendor_id,
            'branch_id'        => $branchId,
            'warehouse_id'     => $warehouseId,
            'shift_id'         => $data['shift_id'] ?? null,
            'user_id'          => $user->id,
            'customer_id'      => $data['customer_id'] ?? null,
            'reference'        => $this->generateReference($user->vendor_id),
            'channel'          => $channel,
            'status'           => 'paid',
            'fulfillment_status' => $this->resolveInitialFulfillmentStatus($user),
            'subtotal'         => $amounts['subtotal'],
            'discount'         => $amounts['discount'],
            'tax'              => $amounts['tax'],
            'total'            => $amounts['total'],
            'note'             => $data['note'] ?? null,
            'customer_name'    => $data['customer_name'] ?? null,
            'customer_phone'   => $data['customer_phone'] ?? null,
            'customer_email'   => $data['customer_email'] ?? null,
            'shipping_address' => $data['shipping_address'] ?? null,
            'paid_at'          => now(),
        ]);
    }

    private function createOrderItems(Order $order, array $items, Collection $products, array $lineCosts): void
    {
        foreach ($items as $index => $item) {
            $product      = $products[$item['product_id']];
            $itemDiscount = $item['discount'] ?? 0;
            $lineQty = (float) $item['quantity'];
            $lineCost = $lineCosts[$index] ?? ['unit_cost' => 0.0, 'total_cost' => 0.0];

            OrderItem::create([
                'order_id'     => $order->id,
                'product_id'   => $product->id,
                'product_name' => $product->name,
                'unit_price'   => $product->price,
                'quantity'     => $item['quantity'],
                'discount'     => $itemDiscount,
                'total'        => round(max(0, ($product->price - $itemDiscount) * $item['quantity']), 2),
                'unit_cost'    => (float) $lineCost['unit_cost'],
                'cost_of_goods_sold' => (float) $lineCost['total_cost'],
            ]);
        }
    }

    private function createPayments(Order $order, array $payments): void
    {
        foreach ($payments as $payment) {
            Payment::create([
                'vendor_id' => $order->vendor_id,
                'order_id'  => $order->id,
                'method'    => $payment['method'],
                'amount'    => $payment['amount'],
                'status'    => 'completed',
                'paid_at'   => now(),
            ]);
        }
    }

    /**
     * @param  array<string, float|null> $stockLevels  pre-computed from checkStock
     * @return array<int, array{0: Product, 1: float}>  products that fell to/below threshold
     */
    private function createStockMovements(
        Order $order,
        array $items,
        Collection $products,
        string $branchId,
        string $warehouseId,
        string $userId,
    ): array {
        $lowStockProducts = [];
        $lineCosts = [];
        $consumptionRows = [];

        foreach ($items as $index => $item) {
            $product = $products[$item['product_id']];

            if (! $product->track_stock) {
                $lineCosts[$index] = ['unit_cost' => 0.0, 'total_cost' => 0.0];
                continue;
            }

            $fifoCost = $this->fifoCosting->consumeOutbound(
                $order->vendor_id,
                $warehouseId,
                $product->id,
                (float) $item['quantity'],
                $order->id
            );
            $lineCosts[$index] = $fifoCost;
            ['before' => $before, 'after' => $after] = $this->balances->apply(
                $order->vendor_id,
                $branchId,
                $warehouseId,
                $product->id,
                -(float) $item['quantity']
            );

            $movement = StockMovement::create([
                'vendor_id'       => $order->vendor_id,
                'branch_id'       => $branchId,
                'warehouse_id'    => $warehouseId,
                'product_id'      => $product->id,
                'user_id'         => $userId,
                'type'            => 'sale',
                'quantity'        => -$item['quantity'],
                'quantity_before' => $before,
                'quantity_after'  => $after,
                'unit_cost'       => $fifoCost['unit_cost'],
                'total_cost'      => $fifoCost['total_cost'],
                'avg_cost_after'  => $this->balances->averageCost($warehouseId, $product->id),
                'reference_type'  => Order::class,
                'reference_id'    => $order->id,
            ]);

            $this->fifoCosting->recordConsumptionBatches(
                $order->vendor_id,
                $warehouseId,
                $product->id,
                $fifoCost['batches'] ?? [],
                $order->id,
                null,
                $movement->id
            );
            $consumptionRows[$index] = [
                'product_id' => $product->id,
                'movement_id' => $movement->id,
            ];

            if ($product->low_stock_threshold !== null && $after <= $product->low_stock_threshold) {
                $lowStockProducts[] = [$product, $after];
            }
        }

        return [
            'lowStockProducts' => $lowStockProducts,
            'lineCosts' => $lineCosts,
            'consumptionRows' => $consumptionRows,
        ];
    }

    private function syncOrderItemFifoConsumption(Order $order, array $consumptionRows): void
    {
        $orderItems = OrderItem::where('order_id', $order->id)->get()->groupBy('product_id');
        foreach ($consumptionRows as $row) {
            $orderItemId = $orderItems[$row['product_id']]->first()?->id ?? null;
            if (! $orderItemId) {
                continue;
            }

            \App\Models\InventoryCostLayerConsumption::where('stock_movement_id', $row['movement_id'])
                ->whereNull('order_item_id')
                ->update(['order_item_id' => $orderItemId]);
        }
    }

    private function resolveInitialFulfillmentStatus(User $user): string
    {
        $vendor = $user->vendor;
        if (! $vendor instanceof Vendor) {
            return OrderFulfillmentStatus::PREPARING;
        }

        $raw = $vendor->default_order_status;

        return OrderFulfillmentStatus::isValid($raw) ? $raw : OrderFulfillmentStatus::PREPARING;
    }

    private function generateReference(string $vendorId): string
    {
        do {
            $reference = 'ORD-' . now()->format('ymd') . '-' . strtoupper(Str::random(4));
        } while (Order::where('vendor_id', $vendorId)->where('reference', $reference)->exists());

        return $reference;
    }

    private function assertBranchAndWarehouse(string $vendorId, string $branchId, string $warehouseId): void
    {
        $branchExists = Branch::where('id', $branchId)
            ->where('vendor_id', $vendorId)
            ->exists();
        if (! $branchExists) {
            throw ValidationException::withMessages([
                'branch_id' => ['The selected branch is invalid.'],
            ]);
        }

        $warehouseExists = Warehouse::where('id', $warehouseId)
            ->where('vendor_id', $vendorId)
            ->where('branch_id', $branchId)
            ->exists();
        if (! $warehouseExists) {
            throw ValidationException::withMessages([
                'warehouse_id' => ['The selected warehouse is invalid for the selected branch.'],
            ]);
        }
    }
}
