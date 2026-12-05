<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Order;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Models\Vendor;
use App\Support\OrderFulfillmentStatus;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OrderFulfillmentStatusTest extends TestCase
{
    use RefreshDatabase;

    /** @param list<string> $permissions
     *  @return array{0: Vendor, 1: User, 2: Order}
     */
    private function seedVendorUserOrder(
        string $fulfillment = OrderFulfillmentStatus::PREPARING,
        array $permissions = ['orders.create']
    ): array
    {
        $planId = DB::table('plans')->where('slug', 'free')->value('id');

        $vendor = Vendor::query()->create([
            'name' => 'V ' . uniqid(),
            'slug' => 'v-' . uniqid(),
            'plan_id' => $planId,
            'timezone' => 'UTC',
            'currency' => 'USD',
            'is_active' => true,
            'default_order_status' => OrderFulfillmentStatus::READY,
        ]);

        $user = User::query()->create([
            'vendor_id' => $vendor->id,
            'name' => 'U',
            'email' => 'u-' . uniqid() . '@example.com',
            'password' => Hash::make('password'),
            'is_active' => true,
        ]);

        $role = Role::query()->create([
            'vendor_id' => $vendor->id,
            'name' => 'R ' . uniqid(),
            'is_system' => false,
        ]);
        $permissionIds = collect($permissions)->map(
            fn (string $name) => Permission::query()->firstOrCreate(
                ['name' => $name],
                ['group' => explode('.', $name)[0] ?? 'general']
            )->id
        );
        $role->permissions()->sync($permissionIds->all());
        $user->roles()->sync([$role->id]);

        $branch = Branch::query()->create([
            'vendor_id' => $vendor->id,
            'name' => 'B',
            'is_active' => true,
            'is_main' => true,
        ]);

        $order = Order::query()->create([
            'vendor_id' => $vendor->id,
            'branch_id' => $branch->id,
            'warehouse_id' => null,
            'shift_id' => null,
            'user_id' => $user->id,
            'customer_id' => null,
            'reference' => 'ORD-TEST-' . strtoupper(uniqid()),
            'status' => 'paid',
            'fulfillment_status' => $fulfillment,
            'subtotal' => 10,
            'discount' => 0,
            'tax' => 0,
            'total' => 10,
            'note' => null,
            'paid_at' => now(),
        ]);

        return [$vendor, $user, $order];
    }

    public function test_patch_status_preparing_to_ready(): void
    {
        [, $user, $order] = $this->seedVendorUserOrder(OrderFulfillmentStatus::PREPARING);
        Sanctum::actingAs($user);

        $this->patchJson("/api/orders/{$order->id}/status", [
            'fulfillment_status' => OrderFulfillmentStatus::READY,
        ])->assertOk()
            ->assertJsonPath('data.fulfillment_status', OrderFulfillmentStatus::READY);

        $this->assertSame(OrderFulfillmentStatus::READY, $order->fresh()->fulfillment_status);
    }

    public function test_patch_status_preparing_to_cancelled(): void
    {
        [, $user, $order] = $this->seedVendorUserOrder(OrderFulfillmentStatus::PREPARING);
        Sanctum::actingAs($user);

        $this->patchJson("/api/orders/{$order->id}/status", [
            'fulfillment_status' => OrderFulfillmentStatus::CANCELLED,
        ])->assertOk();

        $this->assertSame(OrderFulfillmentStatus::CANCELLED, $order->fresh()->fulfillment_status);
    }

    public function test_patch_status_ready_to_completed(): void
    {
        [, $user, $order] = $this->seedVendorUserOrder(OrderFulfillmentStatus::READY);
        Sanctum::actingAs($user);

        $this->patchJson("/api/orders/{$order->id}/status", [
            'fulfillment_status' => OrderFulfillmentStatus::COMPLETED,
        ])->assertOk();

        $this->assertSame(OrderFulfillmentStatus::COMPLETED, $order->fresh()->fulfillment_status);
    }

    public function test_patch_status_allows_skip_to_completed_from_preparing(): void
    {
        [, $user, $order] = $this->seedVendorUserOrder(OrderFulfillmentStatus::PREPARING);
        Sanctum::actingAs($user);

        $this->patchJson("/api/orders/{$order->id}/status", [
            'fulfillment_status' => OrderFulfillmentStatus::COMPLETED,
        ])->assertOk()
            ->assertJsonPath('data.fulfillment_status', OrderFulfillmentStatus::COMPLETED);
    }

    public function test_patch_status_allows_revert_from_completed_to_ready(): void
    {
        [, $user, $order] = $this->seedVendorUserOrder(OrderFulfillmentStatus::COMPLETED);
        Sanctum::actingAs($user);

        $this->patchJson("/api/orders/{$order->id}/status", [
            'fulfillment_status' => OrderFulfillmentStatus::READY,
        ])->assertOk()
            ->assertJsonPath('data.fulfillment_status', OrderFulfillmentStatus::READY);
    }

    public function test_vendor_settings_updates_default_order_status(): void
    {
        [$vendor, $user] = $this->seedVendorUserOrder(
            OrderFulfillmentStatus::PREPARING,
            ['orders.create', 'branding.manage']
        );
        Sanctum::actingAs($user);

        $this->putJson('/api/vendor/settings', [
            'default_order_status' => OrderFulfillmentStatus::READY,
        ])->assertOk()
            ->assertJsonPath('data.default_order_status', OrderFulfillmentStatus::READY);

        $this->assertSame(OrderFulfillmentStatus::READY, $vendor->fresh()->default_order_status);
    }
}
