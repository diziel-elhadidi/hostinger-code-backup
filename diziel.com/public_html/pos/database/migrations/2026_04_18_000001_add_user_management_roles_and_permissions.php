<?php

use App\Models\Permission;
use App\Models\Role;
use App\Models\Vendor;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Add users.manage permission and attach to all Owner roles
        $usersManage = Permission::firstOrCreate(
            ['name' => 'users.manage'],
            ['group' => 'users']
        );

        Role::where('name', 'Owner')
            ->where('is_system', true)
            ->each(fn (Role $role) => $role->permissions()->syncWithoutDetaching([$usersManage->id]));

        // 2. Define Manager and Cashier permission sets
        $managerPermissions = collect([
            ['reports.view',      'reports'],
            ['orders.create',     'orders'],
            ['orders.refund',     'orders'],
            ['inventory.view',    'inventory'],
            ['products.manage',   'catalog'],
            ['categories.manage', 'catalog'],
            ['customers.manage',  'customers'],
        ])->map(fn ($row) => Permission::firstOrCreate(['name' => $row[0]], ['group' => $row[1]])->id);

        $cashierPermissions = collect([
            ['orders.create', 'orders'],
        ])->map(fn ($row) => Permission::firstOrCreate(['name' => $row[0]], ['group' => $row[1]])->id);

        // 3. Create Manager and Cashier for every existing vendor that doesn't have them yet
        Vendor::all()->each(function (Vendor $vendor) use ($managerPermissions, $cashierPermissions) {
            if (! Role::where('vendor_id', $vendor->id)->where('name', 'Manager')->exists()) {
                $manager = Role::create(['vendor_id' => $vendor->id, 'name' => 'Manager', 'is_system' => true]);
                $manager->permissions()->sync($managerPermissions->all());
            }

            if (! Role::where('vendor_id', $vendor->id)->where('name', 'Cashier')->exists()) {
                $cashier = Role::create(['vendor_id' => $vendor->id, 'name' => 'Cashier', 'is_system' => true]);
                $cashier->permissions()->sync($cashierPermissions->all());
            }
        });
    }

    public function down(): void
    {
        Permission::where('name', 'users.manage')->get()->each(function (Permission $p) {
            $p->roles()->detach();
            $p->delete();
        });

        Role::whereIn('name', ['Manager', 'Cashier'])->where('is_system', true)->get()->each(function (Role $r) {
            $r->permissions()->detach();
            $r->delete();
        });
    }
};
