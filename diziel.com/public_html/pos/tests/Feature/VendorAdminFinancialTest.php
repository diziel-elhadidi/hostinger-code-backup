<?php

namespace Tests\Feature;

use App\Models\BillingPayment;
use App\Models\Branch;
use App\Models\Invoice;
use App\Models\Order;
use App\Models\Refund;
use App\Models\User;
use App\Models\Vendor;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class VendorAdminFinancialTest extends TestCase
{
    use RefreshDatabase;

    private function createSuperAdmin(): User
    {
        return User::query()->create([
            'vendor_id' => null,
            'is_super_admin' => true,
            'name' => 'Super',
            'email' => 'super-'.uniqid().'@example.com',
            'password' => Hash::make('secret12345'),
            'is_active' => true,
        ]);
    }

    private function createVendor(): Vendor
    {
        $planId = DB::table('plans')->where('slug', 'free')->value('id');

        return Vendor::query()->create([
            'name' => 'Fin Vendor '.uniqid(),
            'slug' => 'fin-'.uniqid(),
            'plan_id' => $planId,
            'timezone' => 'UTC',
            'currency' => 'USD',
            'status' => 'active',
            'is_active' => true,
        ]);
    }

    public function test_admin_vendor_list_includes_billing_financials(): void
    {
        Sanctum::actingAs($this->createSuperAdmin());

        $vendor = $this->createVendor();

        BillingPayment::query()->create([
            'vendor_id' => $vendor->id,
            'amount' => 29,
            'method' => 'card',
            'status' => 'paid',
            'paid_at' => now(),
        ]);

        BillingPayment::query()->create([
            'vendor_id' => $vendor->id,
            'amount' => 15,
            'method' => 'online',
            'status' => 'pending',
        ]);

        Invoice::query()->create([
            'vendor_id' => $vendor->id,
            'amount' => 40,
            'due_date' => now()->addDays(7),
            'status' => 'open',
        ]);

        $response = $this->getJson('/api/admin/vendors?account_status=all');

        $response->assertOk();

        $row = collect($response->json('data'))->firstWhere('id', $vendor->id);
        $this->assertNotNull($row);
        $this->assertEquals(29.0, $row['financials']['billing_collected']);
        $this->assertEquals(15.0, $row['financials']['billing_pending']);
        $this->assertEquals(40.0, $row['financials']['invoices_outstanding']);

        $summary = $response->json('summary');
        $this->assertEquals(29.0, $summary['billing_collected']);
        $this->assertEquals(15.0, $summary['billing_pending']);
        $this->assertEquals(40.0, $summary['invoices_outstanding']);
    }

    public function test_admin_vendor_list_calculates_net_sales(): void
    {
        Sanctum::actingAs($this->createSuperAdmin());

        $vendor = $this->createVendor();
        $user = User::query()->create([
            'vendor_id' => $vendor->id,
            'name' => 'Cashier',
            'email' => 'cashier-'.uniqid().'@example.com',
            'password' => Hash::make('password'),
            'is_active' => true,
        ]);

        $branch = Branch::query()->create([
            'vendor_id' => $vendor->id,
            'name' => 'Main',
            'code' => 'BR-'.uniqid(),
            'is_active' => true,
        ]);

        $warehouse = Warehouse::query()->create([
            'vendor_id' => $vendor->id,
            'branch_id' => $branch->id,
            'code' => 'WH-'.uniqid(),
            'name' => 'Main WH',
            'type' => 'main',
            'is_default' => true,
            'is_active' => true,
        ]);

        Order::query()->create([
            'vendor_id' => $vendor->id,
            'branch_id' => $branch->id,
            'warehouse_id' => $warehouse->id,
            'user_id' => $user->id,
            'reference' => 'ORD-'.uniqid(),
            'channel' => 'pos',
            'status' => 'paid',
            'subtotal' => 100,
            'discount' => 0,
            'tax' => 0,
            'total' => 100,
            'paid_at' => now(),
        ]);

        Order::query()->create([
            'vendor_id' => $vendor->id,
            'branch_id' => $branch->id,
            'warehouse_id' => $warehouse->id,
            'user_id' => $user->id,
            'reference' => 'ORD-'.uniqid(),
            'channel' => 'pos',
            'status' => 'pending',
            'subtotal' => 50,
            'discount' => 0,
            'tax' => 0,
            'total' => 50,
            'paid_at' => null,
        ]);

        $paidOrder = Order::query()->where('vendor_id', $vendor->id)->whereNotNull('paid_at')->first();

        Refund::query()->create([
            'vendor_id' => $vendor->id,
            'order_id' => $paidOrder->id,
            'user_id' => $user->id,
            'reason' => 'test',
            'total' => 10,
            'status' => 'completed',
        ]);

        $response = $this->getJson('/api/admin/vendors?account_status=all');

        $response->assertOk();

        $row = collect($response->json('data'))->firstWhere('id', $vendor->id);
        $this->assertEquals(100.0, $row['financials']['sales_gross']);
        $this->assertEquals(10.0, $row['financials']['sales_refunds']);
        $this->assertEquals(90.0, $row['financials']['sales_net']);
        $this->assertEquals(90.0, $row['orders_total']);
    }

    public function test_admin_vendor_detail_includes_recent_ledger(): void
    {
        Sanctum::actingAs($this->createSuperAdmin());

        $vendor = $this->createVendor();

        BillingPayment::query()->create([
            'vendor_id' => $vendor->id,
            'amount' => 99,
            'method' => 'stripe',
            'status' => 'paid',
            'paid_at' => now(),
        ]);

        $response = $this->getJson("/api/admin/vendors/{$vendor->id}");

        $response->assertOk()
            ->assertJsonPath('data.financials.billing_collected', 99)
            ->assertJsonCount(1, 'data.financials.recent_payments');
    }
}
