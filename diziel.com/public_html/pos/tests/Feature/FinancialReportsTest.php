<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Device;
use App\Models\InventoryBalance;
use App\Models\InventoryCostLayer;
use App\Models\InventoryCostLayerConsumption;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Permission;
use App\Models\Product;
use App\Models\Role;
use App\Models\StockMovement;
use App\Models\User;
use App\Models\Vendor;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class FinancialReportsTest extends TestCase
{
    use RefreshDatabase;

    private function createVendorWithUser(): array
    {
        $planId = DB::table('plans')->where('slug', 'free')->value('id');

        $vendor = Vendor::query()->create([
            'name'    => 'Test Vendor',
            'slug'    => 'test-v-' . uniqid(),
            'plan_id' => $planId,
            'timezone'=> 'UTC',
            'currency'=> 'USD',
            'is_active' => true,
        ]);

        $user = User::query()->create([
            'vendor_id' => $vendor->id,
            'name'      => 'Tester',
            'email'     => 'tester-' . uniqid() . '@example.com',
            'password'  => Hash::make('password'),
            'is_active' => true,
        ]);

        $perm = Permission::query()->firstOrCreate(
            ['name' => 'reports.view'],
            ['group' => 'reports']
        );

        $role = Role::query()->create([
            'vendor_id' => $vendor->id,
            'name'      => 'ReportViewer',
            'is_system' => false,
        ]);
        $role->permissions()->sync([$perm->id]);
        $user->roles()->sync([$role->id]);

        return [$vendor, $user];
    }

    private function createBranchDeviceWarehouseProduct(User $user, Vendor $vendor, string $suffix = '1'): array
    {
        $branch = Branch::query()->create([
            'vendor_id' => $vendor->id,
            'name'      => 'Branch ' . $suffix,
            'is_main'   => true,
            'is_active' => true,
        ]);

        $device = Device::query()->create([
            'vendor_id'   => $vendor->id,
            'branch_id'   => $branch->id,
            'name'        => 'POS ' . $suffix,
            'type'        => 'pos',
            'identifier'  => 'dev-' . $suffix . '-' . uniqid(),
            'is_active'   => true,
        ]);

        $warehouse = Warehouse::query()->create([
            'vendor_id'  => $vendor->id,
            'branch_id'  => $branch->id,
            'code'       => 'WH-' . $suffix . '-' . substr(uniqid(), -4),
            'name'       => 'Warehouse ' . $suffix,
            'type'       => 'main',
            'is_default' => true,
            'is_active'  => true,
        ]);

        $product = Product::query()->create([
            'vendor_id'    => $vendor->id,
            'category_id'  => null,
            'name'         => 'Product ' . $suffix,
            'sku'          => 'SKU-' . $suffix . '-' . uniqid(),
            'price'        => 50,
            'cost'         => 10,
            'track_stock'  => true,
            'is_active'    => true,
        ]);

        return [$branch, $device, $warehouse, $product];
    }

    private function createPaidOrder(
        Vendor $vendor,
        User $user,
        Branch $branch,
        Device $device,
        Warehouse $warehouse,
        Product $product,
        float $orderTotal,
        float $lineTotal,
        float $cogs,
        ?string $paidAt = null,
    ): array {
        $paidAt = $paidAt ?? now()->toDateTimeString();

        $order = Order::query()->create([
            'vendor_id'   => $vendor->id,
            'branch_id'   => $branch->id,
            'warehouse_id'=> $warehouse->id,
            'shift_id'    => null,
            'user_id'     => $user->id,
            'customer_id' => null,
            'reference'   => 'ORD-' . uniqid(),
            'status'      => 'paid',
            'subtotal'    => $lineTotal,
            'discount'    => 0,
            'tax'         => 0,
            'total'       => $orderTotal,
            'paid_at'     => $paidAt,
        ]);

        $item = OrderItem::query()->create([
            'order_id'           => $order->id,
            'product_id'         => $product->id,
            'product_name'       => $product->name,
            'unit_price'         => $product->price,
            'quantity'           => 1,
            'discount'           => 0,
            'total'              => $lineTotal,
            'unit_cost'          => $cogs,
            'cost_of_goods_sold' => $cogs,
        ]);

        StockMovement::query()->create([
            'vendor_id'       => $vendor->id,
            'branch_id'       => $branch->id,
            'warehouse_id'    => $warehouse->id,
            'product_id'      => $product->id,
            'user_id'         => $user->id,
            'type'            => 'sale',
            'quantity'        => -1,
            'quantity_before' => 10,
            'quantity_after'  => 9,
            'unit_cost'       => $cogs,
            'total_cost'      => $cogs,
            'avg_cost_after'  => $cogs,
            'reference_type'  => Order::class,
            'reference_id'    => $order->id,
        ]);

        return [$order, $item];
    }

    public function test_pnl_no_filters_matches_order_totals_and_line_cogs(): void
    {
        [$vendor, $user] = $this->createVendorWithUser();
        [$branch, $device, $warehouse, $product] = $this->createBranchDeviceWarehouseProduct($user, $vendor);

        $this->createPaidOrder($vendor, $user, $branch, $device, $warehouse, $product, 100, 60, 10);
        $this->createPaidOrder($vendor, $user, $branch, $device, $warehouse, $product, 50, 50, 15);

        Sanctum::actingAs($user);

        $this->getJson('/api/reports/financial/pnl')
            ->assertOk()
            ->assertJsonPath('data.revenue', 150)
            ->assertJsonPath('data.cost_of_goods_sold', 25)
            ->assertJsonPath('data.gross_profit', 125)
            ->assertJsonPath('data.revenue_basis', 'order_total');
    }

    public function test_pnl_branch_filter_limits_scope(): void
    {
        [$vendor, $user] = $this->createVendorWithUser();
        [$b1, $d1, $w1, $p1] = $this->createBranchDeviceWarehouseProduct($user, $vendor, 'A');
        [$b2, $d2, $w2, $p2] = $this->createBranchDeviceWarehouseProduct($user, $vendor, 'B');

        $this->createPaidOrder($vendor, $user, $b1, $d1, $w1, $p1, 80, 80, 20);
        $this->createPaidOrder($vendor, $user, $b2, $d2, $w2, $p2, 20, 20, 5);

        Sanctum::actingAs($user);

        $this->getJson('/api/reports/financial/pnl?branch_id=' . $b1->id)
            ->assertOk()
            ->assertJsonPath('data.revenue', 80)
            ->assertJsonPath('data.cost_of_goods_sold', 20);
    }

    public function test_pnl_warehouse_filter_requires_sale_movement_in_warehouse(): void
    {
        [$vendor, $user] = $this->createVendorWithUser();
        [$branch, $device, $warehouse, $product] = $this->createBranchDeviceWarehouseProduct($user, $vendor);

        $otherWh = Warehouse::query()->create([
            'vendor_id'  => $vendor->id,
            'branch_id'  => $branch->id,
            'code'       => 'WH-OTHER-' . substr(uniqid(), -4),
            'name'       => 'Other WH',
            'type'       => 'transit',
            'is_default' => false,
            'is_active'  => true,
        ]);

        $this->createPaidOrder($vendor, $user, $branch, $device, $warehouse, $product, 40, 40, 8);

        $order2 = Order::query()->create([
            'vendor_id'   => $vendor->id,
            'branch_id'   => $branch->id,
            'warehouse_id'=> $warehouse->id,
            'user_id'     => $user->id,
            'reference'   => 'ORD-NOMOVE-' . uniqid(),
            'status'      => 'paid',
            'subtotal'    => 10,
            'discount'    => 0,
            'tax'         => 0,
            'total'       => 10,
            'paid_at'     => now(),
        ]);
        OrderItem::query()->create([
            'order_id'           => $order2->id,
            'product_id'         => $product->id,
            'product_name'       => $product->name,
            'unit_price'         => 10,
            'quantity'           => 1,
            'discount'           => 0,
            'total'              => 10,
            'unit_cost'          => 2,
            'cost_of_goods_sold' => 2,
        ]);

        Sanctum::actingAs($user);

        $this->getJson('/api/reports/financial/pnl?warehouse_id=' . $warehouse->id)
            ->assertOk()
            ->assertJsonPath('data.revenue', 40)
            ->assertJsonPath('data.cost_of_goods_sold', 8);
    }

    public function test_pnl_product_filter_uses_line_basis(): void
    {
        [$vendor, $user] = $this->createVendorWithUser();
        [$branch, $device, $warehouse, $p1] = $this->createBranchDeviceWarehouseProduct($user, $vendor, '1');
        [, , , $p2] = $this->createBranchDeviceWarehouseProduct($user, $vendor, '2');

        $order = Order::query()->create([
            'vendor_id'   => $vendor->id,
            'branch_id'   => $branch->id,
            'warehouse_id'=> $warehouse->id,
            'user_id'     => $user->id,
            'reference'   => 'ORD-MIX-' . uniqid(),
            'status'      => 'paid',
            'subtotal'    => 100,
            'discount'    => 0,
            'tax'         => 0,
            'total'       => 100,
            'paid_at'     => now(),
        ]);

        OrderItem::query()->create([
            'order_id' => $order->id, 'product_id' => $p1->id, 'product_name' => $p1->name,
            'unit_price' => 60, 'quantity' => 1, 'discount' => 0, 'total' => 60,
            'unit_cost' => 10, 'cost_of_goods_sold' => 10,
        ]);
        OrderItem::query()->create([
            'order_id' => $order->id, 'product_id' => $p2->id, 'product_name' => $p2->name,
            'unit_price' => 40, 'quantity' => 1, 'discount' => 0, 'total' => 40,
            'unit_cost' => 5, 'cost_of_goods_sold' => 5,
        ]);

        StockMovement::query()->create([
            'vendor_id' => $vendor->id, 'branch_id' => $branch->id, 'warehouse_id' => $warehouse->id,
            'product_id' => $p1->id, 'user_id' => $user->id, 'type' => 'sale',
            'quantity' => -1, 'quantity_before' => 5, 'quantity_after' => 4,
            'unit_cost' => 10, 'total_cost' => 10, 'avg_cost_after' => 10,
            'reference_type' => Order::class, 'reference_id' => $order->id,
        ]);
        StockMovement::query()->create([
            'vendor_id' => $vendor->id, 'branch_id' => $branch->id, 'warehouse_id' => $warehouse->id,
            'product_id' => $p2->id, 'user_id' => $user->id, 'type' => 'sale',
            'quantity' => -1, 'quantity_before' => 5, 'quantity_after' => 4,
            'unit_cost' => 5, 'total_cost' => 5, 'avg_cost_after' => 5,
            'reference_type' => Order::class, 'reference_id' => $order->id,
        ]);

        Sanctum::actingAs($user);

        $this->getJson('/api/reports/financial/pnl?product_id=' . $p1->id)
            ->assertOk()
            ->assertJsonPath('data.revenue', 60)
            ->assertJsonPath('data.cost_of_goods_sold', 10)
            ->assertJsonPath('data.revenue_basis', 'line_items');
    }

    public function test_pnl_empty_vendor_returns_zero_revenue_and_null_margin(): void
    {
        [$vendor, $user] = $this->createVendorWithUser();
        Sanctum::actingAs($user);

        $this->getJson('/api/reports/financial/pnl')
            ->assertOk()
            ->assertJsonPath('data.revenue', 0)
            ->assertJsonPath('data.cost_of_goods_sold', 0)
            ->assertJsonPath('data.gross_profit', 0)
            ->assertJsonPath('data.gross_margin', null);
    }

    public function test_pnl_revenue_zero_yields_null_gross_margin(): void
    {
        [$vendor, $user] = $this->createVendorWithUser();
        [$branch, $device, $warehouse, $product] = $this->createBranchDeviceWarehouseProduct($user, $vendor);

        $this->createPaidOrder($vendor, $user, $branch, $device, $warehouse, $product, 0, 0, 0);

        Sanctum::actingAs($user);

        $this->getJson('/api/reports/financial/pnl')
            ->assertOk()
            ->assertJsonPath('data.revenue', 0)
            ->assertJsonPath('data.gross_margin', null);
    }

    public function test_sales_endpoint_returns_line_metrics(): void
    {
        [$vendor, $user] = $this->createVendorWithUser();
        [$branch, $device, $warehouse, $product] = $this->createBranchDeviceWarehouseProduct($user, $vendor);
        $this->createPaidOrder($vendor, $user, $branch, $device, $warehouse, $product, 30, 30, 12);

        Sanctum::actingAs($user);

        $this->getJson('/api/reports/financial/sales')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.revenue', 30)
            ->assertJsonPath('data.0.total_cost', 12)
            ->assertJsonPath('data.0.profit', 18);
    }

    public function test_inventory_endpoint_returns_balance_valuation(): void
    {
        [$vendor, $user] = $this->createVendorWithUser();
        [$branch, , $warehouse, $product] = $this->createBranchDeviceWarehouseProduct($user, $vendor);

        InventoryBalance::query()->create([
            'vendor_id'     => $vendor->id,
            'branch_id'     => $branch->id,
            'warehouse_id'  => $warehouse->id,
            'product_id'    => $product->id,
            'on_hand_qty'   => 4,
            'reserved_qty'  => 0,
            'average_cost'  => 2.5,
        ]);

        Sanctum::actingAs($user);

        $this->getJson('/api/reports/financial/inventory')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.qty_on_hand', 4)
            ->assertJsonPath('data.0.average_cost', 2.5)
            ->assertJsonPath('data.0.total_value', 10);
    }

    public function test_fifo_profit_uses_sum_of_consumption_costs_when_present(): void
    {
        [$vendor, $user] = $this->createVendorWithUser();
        [$branch, $device, $warehouse, $product] = $this->createBranchDeviceWarehouseProduct($user, $vendor);
        [, $item] = $this->createPaidOrder($vendor, $user, $branch, $device, $warehouse, $product, 20, 20, 99);

        $layer = InventoryCostLayer::query()->create([
            'vendor_id'      => $vendor->id,
            'branch_id'      => $branch->id,
            'warehouse_id'   => $warehouse->id,
            'product_id'     => $product->id,
            'original_qty'   => 10,
            'remaining_qty'  => 5,
            'unit_cost'      => 1,
            'reference_type' => 'test',
            'reference_id'   => null,
        ]);

        InventoryCostLayerConsumption::query()->create([
            'vendor_id'         => $vendor->id,
            'warehouse_id'      => $warehouse->id,
            'product_id'        => $product->id,
            'layer_id'          => $layer->id,
            'order_id'          => $item->order_id,
            'order_item_id'     => $item->id,
            'stock_movement_id' => null,
            'consumed_qty'      => 1,
            'unit_cost'         => 3,
            'total_cost'        => 3,
        ]);
        InventoryCostLayerConsumption::query()->create([
            'vendor_id'         => $vendor->id,
            'warehouse_id'      => $warehouse->id,
            'product_id'        => $product->id,
            'layer_id'          => $layer->id,
            'order_id'          => $item->order_id,
            'order_item_id'     => $item->id,
            'stock_movement_id' => null,
            'consumed_qty'      => 1,
            'unit_cost'         => 4,
            'total_cost'        => 4,
        ]);

        Sanctum::actingAs($user);

        $this->getJson('/api/reports/financial/fifo-profit')
            ->assertOk()
            ->assertJsonPath('data.0.line_revenue', 20)
            ->assertJsonPath('data.0.actual_fifo_cost', 7)
            ->assertJsonPath('data.0.profit', 13);
    }

    public function test_fifo_profit_falls_back_to_persisted_cogs_without_consumptions(): void
    {
        [$vendor, $user] = $this->createVendorWithUser();
        [$branch, $device, $warehouse, $product] = $this->createBranchDeviceWarehouseProduct($user, $vendor);
        $this->createPaidOrder($vendor, $user, $branch, $device, $warehouse, $product, 15, 15, 6.25);

        Sanctum::actingAs($user);

        $this->getJson('/api/reports/financial/fifo-profit')
            ->assertOk()
            ->assertJsonPath('data.0.actual_fifo_cost', 6.25)
            ->assertJsonPath('data.0.profit', 8.75);
    }

    public function test_summary_endpoint_returns_totals_and_rankings(): void
    {
        [$vendor, $user] = $this->createVendorWithUser();
        [$branch, $device, $warehouse, $product] = $this->createBranchDeviceWarehouseProduct($user, $vendor);
        $this->createPaidOrder($vendor, $user, $branch, $device, $warehouse, $product, 100, 100, 40);

        Sanctum::actingAs($user);

        $this->getJson('/api/reports/financial/summary')
            ->assertOk()
            ->assertJsonPath('data.total_revenue', 100)
            ->assertJsonPath('data.total_cogs', 40)
            ->assertJsonPath('data.total_profit', 60)
            ->assertJsonStructure([
                'data' => [
                    'top_profitable_products',
                    'worst_margin_products',
                ],
            ]);
    }

    public function test_other_vendor_data_not_visible(): void
    {
        [$vendorA, $userA] = $this->createVendorWithUser();
        [$vendorB, $userB] = $this->createVendorWithUser();

        [$bA, $dA, $wA, $pA] = $this->createBranchDeviceWarehouseProduct($userA, $vendorA);
        $this->createPaidOrder($vendorA, $userA, $bA, $dA, $wA, $pA, 999, 999, 1);

        [$bB, $dB, $wB, $pB] = $this->createBranchDeviceWarehouseProduct($userB, $vendorB);
        $this->createPaidOrder($vendorB, $userB, $bB, $dB, $wB, $pB, 1, 1, 1);

        Sanctum::actingAs($userA);

        $this->getJson('/api/reports/financial/pnl')
            ->assertOk()
            ->assertJsonPath('data.revenue', 999);
    }
}
