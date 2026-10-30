<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        $rows = [
            ['branches.manage', 'operations'],
            ['devices.manage', 'operations'],
        ];

        foreach ($rows as [$name, $group]) {
            $permission = Permission::firstOrCreate(
                ['name' => $name],
                ['group' => $group]
            );

            Role::query()
                ->where('name', 'Owner')
                ->where('is_system', true)
                ->each(function (Role $role) use ($permission) {
                    $role->permissions()->syncWithoutDetaching([$permission->id]);
                });
        }
    }

    public function down(): void
    {
        Permission::whereIn('name', ['branches.manage', 'devices.manage'])->get()->each(function (Permission $p) {
            $p->roles()->detach();
            $p->delete();
        });
    }
};
