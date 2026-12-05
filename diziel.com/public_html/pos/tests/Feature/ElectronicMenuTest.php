<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use App\Models\Role;
use App\Models\User;
use App\Models\Vendor;
use App\Services\PermissionRegistryService;
use App\Services\VendorRoleService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ElectronicMenuTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        app(PermissionRegistryService::class)->sync();
    }

    /** @return array{0: Vendor, 1: User} */
    private function createVendorWithOwner(): array
    {
        $planId = DB::table('plans')->where('slug', 'free')->value('id');

        $vendor = Vendor::query()->create([
            'name'      => 'V'.uniqid(),
            'slug'      => 'v-'.uniqid(),
            'plan_id'   => $planId,
            'timezone'  => 'UTC',
            'currency'  => 'EGP',
            'status'    => 'active',
            'is_active' => true,
        ]);

        app(VendorRoleService::class)->provisionDefaults($vendor);

        $user = User::query()->create([
            'vendor_id' => $vendor->id,
            'name'      => 'Owner',
            'email'     => 'owner-'.uniqid().'@example.com',
            'password'  => Hash::make('password'),
            'is_active' => true,
        ]);

        $ownerRole = Role::query()->where('vendor_id', $vendor->id)->where('name', 'Owner')->firstOrFail();
        $user->roles()->sync([$ownerRole->id]);

        return [$vendor, $user];
    }

    private function makeProduct(Vendor $vendor, string $name, float $price): Product
    {
        $category = Category::query()->create([
            'vendor_id' => $vendor->id,
            'name'      => 'Drinks',
            'is_active' => true,
        ]);

        return Product::query()->create([
            'vendor_id'   => $vendor->id,
            'category_id' => $category->id,
            'name'        => $name,
            'sku'         => 'SKU-'.uniqid(),
            'price'       => $price,
            'is_active'   => true,
        ]);
    }

    public function test_menu_is_auto_created_on_first_fetch(): void
    {
        [$vendor, $owner] = $this->createVendorWithOwner();
        Sanctum::actingAs($owner);

        $data = $this->getJson('/api/menu')->assertOk()->json('data');

        $this->assertNotEmpty($data['slug']);
        $this->assertTrue($data['is_active']);
        $this->assertDatabaseHas('vendor_menus', ['vendor_id' => $vendor->id]);
    }

    public function test_owner_can_update_settings_and_save_product_config(): void
    {
        [$vendor, $owner] = $this->createVendorWithOwner();
        $product = $this->makeProduct($vendor, 'Espresso', 50);
        Sanctum::actingAs($owner);

        $this->putJson('/api/menu', ['name' => 'My Menu', 'slug' => 'my-menu', 'show_prices' => false])
            ->assertOk()
            ->assertJsonPath('data.name', 'My Menu')
            ->assertJsonPath('data.slug', 'my-menu')
            ->assertJsonPath('data.show_prices', false);

        $this->putJson('/api/menu/products', [
            'products' => [
                ['product_id' => $product->id, 'menu_price' => 45.5, 'is_visible' => true, 'display_order' => 0],
            ],
        ])->assertOk();

        $this->assertDatabaseHas('menu_product_configs', [
            'vendor_id'  => $vendor->id,
            'product_id' => $product->id,
            'is_visible' => true,
        ]);

        $items = $this->getJson('/api/menu/products')->assertOk()->json('data');
        $this->assertEquals(45.5, $items[0]['effective_price']);
        $this->assertEquals(50, $items[0]['original_price']);
    }

    public function test_public_menu_returns_only_visible_products_by_slug(): void
    {
        [$vendor, $owner] = $this->createVendorWithOwner();
        $visible = $this->makeProduct($vendor, 'Latte', 60);
        $hidden  = $this->makeProduct($vendor, 'Secret', 99);
        Sanctum::actingAs($owner);

        $this->putJson('/api/menu', ['slug' => 'cafe-x'])->assertOk();
        $this->putJson('/api/menu/products', [
            'products' => [
                ['product_id' => $visible->id, 'is_visible' => true, 'display_order' => 0],
                ['product_id' => $hidden->id, 'is_visible' => false, 'display_order' => 1],
            ],
        ])->assertOk();

        // Public, no auth.
        app('auth')->forgetGuards();
        $products = $this->getJson('/api/public/menu/cafe-x/products')->assertOk()->json('data');

        $this->assertCount(1, $products);
        $this->assertSame('Latte', $products[0]['product_name']);

        $this->getJson('/api/public/menu/cafe-x')->assertOk()->assertJsonPath('data.slug', 'cafe-x');
        $this->getJson('/api/public/menu/does-not-exist')->assertNotFound();
    }

    public function test_tenant_isolation_blocks_cross_vendor_products(): void
    {
        [$vendorA, $ownerA] = $this->createVendorWithOwner();
        [$vendorB] = $this->createVendorWithOwner();
        $foreignProduct = $this->makeProduct($vendorB, 'Foreign', 10);

        Sanctum::actingAs($ownerA);

        $this->putJson('/api/menu/products', [
            'products' => [
                ['product_id' => $foreignProduct->id, 'is_visible' => true],
            ],
        ])->assertStatus(422);
    }
}
