<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Order;
use App\Models\Permission;
use App\Models\Product;
use App\Models\Role;
use App\Models\StockMovement;
use App\Models\User;
use App\Models\UserDevice;
use App\Models\Vendor;
use App\Models\Warehouse;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class UserDeviceAndOrderRefactorTest extends TestCase
{
    use RefreshDatabase;

    private function createVendorAndUser(array $permissionNames = []): array
    {
        $planId = DB::table('plans')->where('slug', 'free')->value('id');

        $vendor = Vendor::query()->create([
            'name' => 'Vendor ' . uniqid(),
            'slug' => 'vendor-' . uniqid(),
            'plan_id' => $planId,
            'timezone' => 'UTC',
            'currency' => 'USD',
            'is_active' => true,
        ]);

        $user = User::query()->create([
            'vendor_id' => $vendor->id,
            'name' => 'User Test',
            'email' => 'user-' . uniqid() . '@example.com',
            'password' => Hash::make('password'),
            'is_active' => true,
        ]);

        if (! empty($permissionNames)) {
            $role = Role::query()->create([
                'vendor_id' => $vendor->id,
                'name' => 'Role ' . uniqid(),
                'is_system' => false,
            ]);

            $permissionIds = collect($permissionNames)->map(function (string $name) {
                return Permission::query()
                    ->firstOrCreate(['name' => $name], ['group' => explode('.', $name)[0] ?? 'general'])
                    ->id;
            });
            $role->permissions()->sync($permissionIds->all());
            $user->roles()->sync([$role->id]);
        }

        return [$vendor, $user];
    }

    private function createBranchWarehouseProduct(User $user, Vendor $vendor): array
    {
        $branch = Branch::query()->create([
            'vendor_id' => $vendor->id,
            'name' => 'Branch ' . uniqid(),
            'is_active' => true,
            'is_main' => true,
        ]);

        $warehouse = Warehouse::query()->create([
            'vendor_id' => $vendor->id,
            'branch_id' => $branch->id,
            'code' => 'WH-' . substr(uniqid(), -5),
            'name' => 'Warehouse ' . uniqid(),
            'type' => 'main',
            'is_default' => true,
            'is_active' => true,
        ]);

        $product = Product::query()->create([
            'vendor_id' => $vendor->id,
            'name' => 'Product ' . uniqid(),
            'sku' => 'SKU-' . uniqid(),
            'category_id' => null,
            'price' => 25,
            'cost' => 5,
            'track_stock' => true,
            'is_active' => true,
        ]);

        DB::table('inventory_balances')->insert([
            'id' => (string) str()->ulid(),
            'vendor_id' => $vendor->id,
            'branch_id' => $branch->id,
            'warehouse_id' => $warehouse->id,
            'product_id' => $product->id,
            'on_hand_qty' => 100,
            'reserved_qty' => 0,
            'average_cost' => 5,
            'last_movement_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return [$branch, $warehouse, $product];
    }

    public function test_login_creates_user_device_and_logs_activity(): void
    {
        [, $user] = $this->createVendorAndUser();
        $ip = '203.0.113.10';
        $ua = 'Mozilla/5.0 TestBrowser';
        $acceptLanguage = 'en-US,en;q=0.9';
        $deviceToken = 'device-token-login-1';

        $response = $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders([
                'User-Agent' => $ua,
                'Accept-Language' => $acceptLanguage,
                'X-Device-Token' => $deviceToken,
            ])
            ->postJson('/api/auth/login', [
                'email' => $user->email,
                'password' => 'password',
            ])
            ->assertOk()
            ->assertJsonStructure(['token', 'user']);

        $rotatedToken = (string) $response->json('device_token');
        $this->assertNotSame('', $rotatedToken);
        $this->assertNotSame($deviceToken, $rotatedToken);

        $fingerprint = hash('sha256', trim($ua) . '|' . trim($ip) . '|' . trim($acceptLanguage));

        $this->assertDatabaseHas('user_devices', [
            'user_id' => $user->id,
            'vendor_id' => $user->vendor_id,
            'device_fingerprint' => $fingerprint,
            'device_token' => $rotatedToken,
            'is_blocked' => 0,
        ]);
        $this->assertDatabaseHas('activity_logs', [
            'user_id' => $user->id,
            'vendor_id' => $user->vendor_id,
            'action' => 'auth.login',
        ]);
        $this->assertDatabaseHas('audit_logs', [
            'user_id' => $user->id,
            'vendor_id' => $user->vendor_id,
            'action' => 'auth.login',
        ]);
    }

    public function test_login_stores_device_location_when_geolocation_succeeds(): void
    {
        [, $user] = $this->createVendorAndUser();
        $ip = '8.8.8.8';
        $ua = 'Mozilla/5.0 GeoBrowser';
        $acceptLanguage = 'en-US,en;q=0.9';
        $fingerprint = hash('sha256', trim($ua) . '|' . trim($ip) . '|' . trim($acceptLanguage));

        Http::fake([
            'http://ip-api.com/*' => Http::response([
                'status' => 'success',
                'city' => 'Mountain View',
                'country' => 'United States',
            ], 200),
        ]);

        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders(['User-Agent' => $ua, 'Accept-Language' => $acceptLanguage])
            ->postJson('/api/auth/login', [
                'email' => $user->email,
                'password' => 'password',
            ])
            ->assertOk();

        $this->assertDatabaseHas('user_devices', [
            'user_id' => $user->id,
            'vendor_id' => $user->vendor_id,
            'device_fingerprint' => $fingerprint,
            'city' => 'Mountain View',
            'country' => 'United States',
        ]);
    }

    public function test_duplicate_incoming_device_token_is_invalidated_for_other_user(): void
    {
        [$vendor, $user] = $this->createVendorAndUser();
        [, $otherUser] = $this->createVendorAndUser();
        $otherUser->update(['vendor_id' => $vendor->id]);

        UserDevice::query()->create([
            'user_id' => $otherUser->id,
            'vendor_id' => $vendor->id,
            'device_name' => 'Stolen token device',
            'ip_address' => '203.0.113.200',
            'user_agent' => 'Mozilla/5.0 OtherUser',
            'device_fingerprint' => hash('sha256', 'Mozilla/5.0 OtherUser|203.0.113.200|en-US'),
            'device_token' => 'shared-token',
            'is_blocked' => false,
            'last_login_at' => now()->subDay(),
        ]);

        Http::fake(['*' => Http::response(['status' => 'fail'], 200)]);

        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.201'])
            ->withHeaders([
                'User-Agent' => 'Mozilla/5.0 CurrentUser',
                'Accept-Language' => 'en-US',
                'X-Device-Token' => 'shared-token',
            ])
            ->postJson('/api/auth/login', [
                'email' => $user->email,
                'password' => 'password',
            ])
            ->assertOk();

        $this->assertDatabaseMissing('user_devices', [
            'user_id' => $otherUser->id,
            'vendor_id' => $vendor->id,
            'device_token' => 'shared-token',
        ]);
    }

    public function test_login_reuses_same_browser_device_row_by_ip_and_user_agent(): void
    {
        [, $user] = $this->createVendorAndUser();
        Http::fake(['*' => Http::response(['status' => 'fail'], 200)]);

        $ip = '203.0.113.210';
        $ua = 'Mozilla/5.0 StableBrowser';
        $lang = 'en-US';

        $first = $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders([
                'User-Agent' => $ua,
                'Accept-Language' => $lang,
                'X-Device-Token' => 'first-token',
            ])
            ->postJson('/api/auth/login', [
                'email' => $user->email,
                'password' => 'password',
            ])
            ->assertOk();

        $firstRotated = (string) $first->json('device_token');
        $this->assertNotSame('', $firstRotated);
        $firstDeviceId = UserDevice::query()->where('user_id', $user->id)->value('id');
        $this->assertNotNull($firstDeviceId);

        $second = $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders([
                'User-Agent' => $ua,
                'Accept-Language' => $lang,
                'X-Device-Token' => 'second-token',
            ])
            ->postJson('/api/auth/login', [
                'email' => $user->email,
                'password' => 'password',
            ])
            ->assertOk();

        $secondRotated = (string) $second->json('device_token');
        $this->assertNotSame('', $secondRotated);
        $this->assertNotSame($firstRotated, $secondRotated);

        $this->assertSame(1, UserDevice::query()->where('user_id', $user->id)->count());
        $this->assertDatabaseHas('user_devices', [
            'id' => $firstDeviceId,
            'user_id' => $user->id,
            'ip_address' => $ip,
            'user_agent' => $ua,
            'device_token' => $secondRotated,
        ]);
    }

    public function test_login_groups_multiple_browsers_on_same_physical_device_into_single_row(): void
    {
        [, $user] = $this->createVendorAndUser();
        Http::fake(['*' => Http::response(['status' => 'fail'], 200)]);

        $ip = '203.0.113.220';
        $lang = 'en-US,en;q=0.9';

        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders([
                'User-Agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36',
                'Accept-Language' => $lang,
                'X-Device-Token' => 'chrome-token',
            ])
            ->postJson('/api/auth/login', [
                'email' => $user->email,
                'password' => 'password',
            ])
            ->assertOk();

        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders([
                'User-Agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0',
                'Accept-Language' => $lang,
                'X-Device-Token' => 'firefox-token',
            ])
            ->postJson('/api/auth/login', [
                'email' => $user->email,
                'password' => 'password',
            ])
            ->assertOk();

        $this->assertSame(1, UserDevice::query()->where('user_id', $user->id)->count());
    }

    public function test_login_is_rejected_for_blocked_device(): void
    {
        [, $user] = $this->createVendorAndUser();
        $ip = '203.0.113.11';
        $ua = 'Mozilla/5.0 BlockedBrowser';
        $acceptLanguage = 'en-US,en;q=0.9';
        $deviceToken = 'device-token-blocked-login';
        $fingerprint = hash('sha256', trim($ua) . '|' . trim($ip) . '|' . trim($acceptLanguage));

        UserDevice::query()->create([
            'user_id' => $user->id,
            'vendor_id' => $user->vendor_id,
            'device_name' => 'Blocked device',
            'ip_address' => $ip,
            'user_agent' => $ua,
            'device_fingerprint' => $fingerprint,
            'device_token' => $deviceToken,
            'is_blocked' => true,
            'last_login_at' => now()->subDay(),
        ]);

        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders([
                'User-Agent' => $ua,
                'Accept-Language' => $acceptLanguage,
                'X-Device-Token' => $deviceToken,
            ])
            ->postJson('/api/auth/login', [
                'email' => $user->email,
                'password' => 'password',
            ])
            ->assertStatus(403)
            ->assertJsonPath('message', 'Device blocked')
            ->assertJsonPath('code', 'device_blocked');
    }

    public function test_devices_listing_includes_user_fields_and_marks_current_device(): void
    {
        [$vendor, $user] = $this->createVendorAndUser();
        Sanctum::actingAs($user);

        $ip = '203.0.113.21';
        $ua = 'Mozilla/5.0 CurrentDeviceBrowser';
        $acceptLanguage = 'en-US,en;q=0.9';
        $deviceToken = 'device-token-listing';
        $fingerprint = hash('sha256', trim($ua) . '|' . trim($ip) . '|' . trim($acceptLanguage));

        UserDevice::query()->create([
            'user_id' => $user->id,
            'vendor_id' => $vendor->id,
            'device_name' => 'Primary Device',
            'ip_address' => $ip,
            'city' => 'Riyadh',
            'country' => 'Saudi Arabia',
            'user_agent' => $ua,
            'device_fingerprint' => $fingerprint,
            'device_token' => $deviceToken,
            'is_blocked' => false,
            'last_login_at' => now(),
        ]);

        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders([
                'User-Agent' => $ua,
                'Accept-Language' => $acceptLanguage,
                'X-Device-Token' => $deviceToken,
            ])
            ->getJson('/api/settings/devices')
            ->assertOk()
            ->assertJsonPath('data.0.user.name', $user->name)
            ->assertJsonPath('data.0.user.email', $user->email)
            ->assertJsonPath('data.0.city', 'Riyadh')
            ->assertJsonPath('data.0.country', 'Saudi Arabia')
            ->assertJsonPath('data.0.device_token', $deviceToken)
            ->assertJsonPath('data.0.is_current_device', true);
    }

    public function test_devices_listing_marks_stale_devices_as_expired(): void
    {
        [$vendor, $user] = $this->createVendorAndUser();
        Sanctum::actingAs($user);
        Config::set('pos.device_expiry_days', 30);

        UserDevice::query()->create([
            'user_id' => $user->id,
            'vendor_id' => $vendor->id,
            'device_name' => 'Old device',
            'ip_address' => '203.0.113.22',
            'user_agent' => 'Mozilla/5.0 Old',
            'device_fingerprint' => hash('sha256', 'Mozilla/5.0 Old|203.0.113.22|en-US'),
            'device_token' => 'old-token',
            'is_blocked' => false,
            'is_expired' => false,
            'last_login_at' => now()->subDays(45),
        ]);

        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.22'])
            ->withHeaders([
                'User-Agent' => 'Mozilla/5.0 Old',
                'Accept-Language' => 'en-US',
                'X-Device-Token' => 'old-token',
            ])
            ->getJson('/api/settings/devices')
            ->assertOk()
            ->assertJsonPath('data.0.is_expired', true);
    }

    public function test_blocked_device_is_forced_logged_out_on_next_request_and_tokens_are_revoked(): void
    {
        [$vendor, $user] = $this->createVendorAndUser();

        $token = $user->createToken('pos-token')->plainTextToken;
        $this->assertSame(1, $user->tokens()->count());

        $ip = '203.0.113.12';
        $ua = 'Mozilla/5.0 ForcedLogoutBrowser';
        $acceptLanguage = 'en-US,en;q=0.9';
        $deviceToken = 'device-token-forced-logout';
        $fingerprint = hash('sha256', trim($ua) . '|' . trim($ip) . '|' . trim($acceptLanguage));

        UserDevice::query()->create([
            'user_id' => $user->id,
            'vendor_id' => $vendor->id,
            'device_name' => 'Current device',
            'ip_address' => $ip,
            'user_agent' => $ua,
            'device_fingerprint' => $fingerprint,
            'device_token' => $deviceToken,
            'is_blocked' => true,
            'last_login_at' => now(),
        ]);

        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders([
                'Authorization' => 'Bearer ' . $token,
                'User-Agent' => $ua,
                'Accept-Language' => $acceptLanguage,
                'X-Device-Token' => $deviceToken,
            ])
            ->getJson('/api/auth/me')
            ->assertStatus(403)
            ->assertJsonPath('message', 'Device blocked')
            ->assertJsonPath('code', 'device_blocked');

        $this->assertDatabaseCount('personal_access_tokens', 0);

        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders([
                'Authorization' => 'Bearer ' . $token,
                'User-Agent' => $ua,
                'Accept-Language' => $acceptLanguage,
                'X-Device-Token' => $deviceToken,
            ])
            ->getJson('/api/auth/me')
            ->assertStatus(403)
            ->assertJsonPath('code', 'device_blocked');
    }

    public function test_blocked_device_token_blocks_other_browser_with_same_token(): void
    {
        [$vendor, $user] = $this->createVendorAndUser();

        $token = $user->createToken('pos-token')->plainTextToken;
        $this->assertSame(1, $user->tokens()->count());

        $deviceToken = 'shared-device-token-123';
        $ip = '203.0.113.50';
        $blockedUa = 'Mozilla/5.0 BrowserA';
        $blockedAcceptLanguage = 'en-US,en;q=0.9';
        $blockedFingerprint = hash('sha256', trim($blockedUa) . '|' . trim($ip) . '|' . trim($blockedAcceptLanguage));

        UserDevice::query()->create([
            'user_id' => $user->id,
            'vendor_id' => $vendor->id,
            'device_name' => 'Shared device browser A',
            'ip_address' => $ip,
            'user_agent' => $blockedUa,
            'device_fingerprint' => $blockedFingerprint,
            'device_token' => $deviceToken,
            'is_blocked' => true,
            'last_login_at' => now(),
        ]);

        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders([
                'Authorization' => 'Bearer ' . $token,
                'User-Agent' => 'Mozilla/5.0 BrowserB',
                'Accept-Language' => 'fr-FR,fr;q=0.9',
                'X-Device-Token' => $deviceToken,
            ])
            ->getJson('/api/auth/me')
            ->assertStatus(403)
            ->assertJsonPath('code', 'device_blocked');

        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_blocked_device_token_does_not_block_different_token_on_same_ip(): void
    {
        [$vendor, $user] = $this->createVendorAndUser();
        $token = $user->createToken('pos-token')->plainTextToken;

        $ip = '203.0.113.51';
        $blockedUa = 'Mozilla/5.0 BrowserA';
        $blockedAcceptLanguage = 'en-US,en;q=0.9';
        $blockedFingerprint = hash('sha256', trim($blockedUa) . '|' . trim($ip) . '|' . trim($blockedAcceptLanguage));

        UserDevice::query()->create([
            'user_id' => $user->id,
            'vendor_id' => $vendor->id,
            'device_name' => 'Blocked token device',
            'ip_address' => $ip,
            'user_agent' => $blockedUa,
            'device_fingerprint' => $blockedFingerprint,
            'device_token' => 'blocked-token',
            'is_blocked' => true,
            'last_login_at' => now(),
        ]);

        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders([
                'Authorization' => 'Bearer ' . $token,
                'User-Agent' => 'Mozilla/5.0 BrowserB',
                'Accept-Language' => 'en-GB,en;q=0.9',
                'X-Device-Token' => 'other-token',
            ])
            ->getJson('/api/auth/me')
            ->assertOk();
    }

    public function test_blocking_updates_matching_token_or_same_ip_and_user_agent_rows(): void
    {
        [$vendor, $user] = $this->createVendorAndUser();
        Sanctum::actingAs($user);

        $target = UserDevice::query()->create([
            'user_id' => $user->id,
            'vendor_id' => $vendor->id,
            'device_name' => 'Main',
            'ip_address' => '203.0.113.60',
            'user_agent' => 'Mozilla/5.0 SharedUA',
            'device_fingerprint' => hash('sha256', 'A'),
            'device_token' => 'token-main',
            'is_blocked' => false,
            'last_login_at' => now(),
        ]);

        $sameToken = UserDevice::query()->create([
            'user_id' => $user->id,
            'vendor_id' => $vendor->id,
            'device_name' => 'Same token',
            'ip_address' => '203.0.113.61',
            'user_agent' => 'Mozilla/5.0 OtherUA',
            'device_fingerprint' => hash('sha256', 'B'),
            'device_token' => 'token-main',
            'is_blocked' => false,
            'last_login_at' => now(),
        ]);

        $sameIpUa = UserDevice::query()->create([
            'user_id' => $user->id,
            'vendor_id' => $vendor->id,
            'device_name' => 'Same IP+UA',
            'ip_address' => '203.0.113.60',
            'user_agent' => 'Mozilla/5.0 SharedUA',
            'device_fingerprint' => hash('sha256', 'C'),
            'device_token' => 'token-other',
            'is_blocked' => false,
            'last_login_at' => now(),
        ]);

        $unrelated = UserDevice::query()->create([
            'user_id' => $user->id,
            'vendor_id' => $vendor->id,
            'device_name' => 'Unrelated',
            'ip_address' => '203.0.113.99',
            'user_agent' => 'Mozilla/5.0 Unique',
            'device_fingerprint' => hash('sha256', 'D'),
            'device_token' => 'token-unrelated',
            'is_blocked' => false,
            'last_login_at' => now(),
        ]);

        $this->postJson('/api/settings/devices/' . $target->id . '/block')
            ->assertOk();

        $this->assertDatabaseHas('user_devices', ['id' => $target->id, 'is_blocked' => 1]);
        $this->assertDatabaseHas('user_devices', ['id' => $sameToken->id, 'is_blocked' => 1]);
        $this->assertDatabaseHas('user_devices', ['id' => $sameIpUa->id, 'is_blocked' => 1]);
        $this->assertDatabaseHas('user_devices', ['id' => $unrelated->id, 'is_blocked' => 0]);
    }

    public function test_middleware_blocks_other_browser_with_same_device_key(): void
    {
        [$vendor, $user] = $this->createVendorAndUser();
        $token = $user->createToken('pos-token')->plainTextToken;

        $ip = '203.0.113.61';
        $lang = 'en-US,en;q=0.9';
        $deviceKey = hash('sha256', $ip . '|' . $lang . '|Windows');

        UserDevice::query()->create([
            'user_id' => $user->id,
            'vendor_id' => $vendor->id,
            'device_name' => 'Blocked windows device',
            'ip_address' => $ip,
            'user_agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0.0.0 Safari/537.36',
            'device_fingerprint' => hash('sha256', 'x'),
            'device_token' => 'token-a',
            'device_key' => $deviceKey,
            'is_blocked' => true,
            'last_login_at' => now(),
        ]);

        $this->withServerVariables(['REMOTE_ADDR' => $ip])
            ->withHeaders([
                'Authorization' => 'Bearer ' . $token,
                'User-Agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0',
                'Accept-Language' => $lang,
                'X-Device-Token' => 'token-b',
            ])
            ->getJson('/api/auth/me')
            ->assertStatus(403)
            ->assertJsonPath('code', 'device_blocked');
    }

    public function test_suspicious_login_event_is_logged_for_new_device_token(): void
    {
        [$vendor, $user] = $this->createVendorAndUser();
        Http::fake(['*' => Http::response(['status' => 'success', 'country' => 'Saudi Arabia', 'city' => 'Riyadh'], 200)]);

        $this->withServerVariables(['REMOTE_ADDR' => '8.8.8.8'])
            ->withHeaders([
                'User-Agent' => 'Mozilla/5.0 First',
                'Accept-Language' => 'en-US',
                'X-Device-Token' => 'token-a',
            ])
            ->postJson('/api/auth/login', [
                'email' => $user->email,
                'password' => 'password',
            ])
            ->assertOk();

        $this->withServerVariables(['REMOTE_ADDR' => '1.1.1.1'])
            ->withHeaders([
                'User-Agent' => 'Mozilla/5.0 Second',
                'Accept-Language' => 'en-US',
                'X-Device-Token' => 'token-b',
            ])
            ->postJson('/api/auth/login', [
                'email' => $user->email,
                'password' => 'password',
            ])
            ->assertOk();

        $this->assertDatabaseHas('activity_logs', [
            'user_id' => $user->id,
            'vendor_id' => $vendor->id,
            'action' => 'security.suspicious_login',
        ]);
    }

    public function test_logout_specific_device_revokes_device_tokens_and_marks_logged_out(): void
    {
        [$vendor, $user] = $this->createVendorAndUser();
        Sanctum::actingAs($user);

        $device = UserDevice::query()->create([
            'user_id' => $user->id,
            'vendor_id' => $vendor->id,
            'device_name' => 'Device to logout',
            'ip_address' => '203.0.113.90',
            'user_agent' => 'Mozilla/5.0',
            'device_fingerprint' => hash('sha256', 'Mozilla/5.0|203.0.113.90|en-US'),
            'device_token' => 'logout-token',
            'is_blocked' => false,
            'last_login_at' => now(),
        ]);

        $user->createToken('pos-token:logout-token');
        $this->assertGreaterThanOrEqual(1, $user->tokens()->count());

        $this->postJson('/api/settings/devices/' . $device->id . '/logout')
            ->assertOk()
            ->assertJsonPath('meta.revoked_tokens', 1);

        $this->assertDatabaseHas('user_devices', [
            'id' => $device->id,
            'last_login_at' => null,
        ]);
    }

    public function test_max_devices_prunes_oldest_when_limit_exceeded(): void
    {
        [, $user] = $this->createVendorAndUser();
        Config::set('pos.max_devices_per_user', 1);
        Config::set('pos.max_devices_strategy', 'prune_oldest');
        Http::fake(['*' => Http::response(['status' => 'fail'], 200)]);

        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.71'])
            ->withHeaders([
                'User-Agent' => 'Mozilla/5.0 One',
                'Accept-Language' => 'en-US',
                'X-Device-Token' => 'limit-token-1',
            ])
            ->postJson('/api/auth/login', [
                'email' => $user->email,
                'password' => 'password',
            ])
            ->assertOk();

        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.72'])
            ->withHeaders([
                'User-Agent' => 'Mozilla/5.0 Two',
                'Accept-Language' => 'en-US',
                'X-Device-Token' => 'limit-token-2',
            ])
            ->postJson('/api/auth/login', [
                'email' => $user->email,
                'password' => 'password',
            ])
            ->assertOk();

        $this->assertSame(1, UserDevice::query()->where('user_id', $user->id)->count());
    }

    public function test_order_creation_uses_warehouse_without_device_and_dual_writes_logs(): void
    {
        [$vendor, $user] = $this->createVendorAndUser(['orders.create']);
        [$branch, $warehouse, $product] = $this->createBranchWarehouseProduct($user, $vendor);

        Sanctum::actingAs($user);

        $payload = [
            'branch_id' => $branch->id,
            'customer_id' => null,
            'discount' => 0,
            'tax_rate' => 0,
            'items' => [
                ['product_id' => $product->id, 'quantity' => 1],
            ],
            'payments' => [
                ['method' => 'cash', 'amount' => 25],
            ],
        ];

        $this->postJson('/api/orders', $payload)->assertStatus(422)->assertJsonValidationErrors(['warehouse_id']);

        $response = $this->postJson('/api/orders', $payload + ['warehouse_id' => $warehouse->id])
            ->assertCreated()
            ->assertJsonPath('data.cashier.id', $user->id);

        $orderId = (string) $response->json('data.id');
        $this->assertNotSame('', $orderId);

        $this->assertDatabaseHas('orders', [
            'id' => $orderId,
            'vendor_id' => $vendor->id,
            'branch_id' => $branch->id,
            'warehouse_id' => $warehouse->id,
            'user_id' => $user->id,
        ]);
        $this->assertDatabaseHas('activity_logs', [
            'action' => 'orders.create',
            'reference_type' => Order::class,
            'reference_id' => $orderId,
        ]);
        $this->assertDatabaseHas('audit_logs', [
            'action' => 'orders.create',
            'auditable_type' => Order::class,
            'auditable_id' => $orderId,
        ]);
    }

    public function test_orders_warehouse_backfill_migration_populates_from_sale_movements(): void
    {
        [$vendor, $user] = $this->createVendorAndUser();
        [$branch, $warehouse, $product] = $this->createBranchWarehouseProduct($user, $vendor);

        $order = Order::query()->create([
            'vendor_id' => $vendor->id,
            'branch_id' => $branch->id,
            'warehouse_id' => null,
            'user_id' => $user->id,
            'reference' => 'ORD-BACKFILL-' . uniqid(),
            'status' => 'paid',
            'subtotal' => 10,
            'discount' => 0,
            'tax' => 0,
            'total' => 10,
            'paid_at' => now(),
        ]);

        StockMovement::query()->create([
            'vendor_id' => $vendor->id,
            'branch_id' => $branch->id,
            'warehouse_id' => $warehouse->id,
            'product_id' => $product->id,
            'user_id' => $user->id,
            'type' => 'sale',
            'quantity' => -1,
            'quantity_before' => 10,
            'quantity_after' => 9,
            'unit_cost' => 5,
            'total_cost' => 5,
            'avg_cost_after' => 5,
            'reference_type' => Order::class,
            'reference_id' => $order->id,
        ]);

        $migration = require base_path('database/migrations/2026_04_22_000026_add_warehouse_id_to_orders_and_make_device_nullable.php');
        $migration->up();

        $this->assertDatabaseHas('orders', [
            'id' => $order->id,
            'warehouse_id' => $warehouse->id,
        ]);
    }
}
