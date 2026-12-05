<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        $ledgerView = Permission::firstOrCreate(
            ['name' => 'supplier-ledger.view'],
            ['group' => 'supplier-ledger']
        );
        $ledgerExport = Permission::firstOrCreate(
            ['name' => 'supplier-ledger.export'],
            ['group' => 'supplier-ledger']
        );
        $paymentsCreate = Permission::firstOrCreate(
            ['name' => 'supplier-payments.create'],
            ['group' => 'purchasing']
        );

        $ids = [$ledgerView->id, $ledgerExport->id, $paymentsCreate->id];

        Role::query()
            ->whereIn('name', ['Owner', 'Manager'])
            ->where('is_system', true)
            ->each(function (Role $role) use ($ids) {
                $role->permissions()->syncWithoutDetaching($ids);
            });
    }

    public function down(): void
    {
        $names = ['supplier-ledger.view', 'supplier-ledger.export', 'supplier-payments.create'];
        $permissions = Permission::query()->whereIn('name', $names)->get();

        foreach ($permissions as $permission) {
            foreach (Role::query()->cursor() as $role) {
                $role->permissions()->detach($permission->id);
            }
            $permission->delete();
        }
    }
};
