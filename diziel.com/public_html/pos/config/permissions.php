<?php

/*
|--------------------------------------------------------------------------
| Permission Catalog (Single Source of Truth)
|--------------------------------------------------------------------------
|
| This file defines the entire vendor-facing permission catalogue. The
| PermissionRegistryService syncs it into the `permissions` table on
| migration / boot. All permission keys follow the operation-based pattern:
|
|     module.resource.operation
|
| Modules are presented to the vendor in this order in the UI. Each module
| has an `icon` (lucide-react name), translatable `label`, and a list of
| `permissions` keyed by their canonical name.
|
| Legacy `aliases` allow older meta-permissions (e.g. `products.manage`)
| to imply the new granular ones (`products.view`, `products.create`,
| `products.update`, `products.delete`). The expansion happens at
| permission-check time so existing vendor roles keep working.
|
*/

return [

    /*
    |--------------------------------------------------------------------------
    | Modules
    |--------------------------------------------------------------------------
    | Each entry produces a section in the role editor UI.
    */

    'modules' => [

        'dashboard' => [
            'label'       => 'Dashboard',
            'description' => 'Home dashboard, KPIs and quick stats.',
            'icon'        => 'LayoutDashboard',
            'order'       => 10,
            'permissions' => [
                'dashboard.view' => [
                    'label'       => 'View dashboard',
                    'description' => 'Access the main dashboard with quick stats.',
                ],
            ],
        ],

        'pos' => [
            'label'       => 'Point of Sale',
            'description' => 'Cashier terminal access and order capture.',
            'icon'        => 'ShoppingCart',
            'order'       => 20,
            'permissions' => [
                'pos.access' => [
                    'label'       => 'Use POS terminal',
                    'description' => 'Open the POS screen and capture sales.',
                ],
            ],
        ],

        'orders' => [
            'label'       => 'Orders',
            'description' => 'Sales orders, refunds and fulfillment lifecycle.',
            'icon'        => 'ClipboardList',
            'order'       => 30,
            'permissions' => [
                'orders.view' => [
                    'label'       => 'View orders',
                    'description' => 'Browse order history and order details.',
                ],
                'orders.create' => [
                    'label'       => 'Create orders',
                    'description' => 'Create new sales (POS / online channel).',
                ],
                'orders.update_status' => [
                    'label'       => 'Update order status',
                    'description' => 'Move orders through fulfillment stages.',
                ],
                'orders.refund' => [
                    'label'       => 'Refund orders',
                    'description' => 'Issue refunds (stock & costing aware).',
                ],
            ],
        ],

        'products' => [
            'label'       => 'Products',
            'description' => 'Catalogue of products, options and variants.',
            'icon'        => 'Package',
            'order'       => 40,
            'permissions' => [
                'products.view' => [
                    'label'       => 'View products',
                    'description' => 'Browse the product catalogue.',
                ],
                'products.create' => [
                    'label'       => 'Create products',
                    'description' => 'Add new products and variants.',
                ],
                'products.update' => [
                    'label'       => 'Edit products',
                    'description' => 'Modify product details, pricing, and options.',
                ],
                'products.delete' => [
                    'label'       => 'Delete products',
                    'description' => 'Permanently remove products.',
                ],
            ],
        ],

        'categories' => [
            'label'       => 'Categories',
            'description' => 'Product categories and tree organisation.',
            'icon'        => 'Tag',
            'order'       => 50,
            'permissions' => [
                'categories.view' => [
                    'label'       => 'View categories',
                    'description' => 'Browse the category tree.',
                ],
                'categories.create' => [
                    'label'       => 'Create categories',
                    'description' => 'Add new categories.',
                ],
                'categories.update' => [
                    'label'       => 'Edit categories',
                    'description' => 'Rename and reorganise categories.',
                ],
                'categories.delete' => [
                    'label'       => 'Delete categories',
                    'description' => 'Remove categories.',
                ],
            ],
        ],

        'customers' => [
            'label'       => 'Customers',
            'description' => 'Customer directory and contact details.',
            'icon'        => 'Users',
            'order'       => 60,
            'permissions' => [
                'customers.view' => [
                    'label'       => 'View customers',
                    'description' => 'Browse the customer directory.',
                ],
                'customers.create' => [
                    'label'       => 'Create customers',
                    'description' => 'Add new customers.',
                ],
                'customers.update' => [
                    'label'       => 'Edit customers',
                    'description' => 'Modify customer details.',
                ],
                'customers.delete' => [
                    'label'       => 'Delete customers',
                    'description' => 'Remove customers from the directory.',
                ],
            ],
        ],

        'inventory' => [
            'label'       => 'Inventory',
            'description' => 'Stock balances, movements, transfers and counts.',
            'icon'        => 'Boxes',
            'order'       => 70,
            'permissions' => [
                'inventory.view' => [
                    'label'       => 'View inventory',
                    'description' => 'See stock levels per warehouse.',
                ],
                'inventory.movements.view' => [
                    'label'       => 'View movements',
                    'description' => 'Browse stock movements ledger.',
                ],
                'inventory.adjust' => [
                    'label'       => 'Adjust stock',
                    'description' => 'Create and approve stock adjustments.',
                ],
                'inventory.transfer' => [
                    'label'       => 'Transfer stock',
                    'description' => 'Create, approve, post and receive transfers.',
                ],
                'inventory.count' => [
                    'label'       => 'Count stock',
                    'description' => 'Run and post stock counts.',
                ],
            ],
        ],

        'warehouses' => [
            'label'       => 'Warehouses',
            'description' => 'Locations that hold stock for a branch.',
            'icon'        => 'Warehouse',
            'order'       => 75,
            'permissions' => [
                'warehouses.view' => [
                    'label'       => 'View warehouses',
                    'description' => 'List warehouses for the vendor.',
                ],
                'warehouses.manage' => [
                    'label'       => 'Manage warehouses',
                    'description' => 'Create, edit, delete, and set default warehouse.',
                ],
            ],
        ],

        'purchasing' => [
            'label'       => 'Purchasing',
            'description' => 'Suppliers, goods receipts and supplier ledger.',
            'icon'        => 'Truck',
            'order'       => 80,
            'permissions' => [
                'suppliers.view' => [
                    'label'       => 'View suppliers',
                    'description' => 'Browse supplier directory.',
                ],
                'suppliers.manage' => [
                    'label'       => 'Manage suppliers',
                    'description' => 'Create, edit and delete suppliers.',
                ],
                'receipts.view' => [
                    'label'       => 'View goods receipts',
                    'description' => 'Browse purchase / goods receipts.',
                ],
                'receipts.create' => [
                    'label'       => 'Create goods receipts',
                    'description' => 'Record incoming stock from suppliers.',
                ],
                'purchases.approve' => [
                    'label'       => 'Approve purchases',
                    'description' => 'Approve & post receipts (impacts costing).',
                ],
                'supplier-ledger.view' => [
                    'label'       => 'View supplier ledger',
                    'description' => 'See supplier balances and aging.',
                ],
                'supplier-ledger.export' => [
                    'label'       => 'Export supplier ledger',
                    'description' => 'Export ledger to Excel.',
                ],
                'supplier-payments.create' => [
                    'label'       => 'Pay suppliers',
                    'description' => 'Record payments against supplier ledger.',
                ],
            ],
        ],

        'reports' => [
            'label'       => 'Reports',
            'description' => 'Financial, sales and inventory reporting.',
            'icon'        => 'FileBarChart',
            'order'       => 90,
            'permissions' => [
                'reports.view' => [
                    'label'       => 'View reports',
                    'description' => 'Read sales, financial and inventory reports.',
                ],
                'reports.export' => [
                    'label'       => 'Export reports',
                    'description' => 'Download reports to Excel / PDF.',
                ],
            ],
        ],

        'analytics' => [
            'label'       => 'Analytics',
            'description' => 'Advanced KPIs and analytical dashboards.',
            'icon'        => 'PieChart',
            'order'       => 95,
            'permissions' => [
                'analytics.view' => [
                    'label'       => 'View analytics',
                    'description' => 'Access advanced KPIs and analytics dashboards.',
                ],
            ],
        ],

        'store' => [
            'label'       => 'Online Store',
            'description' => 'Storefront, theme and homepage builder.',
            'icon'        => 'Store',
            'order'       => 100,
            'permissions' => [
                'store.view' => [
                    'label'       => 'View store settings',
                    'description' => 'View storefront content and configuration.',
                ],
                'store.manage' => [
                    'label'       => 'Manage store',
                    'description' => 'Edit storefront content (about, contact, hero).',
                ],
                'store.theme.manage' => [
                    'label'       => 'Manage theme',
                    'description' => 'Change storefront theme and brand colours.',
                ],
                'store.builder.manage' => [
                    'label'       => 'Use homepage builder',
                    'description' => 'Edit homepage layout via the visual builder.',
                ],
            ],
        ],

        'menu' => [
            'label'       => 'Electronic Menu',
            'description' => 'Public digital menu — branding, theme and which products appear.',
            'icon'        => 'BookOpen',
            'order'       => 102,
            'permissions' => [
                'menu.view' => [
                    'label'       => 'View menu',
                    'description' => 'View the electronic menu settings and product list.',
                ],
                'menu.create' => [
                    'label'       => 'Create menu',
                    'description' => 'Set up the electronic menu for the first time.',
                ],
                'menu.update' => [
                    'label'       => 'Edit menu',
                    'description' => 'Edit menu branding, theme, contact details and slug.',
                ],
                'menu.delete' => [
                    'label'       => 'Delete menu',
                    'description' => 'Disable or remove the electronic menu.',
                ],
                'menu_items.view' => [
                    'label'       => 'View menu items',
                    'description' => 'View which products appear on the menu.',
                ],
                'menu_items.update' => [
                    'label'       => 'Manage menu items',
                    'description' => 'Toggle product visibility, set menu price and ordering.',
                ],
            ],
        ],

        'employees' => [
            'label'       => 'Employees',
            'description' => 'Employee/user directory.',
            'icon'        => 'UserCog',
            'order'       => 110,
            'permissions' => [
                'employees.view' => [
                    'label'       => 'View employees',
                    'description' => 'See the employee directory.',
                ],
                'employees.create' => [
                    'label'       => 'Create employees',
                    'description' => 'Invite new employees.',
                ],
                'employees.update' => [
                    'label'       => 'Edit employees',
                    'description' => 'Update employee details and roles.',
                ],
                'employees.delete' => [
                    'label'       => 'Delete employees',
                    'description' => 'Remove employees from the workspace.',
                ],
            ],
        ],

        'roles' => [
            'label'       => 'Roles & Permissions',
            'description' => 'Custom roles and permission management.',
            'icon'        => 'ShieldCheck',
            'order'       => 120,
            'permissions' => [
                'roles.view' => [
                    'label'       => 'View roles',
                    'description' => 'See all roles and their permissions.',
                ],
                'roles.manage' => [
                    'label'       => 'Manage roles',
                    'description' => 'Create, edit, clone and delete custom roles.',
                ],
            ],
        ],

        'branches' => [
            'label'       => 'Branches',
            'description' => 'Physical locations.',
            'icon'        => 'GitBranch',
            'order'       => 130,
            'permissions' => [
                'branches.view' => [
                    'label'       => 'View branches',
                    'description' => 'See the list of branches.',
                ],
                'branches.manage' => [
                    'label'       => 'Manage branches',
                    'description' => 'Create, edit and delete branches.',
                ],
            ],
        ],

        'devices' => [
            'label'       => 'Devices',
            'description' => 'Trusted devices and active sessions.',
            'icon'        => 'TabletSmartphone',
            'order'       => 135,
            'permissions' => [
                'devices.view' => [
                    'label'       => 'View devices',
                    'description' => 'See trusted devices and active sessions.',
                ],
                'devices.manage' => [
                    'label'       => 'Manage devices',
                    'description' => 'Block / unblock and revoke device sessions.',
                ],
            ],
        ],

        'notifications' => [
            'label'       => 'Notifications',
            'description' => 'In-app notifications.',
            'icon'        => 'Bell',
            'order'       => 140,
            'permissions' => [
                'notifications.view' => [
                    'label'       => 'View notifications',
                    'description' => 'See in-app notifications.',
                ],
            ],
        ],

        'settings' => [
            'label'       => 'Settings',
            'description' => 'General workspace settings.',
            'icon'        => 'Settings',
            'order'       => 150,
            'permissions' => [
                'settings.manage' => [
                    'label'       => 'Manage settings',
                    'description' => 'Update general workspace settings.',
                ],
                'branding.manage' => [
                    'label'       => 'Manage branding',
                    'description' => 'Upload logo and adjust brand colours.',
                ],
            ],
        ],

        'reservations' => [
            'label'       => 'Reservations',
            'description' => 'Table reservations and booking management.',
            'icon'        => 'CalendarCheck',
            'order'       => 105,
            'permissions' => [
                'reservations.view' => [
                    'label'       => 'View reservations',
                    'description' => 'See the reservations list and details.',
                ],
                'reservations.update' => [
                    'label'       => 'Update reservations',
                    'description' => 'Confirm, cancel, or complete reservations.',
                ],
                'reservations.manage' => [
                    'label'       => 'Manage reservations',
                    'description' => 'Full control over reservations including notes.',
                ],
            ],
        ],

        'activity' => [
            'label'       => 'Activity Log',
            'description' => 'Audit trail of vendor actions.',
            'icon'        => 'ActivityIcon',
            'order'       => 160,
            'permissions' => [
                'activity.view' => [
                    'label'       => 'View activity log',
                    'description' => 'Browse the audit / activity log.',
                ],
            ],
        ],

    ],

    /*
    |--------------------------------------------------------------------------
    | Legacy Aliases (Backward Compatibility)
    |--------------------------------------------------------------------------
    |
    | These permissions are NOT shown in the role editor UI but are kept in
    | the catalog so older vendor roles continue to work. Granting an alias
    | implicitly grants every key in its `expands_to` list at runtime.
    |
    | Example: a vendor that has the legacy `products.manage` permission
    | automatically resolves true for `products.view`, `products.create`,
    | `products.update`, and `products.delete`.
    |
    */

    'aliases' => [
        'products.manage' => [
            'module'      => 'products',
            'label'       => 'Manage products (legacy)',
            'description' => 'Legacy single permission for product CRUD.',
            'expands_to'  => ['products.view', 'products.create', 'products.update', 'products.delete'],
        ],
        'categories.manage' => [
            'module'      => 'categories',
            'label'       => 'Manage categories (legacy)',
            'description' => 'Legacy single permission for category CRUD.',
            'expands_to'  => ['categories.view', 'categories.create', 'categories.update', 'categories.delete'],
        ],
        'customers.manage' => [
            'module'      => 'customers',
            'label'       => 'Manage customers (legacy)',
            'description' => 'Legacy single permission for customer CRUD.',
            'expands_to'  => ['customers.view', 'customers.create', 'customers.update', 'customers.delete'],
        ],
        'users.manage' => [
            'module'      => 'employees',
            'label'       => 'Manage users (legacy)',
            'description' => 'Legacy permission combining employees + roles.',
            'expands_to'  => [
                'employees.view', 'employees.create', 'employees.update', 'employees.delete',
                'roles.view', 'roles.manage',
            ],
        ],
        'adjustments.view' => [
            'module'      => 'inventory',
            'label'       => 'View adjustments (legacy)',
            'description' => 'Legacy alias for inventory.adjust read access.',
            'expands_to'  => ['inventory.adjust'],
        ],
        'adjustments.create' => [
            'module'      => 'inventory',
            'label'       => 'Create adjustments (legacy)',
            'expands_to'  => ['inventory.adjust'],
        ],
        'adjustments.approve' => [
            'module'      => 'inventory',
            'label'       => 'Approve adjustments (legacy)',
            'expands_to'  => ['inventory.adjust'],
        ],
        'transfers.view' => [
            'module'      => 'inventory',
            'label'       => 'View transfers (legacy)',
            'expands_to'  => ['inventory.transfer'],
        ],
        'transfers.create' => [
            'module'      => 'inventory',
            'label'       => 'Create transfers (legacy)',
            'expands_to'  => ['inventory.transfer'],
        ],
        'transfers.approve' => [
            'module'      => 'inventory',
            'label'       => 'Approve transfers (legacy)',
            'expands_to'  => ['inventory.transfer'],
        ],
        'transfers.post' => [
            'module'      => 'inventory',
            'label'       => 'Post transfers (legacy)',
            'expands_to'  => ['inventory.transfer'],
        ],
        'transfers.receive' => [
            'module'      => 'inventory',
            'label'       => 'Receive transfers (legacy)',
            'expands_to'  => ['inventory.transfer'],
        ],
        'stock-counts.view' => [
            'module'      => 'inventory',
            'label'       => 'View stock counts (legacy)',
            'expands_to'  => ['inventory.count'],
        ],
        'stock-counts.create' => [
            'module'      => 'inventory',
            'label'       => 'Create stock counts (legacy)',
            'expands_to'  => ['inventory.count'],
        ],
        'stock-counts.post' => [
            'module'      => 'inventory',
            'label'       => 'Post stock counts (legacy)',
            'expands_to'  => ['inventory.count'],
        ],
        'purchases.view' => [
            'module'      => 'purchasing',
            'label'       => 'View purchases (legacy)',
            'expands_to'  => ['receipts.view'],
        ],
        'purchases.create' => [
            'module'      => 'purchasing',
            'label'       => 'Create purchases (legacy)',
            'expands_to'  => ['receipts.create'],
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Default Vendor Roles
    |--------------------------------------------------------------------------
    |
    | These roles are auto-provisioned when a new vendor is created. The
    | `Owner` role is special — it always receives ALL vendor permissions
    | (the registry resolves this dynamically) and cannot be edited or
    | deleted from the UI.
    |
    | Use permission keys (granular). Aliases are resolved by the registry.
    |
    */

    'default_roles' => [

        'Owner' => [
            'description' => 'Full access to everything in the workspace.',
            'is_protected' => true,
            'permissions' => '*', // wildcard — granted every vendor permission
        ],

        'Manager' => [
            'description' => 'Day-to-day operations: orders, inventory, reporting.',
            'is_protected' => false,
            'permissions' => [
                'dashboard.view', 'pos.access', 'notifications.view',
                'orders.view', 'orders.create', 'orders.update_status', 'orders.refund',
                'products.view', 'products.create', 'products.update',
                'categories.view', 'categories.create', 'categories.update',
                'customers.view', 'customers.create', 'customers.update',
                'inventory.view', 'inventory.movements.view',
                'inventory.adjust', 'inventory.transfer', 'inventory.count',
                'warehouses.view',
                'suppliers.view', 'suppliers.manage',
                'receipts.view', 'receipts.create',
                'supplier-ledger.view', 'supplier-payments.create',
                'reports.view', 'reports.export',
                'analytics.view', 'activity.view',
                'employees.view',
            ],
        ],

        'Cashier' => [
            'description' => 'POS terminal only — capture sales.',
            'is_protected' => false,
            'permissions' => [
                'pos.access',
                'orders.view', 'orders.create',
                'products.view', 'categories.view',
                'customers.view', 'customers.create',
                'notifications.view',
            ],
        ],

        'Inventory Manager' => [
            'description' => 'Stock specialist: receipts, transfers, counts.',
            'is_protected' => false,
            'permissions' => [
                'dashboard.view', 'notifications.view',
                'products.view', 'categories.view',
                'inventory.view', 'inventory.movements.view',
                'inventory.adjust', 'inventory.transfer', 'inventory.count',
                'warehouses.view', 'warehouses.manage',
                'suppliers.view', 'suppliers.manage',
                'receipts.view', 'receipts.create', 'purchases.approve',
                'reports.view',
            ],
        ],

        'Store Manager' => [
            'description' => 'Online store, theme, content and homepage builder.',
            'is_protected' => false,
            'permissions' => [
                'dashboard.view', 'notifications.view',
                'products.view', 'products.update',
                'categories.view',
                'orders.view', 'orders.update_status',
                'store.view', 'store.manage', 'store.theme.manage', 'store.builder.manage',
                'branding.manage',
                'menu.view', 'menu.create', 'menu.update', 'menu.delete',
                'menu_items.view', 'menu_items.update',
                'analytics.view',
            ],
        ],

    ],

];
