<?php

namespace App\Services;

use App\Events\LowStockDetected;
use App\Events\OrderCreated;
use App\Models\Branch;
use App\Models\Customer;
use App\Models\InventoryCostLayerConsumption;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ProductOption;
use App\Models\ProductOptionValue;
use App\Models\StockMovement;
use App\Models\User;
use App\Models\Vendor;
use App\Models\Warehouse;
use App\Support\OrderFulfillmentStatus;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Online storefront order creation.
 *
 * Reuses InventoryBalanceService and FifoCostingService for stock/costing —
 * NO duplication of inventory or costing logic.
 * Registers orders with channel='online'.
 */
class StorefrontOrderService
{
    public function __construct(
        private readonly InventoryBalanceService $balances,
        private readonly FifoCostingService $fifoCosting,
    ) {}

    /**
     * Place an online order for a vendor.
     *
     * @param  array{
     *     customer_name: string,
     *     customer_phone: string,
     *     customer_email?: string,
     *     shipping_address?: string,
     *     note?: string,
     *     items: array<array{product_id: string, quantity: float, option_value_ids?: string[], variant_id?: string|null}>,
     * } $data
     */
    public function placeOrder(array $data, Vendor $vendor): Order
    {
        [$branch, $warehouse] = $this->resolveDefaultBranchAndWarehouse($vendor);

        $actor = $this->resolveActor($vendor);

        $order = DB::transaction(function () use ($data, $vendor, $branch, $warehouse, $actor) {
            $products     = $this->loadProducts($data['items'], $vendor->id);
            $optionValues = $this->loadAndValidateOptions($data['items'], $products, $vendor->id);
            $this->checkStock($data['items'], $products, $warehouse->id);
            $amounts  = $this->calculateAmounts($data['items'], $products, $optionValues);

            $order = $this->createOrder($data, $vendor, $branch, $warehouse, $actor, $amounts);

            $lineCosts = $this->createStockMovements($order, $data['items'], $products, $branch->id, $warehouse->id, $actor->id);
            $this->createOrderItems($order, $data['items'], $products, $lineCosts, $optionValues);
            $this->createPayment($order, $amounts['total']);

            return $order->fresh(['items', 'payments', 'user']);
        });

        OrderCreated::dispatch($order);

        return $order;
    }

    // ── Private steps (same logic as OrderService, kept in sync) ─────────────

    private function resolveDefaultBranchAndWarehouse(Vendor $vendor): array
    {
        $branch = Branch::where('vendor_id', $vendor->id)
            ->where('is_active', true)
            ->where('is_main', true)
            ->first()
            ?? Branch::where('vendor_id', $vendor->id)->where('is_active', true)->first();

        if (! $branch) {
            throw ValidationException::withMessages([
                'vendor' => ['This store is not yet configured for online orders.'],
            ]);
        }

        $warehouse = Warehouse::where('vendor_id', $vendor->id)
            ->where('branch_id', $branch->id)
            ->where('is_active', true)
            ->where('is_default', true)
            ->first()
            ?? Warehouse::where('vendor_id', $vendor->id)
                ->where('branch_id', $branch->id)
                ->where('is_active', true)
                ->first();

        if (! $warehouse) {
            throw ValidationException::withMessages([
                'vendor' => ['This store has no active warehouse configured.'],
            ]);
        }

        return [$branch, $warehouse];
    }

    private function resolveActor(Vendor $vendor): User
    {
        $user = User::where('vendor_id', $vendor->id)
            ->where('is_active', true)
            ->orderBy('created_at')
            ->first();

        if (! $user) {
            throw ValidationException::withMessages([
                'vendor' => ['Store is not available at this time.'],
            ]);
        }

        return $user;
    }

    private function loadProducts(array $items, string $vendorId): Collection
    {
        $ids = collect($items)->pluck('product_id')->unique()->sort()->values();

        $products = Product::whereIn('id', $ids)
            ->where('vendor_id', $vendorId)
            ->where('is_active', true)
            ->where('is_online', true)
            ->where('is_published', true)
            ->orderBy('id')
            ->lockForUpdate()
            ->get()
            ->keyBy('id');

        $missing = $ids->diff($products->keys());
        if ($missing->isNotEmpty()) {
            throw ValidationException::withMessages([
                'items' => ["Some products are unavailable: {$missing->implode(', ')}"],
            ]);
        }

        return $products;
    }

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

