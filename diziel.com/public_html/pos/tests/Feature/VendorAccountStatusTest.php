<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\Vendor;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class VendorAccountStatusTest extends TestCase
{
    use RefreshDatabase;

    private function createTenant(): array
    {
        $planId = DB::table('plans')->where('slug', 'free')->value('id');

        $vendor = Vendor::query()->create([
            'name' => 'Tenant '.uniqid(),
            'slug' => 't-'.uniqid(),
            'plan_id' => $planId,
            'timezone' => 'UTC',
            'currency' => 'USD',
            'status' => 'active',
            'is_active' => true,
        ]);

        $user = User::query()->create([
            'vendor_id' => $vendor->id,
            'name' => 'Member',
            'email' => 'member-'.uniqid().'@example.com',
            'password' => Hash::make('password'),
            'is_active' => true,
        ]);

        return [$vendor, $user];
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

    public function test_login_rejected_when_vendor_account_suspended(): void
    {
        [$vendor, $user] = $this->createTenant();
        $vendor->update(['status' => 'suspended', 'is_active' => false]);

        $this->postJson('/api/auth/login', [
            'email' => $user->email,
            'password' => 'password',
        ])
            ->assertStatus(403)
            ->assertJsonPath('code', 'vendor_account_inactive')
            ->assertJsonPath('status', 'suspended');
    }

    public function test_authenticated_tenant_blocked_from_me_when_vendor_suspended(): void
    {
        [$vendor, $user] = $this->createTenant();
        Sanctum::actingAs($user);
        $vendor->update(['status' => 'suspended', 'is_active' => false]);

        $this->getJson('/api/auth/me')
            ->assertStatus(403)
            ->assertJsonPath('code', 'vendor_account_inactive');
    }

    public function test_admin_toggle_status_flips_between_active_and_suspended(): void
    {
        [$vendor] = $this->createTenant();
        $admin = $this->createSuperAdmin();
        Sanctum::actingAs($admin);

        $this->postJson("/api/admin/vendors/{$vendor->id}/toggle-status")
            ->assertOk()
            ->assertJsonPath('data.status', 'suspended');

        $vendor->refresh();
        $this->assertSame('suspended', $vendor->status);
        $this->assertFalse($vendor->is_active);

        $this->postJson("/api/admin/vendors/{$vendor->id}/toggle-status")
            ->assertOk()
            ->assertJsonPath('data.status', 'active');

        $vendor->refresh();
        $this->assertSame('active', $vendor->status);
        $this->assertTrue($vendor->is_active);
    }

    public function test_admin_vendor_index_defaults_to_active_accounts_only(): void
    {
        [$activeVendor] = $this->createTenant();
        [$suspendedVendor,] = $this->createTenant();
        $suspendedVendor->update(['status' => 'suspended', 'is_active' => false]);

        $admin = $this->createSuperAdmin();
        Sanctum::actingAs($admin);

        $ids = collect($this->getJson('/api/admin/vendors?per_page=100')->json('data'))->pluck('id');
        $this->assertTrue($ids->contains($activeVendor->id));
        $this->assertFalse($ids->contains($suspendedVendor->id));

        $idsAll = collect($this->getJson('/api/admin/vendors?account_status=all&per_page=100')->json('data'))->pluck('id');
        $this->assertTrue($idsAll->contains($suspendedVendor->id));
    }
}
