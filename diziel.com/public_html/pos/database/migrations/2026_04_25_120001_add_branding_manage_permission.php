<?php

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        $permission = Permission::firstOrCreate(
            ['name' => 'branding.manage'],
            ['group' => 'settings']
        );

        Role::query()
            ->where('name', 'Owner')
            ->where('is_system', true)
            ->each(function (Role $role) use ($permission) {
                $role->permissions()->syncWithoutDetaching([$permission->id]);
            });
    }

    public function down(): void
    {
        $permission = Permission::query()->where('name', 'branding.manage')->first();
        if (! $permission) {
            return;
        }

        foreach (Role::query()->cursor() as $role) {
            $role->permissions()->detach($permission->id);
        }

        $permission->delete();
    }
};