    /**
     * Bulk-load all options + values for every product in the order, then validate each item.
     * Returns a keyed map: item index => ['values' => Collection, 'delta' => float, 'labels' => array]
     *
     * Uses 2 queries total regardless of item count (no N+1):
     *   1. SELECT … FROM product_options WHERE product_id IN (…)
     *   2. SELECT … FROM product_option_values WHERE product_option_id IN (…)
     */
    private function loadAndValidateOptions(array $items, Collection $products, string $vendorId): array
    {
        $productIds = $products->keys()->all();

        // 1. Load all options for every product in this order (keyed by option id)
        $allOptions = ProductOption::where('vendor_id', $vendorId)
            ->whereIn('product_id', $productIds)
            ->get()
            ->keyBy('id');   // option_id → ProductOption

        // Group by product_id for fast lookup
        $optionsByProduct = $allOptions->groupBy('product_id');

        // 2. Load all option values for those options (keyed by value id)
        $allValues = ProductOptionValue::where('vendor_id', $vendorId)
            ->whereIn('product_option_id', $allOptions->keys()->all())
            ->get()
            ->keyBy('id');   // value_id → ProductOptionValue

        $result = [];

        foreach ($items as $index => $item) {
            $product      = $products[$item['product_id']];
            $submittedIds = array_values(array_unique($item['option_value_ids'] ?? []));

            // Options that belong to this product
            $productOptions = $optionsByProduct->get($product->id, collect());
            $requiredOptions = $productOptions->where('is_required', true);

            $delta  = 0.0;
            $labels = [];

            if (! empty($submittedIds)) {
                // Resolve submitted IDs from pre-loaded map
                $resolvedValues = collect();
                foreach ($submittedIds as $vid) {
                    $v = $allValues->get($vid);
                    if (! $v || ! $allOptions->has($v->product_option_id)) {
                        throw ValidationException::withMessages([
                            'items' => ["Invalid option selected for \"{$product->name}\"."],
                        ]);
                    }
                    $parentOption = $allOptions->get($v->product_option_id);
                    // Must belong to this product
                    if ($parentOption->product_id !== $product->id) {
                        throw ValidationException::withMessages([
                            'items' => ["Invalid option selected for \"{$product->name}\"."],
                        ]);
                    }
                    $resolvedValues->push($v);
                }

                // For single-select options, only one value is allowed.
                // For multi-select options, multiple values from same option are allowed.
                $groupedByOption = $resolvedValues->groupBy('product_option_id');
                foreach ($groupedByOption as $optionId => $groupValues) {
                    $opt = $allOptions->get($optionId);
                    $type = $opt?->type ?? 'select';
                    if ($type !== 'multi' && $groupValues->count() > 1) {
                        $optName = $opt?->name ?? 'option';
                        throw ValidationException::withMessages([
                            'items' => ["Only one value may be selected for \"{$optName}\" on \"{$product->name}\"."],
                        ]);
                    }
                }

                // All required options must be covered
                $coveredOptionIds = $groupedByOption->keys();
                foreach ($requiredOptions as $req) {
                    if (! $coveredOptionIds->contains($req->id)) {
                        throw ValidationException::withMessages([
                            'items' => ["\"{$req->name}\" is required for \"{$product->name}\"."],
                        ]);
                    }
                }

                // Build delta + labels
                foreach ($resolvedValues as $v) {
                    $optName  = $allOptions->get($v->product_option_id)?->name ?? '';
                    $delta   += (float) $v->price_delta;
                    $labels[] = ['option' => $optName, 'value' => $v->value, 'price_delta' => (float) $v->price_delta];
                }
            } elseif ($requiredOptions->isNotEmpty()) {
                $names = $requiredOptions->pluck('name')->implode(', ');
                throw ValidationException::withMessages([
                    'items' => ["Required options not selected for \"{$product->name}\": {$names}."],
                ]);
            }

            $result[$index] = ['delta' => $delta, 'labels' => $labels];
        }

        return $result;
    }

