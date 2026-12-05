<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\GoodsReceipt;
use App\Models\GoodsReceiptItem;
use App\Models\InventoryBalance;
use App\Models\Permission;
use App\Models\Product;
use App\Models\Role;
use App\Models\Supplier;
use App\Models\SupplierLedgerEntry;
use App\Models\SupplierPayment;
use App\Models\User;
use App\Models\Vendor;
use App\Models\Warehouse;
use App\Services\GoodsReceiptService;
use App\Services\SupplierLedgerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SupplierLedgerTest extends TestCase
{
    use RefreshDatabase;

    // ── Helpers ───────────────────────────────────────────────────────────────

    private function createVendorUser(array $permissions = []): array
    {
        $planId = DB::table('plans')->where('slug', 'free')->value('id');

        $vendor = Vendor::create([
            'name'      => 'Test Vendor ' . uniqid(),
            'slug'      => 'tv-' . uniqid(),
            'plan_id'   => $planId,
            'timezone'  => 'UTC',
            'currency'  => 'USD',
            'is_active' => true,
        ]);

        $user = User::create([
            'vendor_id' => $vendor->id,
            'name'      => 'Tester',
            'email'     => 'tester-' . uniqid() . '@example.com',
            'password'  => Hash::make('password'),
            'is_active' => true,
        ]);

        $defaultPerms = [
            'suppliers.view', 'suppliers.manage',
            'supplier-ledger.view', 'supplier-ledger.export',
            'supplier-payments.create', 'receipts.view',
            'receipts.create', 'purchases.approve',
        ];

        $allPerms = array_unique(array_merge($defaultPerms, $permissions));

        $role = Role::create(['vendor_id' => $vendor->id, 'name' => 'TestRole', 'is_system' => false]);

        foreach ($allPerms as $permName) {
            $perm = Permission::firstOrCreate(['name' => $permName], ['group' => explode('.', $permName)[0]]);
            $role->permissions()->syncWithoutDetaching([$perm->id]);
        }

        $user->roles()->sync([$role->id]);

        return [$vendor, $user];
    }

    private function createBranchWarehouse(Vendor $vendor): array
    {
        $branch = Branch::create([
            'vendor_id' => $vendor->id,
            'name'      => 'Main Branch',
            'is_main'   => true,
            'is_active' => true,
        ]);

        $warehouse = Warehouse::create([
            'vendor_id' => $vendor->id,
            'branch_id' => $branch->id,
            'name'      => 'Main WH',
            'code'      => 'WH-' . uniqid(),
            'is_active' => true,
        ]);

        return [$branch, $warehouse];
    }

    private function createProduct(Vendor $vendor): Product
    {
        return Product::create([
            'vendor_id'   => $vendor->id,
            'name'        => 'Widget',
            'sku'         => 'SKU-' . uniqid(),
            'price'       => 100,
            'track_stock' => true,
            'is_active'   => true,
        ]);
    }

    private function postReceipt(Vendor $vendor, User $user, Supplier $supplier, Branch $branch, Warehouse $warehouse, Product $product, float $qty = 10, float $cost = 50): GoodsReceipt
    {
        $receipt = GoodsReceipt::create([
            'vendor_id'    => $vendor->id,
            'branch_id'    => $branch->id,
            'warehouse_id' => $warehouse->id,
            'supplier_id'  => $supplier->id,
            'user_id'      => $user->id,
            'reference'    => 'GR-' . uniqid(),
            'date'         => now()->toDateString(),
            'status'       => 'draft',
            'total'        => $qty * $cost,
        ]);

        GoodsReceiptItem::create([
            'goods_receipt_id' => $receipt->id,
            'product_id'       => $product->id,
            'qty'              => $qty,
            'unit_cost'        => $cost,
            'total'            => $qty * $cost,
        ]);

        // Ensure inventory balance row exists
        InventoryBalance::firstOrCreate(
            ['vendor_id' => $vendor->id, 'branch_id' => $branch->id, 'warehouse_id' => $warehouse->id, 'product_id' => $product->id],
            ['on_hand_qty' => 0, 'average_cost' => 0]
        );

        /** @var GoodsReceiptService $svc */
        $svc = app(GoodsReceiptService::class);
        return $svc->post($receipt, $user);
    }

    // ── Tests ─────────────────────────────────────────────────────────────────

    public function test_creating_supplier_with_opening_balance_creates_ledger_entry(): void
    {
        [$vendor, $user] = $this->createVendorUser();
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/suppliers', [
            'name'            => 'Acme Corp',
            'opening_balance' => 500,
        ], ['X-Vendor-Slug' => $vendor->slug]);

        $response->assertStatus(201);

        $supplier = Supplier::where('vendor_id', $vendor->id)->where('name', 'Acme Corp')->first();
        $this->assertNotNull($supplier);

        $entry = SupplierLedgerEntry::where('supplier_id', $supplier->id)
            ->where('type', 'opening_balance')
            ->first();

        $this->assertNotNull($entry);
        $this->assertEquals(500, (float) $entry->credit);
        $this->assertEquals(0,   (float) $entry->debit);
        $this->assertEquals(500, (float) $entry->balance_after);
    }

    public function test_goods_receipt_post_creates_supplier_ledger_credit(): void
    {
        [$vendor, $user] = $this->createVendorUser();
        [$branch, $warehouse] = $this->createBranchWarehouse($vendor);
        $product  = $this->createProduct($vendor);
        $supplier = Supplier::create(['vendor_id' => $vendor->id, 'name' => 'Supplier A']);

        $this->postReceipt($vendor, $user, $supplier, $branch, $warehouse, $product, 10, 50);

        $entry = SupplierLedgerEntry::where('supplier_id', $supplier->id)
            ->where('type', 'goods_receipt')
            ->first();

        $this->assertNotNull($entry);
        $this->assertEquals(500, (float) $entry->credit);
        $this->assertEquals(0,   (float) $entry->debit);
    }

    public function test_posting_same_receipt_twice_does_not_duplicate_ledger(): void
    {
        [$vendor, $user] = $this->createVendorUser();
        [$branch, $warehouse] = $this->createBranchWarehouse($vendor);
        $product  = $this->createProduct($vendor);
        $supplier = Supplier::create(['vendor_id' => $vendor->id, 'name' => 'Supplier B']);

        $receipt = $this->postReceipt($vendor, $user, $supplier, $branch, $warehouse, $product);

        // Call recordGoodsReceipt again — should be a no-op
        /** @var SupplierLedgerService $svc */
        $svc = app(SupplierLedgerService::class);
        $svc->recordGoodsReceipt($receipt);
        $svc->recordGoodsReceipt($receipt);

        $count = SupplierLedgerEntry::where('supplier_id', $supplier->id)
            ->where('type', 'goods_receipt')
            ->where('reference_type', GoodsReceipt::class)
            ->where('reference_id', $receipt->id)
            ->count();

        $this->assertEquals(1, $count);
    }

    public function test_supplier_payment_creates_debit_entry(): void
    {
        [$vendor, $user] = $this->createVendorUser();
        $supplier = Supplier::create([
            'vendor_id'       => $vendor->id,
            'name'            => 'Supplier C',
            'opening_balance' => 1000,
        ]);

        // Seed a credit entry manually
        SupplierLedgerEntry::create([
            'vendor_id'    => $vendor->id,
            'supplier_id'  => $supplier->id,
            'type'         => 'opening_balance',
            'credit'       => 1000,
            'debit'        => 0,
            'balance_after'=> 1000,
            'entry_date'   => now(),
        ]);

        Sanctum::actingAs($user);

        $response = $this->postJson("/api/suppliers/{$supplier->id}/payments", [
            'amount'         => 300,
            'payment_method' => 'cash',
            'paid_at'        => now()->toDateString(),
        ], ['X-Vendor-Slug' => $vendor->slug]);

        $response->assertStatus(201);

        $entry = SupplierLedgerEntry::where('supplier_id', $supplier->id)
            ->where('type', 'payment')
            ->first();

        $this->assertNotNull($entry);
        $this->assertEquals(300, (float) $entry->debit);
        $this->assertEquals(0,   (float) $entry->credit);
        $this->assertEquals(700, (float) $entry->balance_after);
    }

    public function test_current_balance_equals_credits_minus_debits(): void
    {
        [$vendor, $user] = $this->createVendorUser();
        $supplier = Supplier::create(['vendor_id' => $vendor->id, 'name' => 'Supplier D']);

        SupplierLedgerEntry::create([
            'vendor_id' => $vendor->id, 'supplier_id' => $supplier->id,
            'type' => 'opening_balance', 'credit' => 1000, 'debit' => 0, 'balance_after' => 1000,
            'entry_date' => now()->subMinute(),
        ]);
        SupplierLedgerEntry::create([
            'vendor_id' => $vendor->id, 'supplier_id' => $supplier->id,
            'type' => 'payment', 'credit' => 0, 'debit' => 400, 'balance_after' => 600,
            'entry_date' => now(),
        ]);

        /** @var SupplierLedgerService $svc */
        $svc     = app(SupplierLedgerService::class);
        $balance = $svc->currentBalance($vendor->id, $supplier->id);

        $this->assertEquals(600, $balance);
    }

    public function test_ledger_is_vendor_scoped(): void
    {
        [$vendor1, $user1] = $this->createVendorUser();
        [$vendor2, $user2] = $this->createVendorUser();

        $supplier1 = Supplier::create(['vendor_id' => $vendor1->id, 'name' => 'S1']);
        $supplier2 = Supplier::create(['vendor_id' => $vendor2->id, 'name' => 'S2']);

        SupplierLedgerEntry::create([
            'vendor_id' => $vendor1->id, 'supplier_id' => $supplier1->id,
            'type' => 'opening_balance', 'credit' => 100, 'debit' => 0, 'balance_after' => 100, 'entry_date' => now(),
        ]);

        Sanctum::actingAs($user2);

        $response = $this->getJson('/api/suppliers/ledger', ['X-Vendor-Slug' => $vendor2->slug]);
        $response->assertStatus(200);

        $ids = collect($response->json('data'))->pluck('supplier_id')->toArray();
        $this->assertNotContains($supplier1->id, $ids);
    }

    public function test_aging_endpoint_returns_expected_buckets(): void
    {
        [$vendor, $user] = $this->createVendorUser();
        $supplier = Supplier::create(['vendor_id' => $vendor->id, 'name' => 'Supplier E']);

        // Create a 60-day old credit entry
        SupplierLedgerEntry::create([
            'vendor_id'    => $vendor->id,
            'supplier_id'  => $supplier->id,
            'type'         => 'goods_receipt',
            'credit'       => 500,
            'debit'        => 0,
            'balance_after'=> 500,
            'entry_date'   => now()->subDays(60),
        ]);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/suppliers/aging', ['X-Vendor-Slug' => $vendor->slug]);
        $response->assertStatus(200);

        $row = collect($response->json('data'))->firstWhere('supplier_id', $supplier->id);
        $this->assertNotNull($row);
        $this->assertGreaterThan(0, $row['31_60']);
        $this->assertEquals(500, $row['total_balance']);
    }

    public function test_export_requires_permission(): void
    {
        [$vendor, $user] = $this->createVendorUser();

        // Remove export permission from user
        $user->roles()->detach();
        $role = Role::create(['vendor_id' => $vendor->id, 'name' => 'NoExport', 'is_system' => false]);
        $perm = Permission::firstOrCreate(['name' => 'supplier-ledger.view'], ['group' => 'supplier-ledger']);
        $role->permissions()->sync([$perm->id]);
        $user->roles()->sync([$role->id]);

        Sanctum::actingAs($user);

        $response = $this->getJson('/api/export/suppliers/ledger', ['X-Vendor-Slug' => $vendor->slug]);
        $response->assertStatus(403);
    }
}
