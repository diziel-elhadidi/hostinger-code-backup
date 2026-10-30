<?php

namespace Database\Seeders;

use App\Models\Permission;
use Illuminate\Database\Seeder;
use Illuminate\Support\Str;

class PermissionSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $permissions = [
            // Dashboard Permissions
            ['name' => 'View Dashboard', 'slug' => 'dashboard.view', 'group' => 'dashboard', 'description' => 'Access to view the dashboard'],

            // Users Management Permissions
            ['name' => 'View Users', 'slug' => 'users.view', 'group' => 'users', 'description' => 'View list of users'],
            ['name' => 'Create Users', 'slug' => 'users.create', 'group' => 'users', 'description' => 'Create new users'],
            ['name' => 'Update Users', 'slug' => 'users.update', 'group' => 'users', 'description' => 'Update existing users'],
            ['name' => 'Delete Users', 'slug' => 'users.delete', 'group' => 'users', 'description' => 'Delete users'],

            // Drivers Management Permissions
            ['name' => 'View Drivers', 'slug' => 'drivers.view', 'group' => 'drivers', 'description' => 'View list of drivers'],
            ['name' => 'Create Drivers', 'slug' => 'drivers.create', 'group' => 'drivers', 'description' => 'Create new drivers'],
            ['name' => 'Update Drivers', 'slug' => 'drivers.update', 'group' => 'drivers', 'description' => 'Update existing drivers'],
            ['name' => 'Delete Drivers', 'slug' => 'drivers.delete', 'group' => 'drivers', 'description' => 'Delete drivers'],
            ['name' => 'Verify Drivers', 'slug' => 'drivers.verify', 'group' => 'drivers', 'description' => 'Verify driver documents'],

            // Vehicles Management Permissions
            ['name' => 'View Vehicles', 'slug' => 'vehicles.view', 'group' => 'vehicles', 'description' => 'View list of vehicles'],
            ['name' => 'Create Vehicles', 'slug' => 'vehicles.create', 'group' => 'vehicles', 'description' => 'Create new vehicles'],
            ['name' => 'Update Vehicles', 'slug' => 'vehicles.update', 'group' => 'vehicles', 'description' => 'Update existing vehicles'],
            ['name' => 'Delete Vehicles', 'slug' => 'vehicles.delete', 'group' => 'vehicles', 'description' => 'Delete vehicles'],
            ['name' => 'Verify Vehicles', 'slug' => 'vehicles.verify', 'group' => 'vehicles', 'description' => 'Verify vehicle documents'],

            // Vehicle Types Management Permissions
            ['name' => 'View Vehicle Types', 'slug' => 'vehicle-types.view', 'group' => 'vehicle-types', 'description' => 'View list of vehicle types'],
            ['name' => 'Create Vehicle Types', 'slug' => 'vehicle-types.create', 'group' => 'vehicle-types', 'description' => 'Create new vehicle types'],
            ['name' => 'Update Vehicle Types', 'slug' => 'vehicle-types.update', 'group' => 'vehicle-types', 'description' => 'Update existing vehicle types'],
            ['name' => 'Delete Vehicle Types', 'slug' => 'vehicle-types.delete', 'group' => 'vehicle-types', 'description' => 'Delete vehicle types'],

            // Trips Management Permissions
            ['name' => 'View Trips', 'slug' => 'trips.view', 'group' => 'trips', 'description' => 'View list of trips'],
            ['name' => 'Create Trips', 'slug' => 'trips.create', 'group' => 'trips', 'description' => 'Create new trips'],
            ['name' => 'Update Trips', 'slug' => 'trips.update', 'group' => 'trips', 'description' => 'Update existing trips'],
            ['name' => 'Delete Trips', 'slug' => 'trips.delete', 'group' => 'trips', 'description' => 'Delete trips'],
            ['name' => 'Cancel Trips', 'slug' => 'trips.cancel', 'group' => 'trips', 'description' => 'Cancel trips'],

            // Trip Offers Management Permissions
            ['name' => 'View Trip Offers', 'slug' => 'trip-offers.view', 'group' => 'trip-offers', 'description' => 'View list of trip offers'],
            ['name' => 'Manage Trip Offers', 'slug' => 'trip-offers.manage', 'group' => 'trip-offers', 'description' => 'Manage trip offers'],

            // Complaints Management Permissions
            ['name' => 'View Complaints', 'slug' => 'complaints.view', 'group' => 'complaints', 'description' => 'View list of complaints'],
            ['name' => 'Create Complaints', 'slug' => 'complaints.create', 'group' => 'complaints', 'description' => 'Create new complaints'],
            ['name' => 'Update Complaints', 'slug' => 'complaints.update', 'group' => 'complaints', 'description' => 'Update existing complaints'],
            ['name' => 'Resolve Complaints', 'slug' => 'complaints.resolve', 'group' => 'complaints', 'description' => 'Resolve complaints'],

            // Coupons Management Permissions
            ['name' => 'View Coupons', 'slug' => 'coupons.view', 'group' => 'coupons', 'description' => 'View list of coupons'],
            ['name' => 'Create Coupons', 'slug' => 'coupons.create', 'group' => 'coupons', 'description' => 'Create new coupons'],
            ['name' => 'Update Coupons', 'slug' => 'coupons.update', 'group' => 'coupons', 'description' => 'Update existing coupons'],
            ['name' => 'Delete Coupons', 'slug' => 'coupons.delete', 'group' => 'coupons', 'description' => 'Delete coupons'],

            // Ads Management Permissions
            ['name' => 'View Ads', 'slug' => 'ads.view', 'group' => 'ads', 'description' => 'View list of ads'],
            ['name' => 'Create Ads', 'slug' => 'ads.create', 'group' => 'ads', 'description' => 'Create new ads'],
            ['name' => 'Update Ads', 'slug' => 'ads.update', 'group' => 'ads', 'description' => 'Update existing ads'],
            ['name' => 'Delete Ads', 'slug' => 'ads.delete', 'group' => 'ads', 'description' => 'Delete ads'],

            // Transactions Management Permissions
            ['name' => 'View Transactions', 'slug' => 'transactions.view', 'group' => 'transactions', 'description' => 'View list of transactions'],
            ['name' => 'Manage Transactions', 'slug' => 'transactions.manage', 'group' => 'transactions', 'description' => 'Manage transactions'],

            // Wallet Management Permissions
            ['name' => 'View Wallets', 'slug' => 'wallets.view', 'group' => 'wallets', 'description' => 'View driver wallets'],
            ['name' => 'Manage Wallets', 'slug' => 'wallets.manage', 'group' => 'wallets', 'description' => 'Manage driver wallets'],

            // Notifications Management Permissions
            ['name' => 'View Notifications', 'slug' => 'notifications.view', 'group' => 'notifications', 'description' => 'View notifications'],
            ['name' => 'Send Notifications', 'slug' => 'notifications.send', 'group' => 'notifications', 'description' => 'Send notifications'],

            // Settings Management Permissions
            ['name' => 'View Settings', 'slug' => 'settings.view', 'group' => 'settings', 'description' => 'View system settings'],
            ['name' => 'Update Settings', 'slug' => 'settings.update', 'group' => 'settings', 'description' => 'Update system settings'],

            // Statistics Permissions
            ['name' => 'View Statistics', 'slug' => 'statistics.view', 'group' => 'statistics', 'description' => 'View dashboard statistics'],

            // Organization management (SuperAdmin — /admin/organizations)
            ['name' => 'View Organizations', 'slug' => 'organizations.view', 'group' => 'organization', 'description' => 'View organizations list and details'],
            ['name' => 'Create Organizations', 'slug' => 'organizations.create', 'group' => 'organization', 'description' => 'Create new organizations'],
            ['name' => 'Update Organizations', 'slug' => 'organizations.update', 'group' => 'organization', 'description' => 'Update organizations'],
            ['name' => 'Delete Organizations', 'slug' => 'organizations.delete', 'group' => 'organization', 'description' => 'Soft delete organizations'],

            // Organization admins (/admin/organization-admins)
            ['name' => 'View Organization Admins', 'slug' => 'organization-admins.view', 'group' => 'organization-admins', 'description' => 'View organization admin users'],
            ['name' => 'Create Organization Admins', 'slug' => 'organization-admins.create', 'group' => 'organization-admins', 'description' => 'Create organization admin users'],
            ['name' => 'Block Organization Admins', 'slug' => 'organization-admins.delete', 'group' => 'organization-admins', 'description' => 'Block organization admin users'],
            ['name' => 'Restore Organization Admins', 'slug' => 'organization-admins.restore', 'group' => 'organization-admins', 'description' => 'Unblock organization admin users'],

            // Store — products (/admin/products)
            ['name' => 'View Products', 'slug' => 'products.view', 'group' => 'products', 'description' => 'View products in admin'],
            ['name' => 'Create Products', 'slug' => 'products.create', 'group' => 'products', 'description' => 'Create products'],
            ['name' => 'Update Products', 'slug' => 'products.update', 'group' => 'products', 'description' => 'Update products'],
            ['name' => 'Delete Products', 'slug' => 'products.delete', 'group' => 'products', 'description' => 'Delete products'],

            // Store — orders (/admin/orders)
            ['name' => 'View Orders', 'slug' => 'orders.view', 'group' => 'orders', 'description' => 'View orders in admin'],
            ['name' => 'Update Orders', 'slug' => 'orders.update', 'group' => 'orders', 'description' => 'Update order status and manage orders'],

            // Roles & Permissions Management Permissions
            ['name' => 'View Roles', 'slug' => 'roles.view', 'group' => 'roles', 'description' => 'View list of roles'],
            ['name' => 'Create Roles', 'slug' => 'roles.create', 'group' => 'roles', 'description' => 'Create new roles'],
            ['name' => 'Update Roles', 'slug' => 'roles.update', 'group' => 'roles', 'description' => 'Update existing roles'],
            ['name' => 'Delete Roles', 'slug' => 'roles.delete', 'group' => 'roles', 'description' => 'Delete roles'],
            ['name' => 'Assign Roles', 'slug' => 'roles.assign', 'group' => 'roles', 'description' => 'Assign roles to users'],

            ['name' => 'View Permissions', 'slug' => 'permissions.view', 'group' => 'permissions', 'description' => 'View list of permissions'],
            ['name' => 'Create Permissions', 'slug' => 'permissions.create', 'group' => 'permissions', 'description' => 'Create new permissions'],
            ['name' => 'Update Permissions', 'slug' => 'permissions.update', 'group' => 'permissions', 'description' => 'Update existing permissions'],
            ['name' => 'Delete Permissions', 'slug' => 'permissions.delete', 'group' => 'permissions', 'description' => 'Delete permissions'],
            ['name' => 'Assign Permissions', 'slug' => 'permissions.assign', 'group' => 'permissions', 'description' => 'Assign permissions to roles'],
        ];

        foreach ($permissions as $permission) {
            Permission::updateOrCreate(
                ['organization_id' => null, 'slug' => $permission['slug']],
                $permission
            );
        }
    }
}