    private function calculateAmounts(array $items, Collection $products, array $optionValues): array
    {
        $subtotal = 0;
        foreach ($items as $index => $item) {
            $basePrice = (float) $products[$item['product_id']]->price;
            $delta     = $optionValues[$index]['delta'] ?? 0.0;
            $unitPrice = $basePrice + $delta;
            $subtotal += round($unitPrice * $item['quantity'], 2);
        }

        return [
            'subtotal' => round($subtotal, 2),
            'discount' => 0,
            'tax'      => 0,
            'total'    => round($subtotal, 2),
        ];
    }

    private function createOrder(array $data, Vendor $vendor, Branch $branch, Warehouse $warehouse, User $actor, array $amounts): Order
    {
        $fulfillmentStatus = OrderFulfillmentStatus::isValid($vendor->default_order_status ?? '')
            ? $vendor->default_order_status
            : OrderFulfillmentStatus::PREPARING;

        return Order::create([
            'vendor_id'        => $vendor->id,
            'branch_id'        => $branch->id,
            'warehouse_id'     => $warehouse->id,
            'user_id'          => $actor->id,
            'channel'          => 'online',
            'reference'        => $this->generateReference($vendor->id),
            'status'           => 'paid',
            'fulfillment_status' => $fulfillmentStatus,
            'subtotal'         => $amounts['subtotal'],
            'discount'         => 0,
            'tax'              => 0,
            'total'            => $amounts['total'],
            'note'             => $data['note'] ?? null,
            'customer_name'    => $data['customer_name'],
            'customer_phone'   => $data['customer_phone'],
            'customer_email'   => $data['customer_email'] ?? null,
            'shipping_address' => $data['shipping_address'] ?? null,
            'paid_at'          => now(),
        ]);
    }

    private function createStockMovements(Order $order, array $items, Collection $products, string $branchId, string $warehouseId, string $userId): array
    {
        $lineCosts = [];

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
                'note'            => "Online#{$order->reference}",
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

            if ($product->low_stock_threshold !== null && $after <= $product->low_stock_threshold) {
                LowStockDetected::dispatch($product, $branchId, $after);
            }
        }

        return $lineCosts;
    }

    private function createOrderItems(Order $order, array $items, Collection $products, array $lineCosts, array $optionValues): void
    {
        foreach ($items as $index => $item) {
            $product   = $products[$item['product_id']];
            $lineCost  = $lineCosts[$index] ?? ['unit_cost' => 0.0, 'total_cost' => 0.0];
            $delta     = $optionValues[$index]['delta'] ?? 0.0;
            $labels    = $optionValues[$index]['labels'] ?? [];
            $unitPrice = round((float) $product->price + $delta, 2);

            OrderItem::create([
                'order_id'           => $order->id,
                'product_id'         => $product->id,
                'product_name'       => $product->name,
                'unit_price'         => $unitPrice,
                'quantity'           => $item['quantity'],
                'discount'           => 0,
                'total'              => round($unitPrice * $item['quantity'], 2),
                'unit_cost'          => (float) $lineCost['unit_cost'],
                'cost_of_goods_sold' => (float) $lineCost['total_cost'],
                'selected_options'   => ! empty($labels) ? $labels : null,
                'variant_id'         => $item['variant_id'] ?? null,
            ]);
        }
    }

    private function createPayment(Order $order, float $total): void
    {
        Payment::create([
            'vendor_id' => $order->vendor_id,
            'order_id'  => $order->id,
            // payments.method enum: cash|card|wallet|voucher|other (storefront channel is tracked on orders.channel)
            'method'    => 'other',
            'amount'    => $total,
            'status'    => 'completed',
            'paid_at'   => now(),
        ]);
    }

    private function generateReference(string $vendorId): string
    {
        do {
            $reference = 'WEB-' . now()->format('ymd') . '-' . strtoupper(Str::random(4));
        } while (Order::where('vendor_id', $vendorId)->where('reference', $reference)->exists());

        return $reference;
    }
}
