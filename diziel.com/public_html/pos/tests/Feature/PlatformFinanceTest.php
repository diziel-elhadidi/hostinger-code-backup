<?php

namespace Tests\Feature;

use App\Models\BillingPayment;
use App\Models\PlatformFinanceCategory;
use App\Models\PlatformFinanceEntry;
use App\Models\User;
use App\Models\Vendor;
use App\Services\BillingService;
use Database\Seeders\PlatformFinanceCategorySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PlatformFinanceTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(PlatformFinanceCategorySeeder::class);
    }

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

    private function revenueCategory(): PlatformFinanceCategory
    {
        return PlatformFinanceCategory::query()
            ->where('type', 'revenue')
            ->where('slug', 'subscriptions')
            ->firstOrFail();
    }

    private function expenseCategory(): PlatformFinanceCategory
    {
        return PlatformFinanceCategory::query()
            ->where('type', 'expense')
            ->where('slug', 'marketing')
            ->firstOrFail();
    }

    public function test_admin_can_create_revenue_and_expense_entries(): void
    {
        Sanctum::actingAs($this->createSuperAdmin());

        $revenueCat = $this->revenueCategory();
        $expenseCat = $this->expenseCategory();

        $revenue = $this->postJson('/api/admin/finance/entries', [
            'type' => 'revenue',
            'category_id' => $revenueCat->id,
            'amount' => 199.99,
            'title' => 'Annual plan upgrade',
            'entry_date' => now()->toDateString(),
            'status' => 'confirmed',
        ]);
        $revenue->assertCreated();
        $revenue->assertJsonPath('data.type', 'revenue');
        $revenue->assertJsonPath('data.amount', 199.99);

        $expense = $this->postJson('/api/admin/finance/entries', [
            'type' => 'expense',
            'category_id' => $expenseCat->id,
            'amount' => 50,
            'title' => 'Google Ads campaign',
            'entry_date' => now()->toDateString(),
            'status' => 'confirmed',
        ]);
        $expense->assertCreated();
        $expense->assertJsonPath('data.type', 'expense');
    }

    public function test_summary_reflects_confirmed_entries(): void
    {
        Sanctum::actingAs($this->createSuperAdmin());

        $this->postJson('/api/admin/finance/entries', [
            'type' => 'revenue',
            'category_id' => $this->revenueCategory()->id,
            'amount' => 100,
            'title' => 'Sub A',
            'entry_date' => now()->toDateString(),
        ])->assertCreated();

        $this->postJson('/api/admin/finance/entries', [
            'type' => 'expense',
            'category_id' => $this->expenseCategory()->id,
            'amount' => 30,
            'title' => 'Ads',
            'entry_date' => now()->toDateString(),
        ])->assertCreated();

        $from = now()->startOfMonth()->toDateString();
        $to = now()->endOfMonth()->toDateString();

        $summary = $this->getJson("/api/admin/finance/summary?from={$from}&to={$to}");
        $summary->assertOk();
        $this->assertEquals(100.0, (float) $summary->json('data.revenue_total'));
        $this->assertEquals(30.0, (float) $summary->json('data.expense_total'));
        $this->assertEquals(70.0, (float) $summary->json('data.net_profit'));
    }

    public function test_mark_paid_billing_payment_creates_finance_entry(): void
    {
        Sanctum::actingAs($this->createSuperAdmin());

        $planId = DB::table('plans')->where('slug', 'free')->value('id');
        $vendor = Vendor::query()->create([
            'name' => 'Bill Vendor',
            'slug' => 'bill-'.uniqid(),
            'plan_id' => $planId,
            'timezone' => 'UTC',
            'currency' => 'USD',
            'status' => 'active',
            'is_active' => true,
        ]);

        $payment = BillingPayment::query()->create([
            'vendor_id' => $vendor->id,
            'amount' => 29,
            'method' => 'card',
            'status' => 'pending',
        ]);

        app(BillingService::class)->markPaid($payment);

        $this->assertDatabaseHas('platform_finance_entries', [
            'billing_payment_id' => $payment->id,
            'type' => 'revenue',
            'amount' => 29,
            'status' => 'confirmed',
        ]);

        $entry = PlatformFinanceEntry::query()->where('billing_payment_id', $payment->id)->first();
        $this->assertNotNull($entry);

        $update = $this->putJson("/api/admin/finance/entries/{$entry->id}", [
            'title' => 'Should fail',
        ]);
        $update->assertStatus(422);

        $void = $this->postJson("/api/admin/finance/entries/{$entry->id}/void");
        $void->assertOk();
        $void->assertJsonPath('data.status', 'void');
    }

    public function test_category_type_mismatch_is_rejected(): void
    {
        Sanctum::actingAs($this->createSuperAdmin());

        $response = $this->postJson('/api/admin/finance/entries', [
            'type' => 'revenue',
            'category_id' => $this->expenseCategory()->id,
            'amount' => 10,
            'title' => 'Bad combo',
            'entry_date' => now()->toDateString(),
        ]);

        $response->assertStatus(422);
    }

    public function test_admin_can_manage_custom_categories(): void
    {
        Sanctum::actingAs($this->createSuperAdmin());

        $created = $this->postJson('/api/admin/finance/categories', [
            'type' => 'revenue',
            'name' => 'Partner referrals',
            'color' => 'blue',
        ]);
        $created->assertCreated();
        $id = $created->json('data.id');

        $this->putJson("/api/admin/finance/categories/{$id}", [
            'name' => 'Partner revenue',
            'is_active' => true,
        ])->assertOk();

        $list = $this->getJson('/api/admin/finance/categories?type=revenue');
        $list->assertOk();
        $this->assertTrue(
            collect($list->json('data'))->contains(fn ($c) => $c['slug'] === $created->json('data.slug'))
        );
    }
}
