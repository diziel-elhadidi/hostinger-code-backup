<?php

namespace Database\Seeders;

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Seeder;

class RoleSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        // Create Admin Role with all permissions (platform template: organization_id null)
        $adminRole = Role::updateOrCreate(
            ['organization_id' => null, 'slug' => 'admin'],
            [
                'name' => 'Admin',
                'description' => 'Full access to all dashboard features',
                'is_active' => true,
            ]
        );

        // Assign all platform template permissions to admin role
        $allPermissions = Permission::whereNull('organization_id')->get();
        $adminRole->syncPermissions($allPermissions->pluck('id')->toArray());

        // Create Manager Role with view and update permissions
        $managerRole = Role::updateOrCreate(
            ['organization_id' => null, 'slug' => 'manager'],
            [
                'name' => 'Manager',
                'description' => 'Can view and update most features, but cannot delete',
                'is_active' => true,
            ]
        );

        $managerPermissions = Permission::whereNull('organization_id')->whereIn('slug', [
            'dashboard.view',
            'users.view',
            'users.update',
            'drivers.view',
            'drivers.update',
            'drivers.verify',
            'vehicles.view',
            'vehicles.update',
            'vehicles.verify',
            'vehicle-types.view',
            'vehicle-types.update',
            'trips.view',
            'trips.update',
            'trips.cancel',
            'trip-offers.view',
            'trip-offers.manage',
            'complaints.view',
            'complaints.resolve',
            'coupons.view',
            'coupons.update',
            'ads.view',
            'ads.update',
            'transactions.view',
            'wallets.view',
            'notifications.view',
            'notifications.send',
            'settings.view',
            'statistics.view',
            'products.view',
            'products.update',
            'orders.view',
            'orders.update',
            'organization-admins.view',
            'organization-admins.create',
        ])->pluck('id')->toArray();

        $managerRole->syncPermissions($managerPermissions);

        // Create Support Role with limited permissions
        $supportRole = Role::updateOrCreate(
            ['organization_id' => null, 'slug' => 'support'],
            [
                'name' => 'Support',
                'description' => 'Can view and manage complaints, trips, and users',
                'is_active' => true,
            ]
        );

        $supportPermissions = Permission::whereNull('organization_id')->whereIn('slug', [
            'dashboard.view',
            'users.view',
            'drivers.view',
            'vehicles.view',
            'trips.view',
            'trips.update',
            'trips.cancel',
            'trip-offers.view',
            'complaints.view',
            'complaints.create',
            'complaints.update',
            'complaints.resolve',
            'notifications.view',
            'notifications.send',
            'products.view',
            'orders.view',
        ])->pluck('id')->toArray();

        $supportRole->syncPermissions($supportPermissions);

        // Create Viewer Role with only view permissions
        $viewerRole = Role::updateOrCreate(
            ['organization_id' => null, 'slug' => 'viewer'],
            [
                'name' => 'Viewer',
                'description' => 'Can only view dashboard and statistics',
                'is_active' => true,
            ]
        );

        $viewerPermissions = Permission::whereNull('organization_id')->whereIn('slug', [
            'dashboard.view',
            'users.view',
            'drivers.view',
            'vehicles.view',
            'trips.view',
            'trip-offers.view',
            'complaints.view',
            'coupons.view',
            'ads.view',
            'transactions.view',
            'statistics.view',
            'products.view',
            'orders.view',
        ])->pluck('id')->toArray();

        $viewerRole->syncPermissions($viewerPermissions);
    }
}
