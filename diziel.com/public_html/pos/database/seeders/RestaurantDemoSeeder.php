<?php

namespace Database\Seeders;

use App\Models\ActivityLog;
use App\Models\AnalyticsDailyVendor;
use App\Models\Branch;
use App\Models\Category;
use App\Models\Customer;
use App\Models\Device;
use App\Models\Feature;
use App\Models\GoodsReceipt;
use App\Models\GoodsReceiptItem;
use App\Models\InventoryBalance;
use App\Models\InventoryCostLayer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\Permission;
use App\Models\Plan;
use App\Models\Product;
use App\Models\Refund;
use App\Models\RefundItem;
use App\Models\RefundPayment;
use App\Models\Reservation;
use App\Models\ReservationWorkingHour;
use App\Models\Role;
use App\Models\StockAdjustment;
use App\Models\StockAdjustmentItem;
use App\Models\StockCount;
use App\Models\StockCountItem;
use App\Models\StockMovement;
use App\Models\StockTransfer;
use App\Models\StockTransferItem;
use App\Models\Supplier;
use App\Models\SupplierLedgerEntry;
use App\Models\SupplierPayment;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorNotification;
use App\Models\Warehouse;
use Carbon\Carbon;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class RestaurantDemoSeeder extends Seeder
{
    private Vendor $vendor;

    private User $admin;

  /** @var array<string, Branch> */
    private array $branches = [];

  /** @var array<string, Warehouse> */
    private array $warehouses = [];

  /** @var array<string, Device> */
    private array $devices = [];

  /** @var array<string, Category> */
    private array $categories = [];

  /** @var list<Product> */
    private array $products = [];

  /** @var list<Customer> */
    private array $customers = [];

  /** @var list<Supplier> */
    private array $suppliers = [];

    private int $orderSeq = 0;

    public function run(): void
    {
        $this->seedSuperAdmin();
        $this->seedVendorAndStaff();
        $this->seedCatalog();
        $this->seedCustomersAndSuppliers();
        $this->seedInitialInventory();
        $this->seedGoodsReceipts();
        $this->seedOrders();
        $this->seedRefunds();
        $this->seedShiftsAndExpenses();
        $this->seedInventoryOperations();
        $this->seedReservations();
        $this->seedNotificationsAndActivity();
        $this->seedAnalytics();

        $this->command?->info('');
        $this->command?->info('  ✓ مطعم:      '.$this->vendor->name);
        $this->command?->info('  ✓ الفروع:    '.count($this->branches));
        $this->command?->info('  ✓ المنتجات:  '.count($this->products));
        $this->command?->info('  ✓ الطلبات:   '.Order::where('vendor_id', $this->vendor->id)->count());
        $this->command?->info('  ✓ العملاء:   '.count($this->customers));
        $this->command?->info('  ✓ الجهاز:    '.$this->devices['main']->id.'  ← انسخه في شاشة POS');
        $this->command?->info('');
        $this->command?->info('  تسجيل الدخول: admin@demo.com / password');
        $this->command?->info('  Super Admin:  superadmin@saas.com / superadmin123');
        $this->command?->info('');
    }

    private function seedSuperAdmin(): void
    {
        User::create([
            'vendor_id'      => null,
            'is_super_admin' => true,
            'name'           => 'Super Admin',
            'email'          => 'superadmin@saas.com',
            'password'       => Hash::make('superadmin123'),
            'is_active'      => true,
        ]);
    }

    private function seedVendorAndStaff(): void
    {
        $proPlan = Plan::where('slug', 'pro')->first()
            ?? throw new \RuntimeException('Expected "pro" plan — run migrations first.');

        $this->vendor = Vendor::create([
            'name'                 => 'مطعم الذواقة',
            'slug'                 => 'al-zawaqa',
            'store_name'           => 'مطعم الذواقة',
            'store_description'    => 'أشهى المأكولات المصرية والشرقية — طعم أصيل في أجواء عائلية دافئة.',
            'about_title'          => 'من نحن',
            'about_content'        => 'مطعم الذواقة يقدم أطباقاً مصرية وشرقية أصيلة منذ 2010. نستخدم مكونات طازجة يومياً.',
            'contact_phone'        => '+20 100 123 4567',
            'contact_email'        => 'info@al-zawaqa.com',
            'contact_address'      => 'شارع التحرير، وسط البلد، القاهرة',
            'primary_color'        => '#b45309',
            'secondary_color'      => '#78350f',
            'plan_id'              => $proPlan->id,
            'timezone'             => 'Africa/Cairo',
            'currency'             => 'EGP',
            'is_active'            => true,
            'is_store_active'      => true,
            'reservations_enabled' => true,
            'reservation_auto_confirm' => false,
            'default_order_status' => 'preparing',
            'avg_prep_minutes'     => 25,
        ]);

        $featureKeys = Feature::query()->pluck('key')->all();
        if ($featureKeys !== []) {
            $this->vendor->features()->sync($featureKeys);
        }

        $branchData = [
            ['main',   'الفرع الرئيسي — وسط البلد', 'شارع التحرير 15، وسط البلد، القاهرة', true],
            ['zamalek','فرع الزمالك',               '26 يوليو، الزمالك، القاهرة',           false],
            ['nasr',   'فرع مدينة نصر',             'شارع عباس العقاد، مدينة نصر',          false],
        ];

        foreach ($branchData as [$key, $name, $address, $isMain]) {
            $branch = Branch::create([
                'vendor_id' => $this->vendor->id,
                'name'      => $name,
                'address'   => $address,
                'is_main'   => $isMain,
                'is_active' => true,
            ]);

            $this->branches[$key] = $branch;
            $this->warehouses[$key] = Warehouse::create([
                'vendor_id'  => $this->vendor->id,
                'branch_id'  => $branch->id,
                'code'       => strtoupper($key).'-WH',
                'name'       => 'مخزن '.$name,
                'type'       => $isMain ? 'main' : 'retail',
                'is_default' => $isMain,
                'is_active'  => true,
            ]);
            $this->devices[$key] = Device::create([
                'vendor_id'  => $this->vendor->id,
                'branch_id'  => $branch->id,
                'name'       => 'نقطة بيع — '.$name,
                'type'       => 'pos',
                'identifier' => 'POS-'.strtoupper($key),
                'is_active'  => true,
            ]);
        }

        $this->admin = User::create([
            'vendor_id' => $this->vendor->id,
            'name'      => 'أحمد المدير',
            'email'     => 'admin@demo.com',
            'password'  => Hash::make('password'),
            'is_active' => true,
        ]);

        $cashier1 = User::create([
            'vendor_id' => $this->vendor->id,
            'name'      => 'محمد الكاشير',
            'email'     => 'cashier@demo.com',
            'password'  => Hash::make('password'),
            'is_active' => true,
        ]);

        User::create([
            'vendor_id' => $this->vendor->id,
            'name'      => 'سارة الموظفة',
            'email'     => 'sara@demo.com',
            'password'  => Hash::make('password'),
            'is_active' => true,
        ]);

        $allPermissions = [
            ['reports.view', 'reports'], ['reports.export', 'reports'],
            ['orders.create', 'orders'], ['orders.refund', 'orders'],
            ['inventory.view', 'inventory'], ['inventory.movements.view', 'inventory'],
            ['products.manage', 'catalog'], ['categories.manage', 'catalog'],
            ['customers.manage', 'customers'], ['branches.manage', 'operations'],
            ['devices.manage', 'operations'], ['users.manage', 'users'],
            ['branding.manage', 'settings'], ['suppliers.view', 'purchasing'],
            ['suppliers.manage', 'purchasing'], ['supplier-ledger.view', 'supplier-ledger'],
            ['supplier-ledger.export', 'supplier-ledger'], ['supplier-payments.create', 'purchasing'],
            ['purchases.view', 'purchasing'], ['purchases.create', 'purchasing'],
            ['purchases.approve', 'purchasing'], ['receipts.view', 'purchasing'],
            ['receipts.create', 'purchasing'], ['adjustments.view', 'inventory'],
            ['adjustments.create', 'inventory'], ['adjustments.approve', 'inventory'],
            ['warehouses.view', 'inventory'], ['warehouses.manage', 'inventory'],
            ['transfers.view', 'inventory'], ['transfers.create', 'inventory'],
            ['transfers.approve', 'inventory'], ['transfers.post', 'inventory'],
            ['transfers.receive', 'inventory'], ['stock-counts.view', 'inventory'],
            ['stock-counts.create', 'inventory'], ['stock-counts.post', 'inventory'],
            ['reservations.view', 'reservations'], ['reservations.manage', 'reservations'],
        ];

        $perms = collect($allPermissions)->mapWithKeys(function (array $row) {
            [$name, $group] = $row;
            $p = Permission::firstOrCreate(['name' => $name], ['group' => $group]);

            return [$name => $p->id];
        });

        $ownerRole = Role::create(['vendor_id' => $this->vendor->id, 'name' => 'Owner', 'is_system' => true]);
        $ownerRole->permissions()->sync($perms->values()->all());
        $this->admin->roles()->attach($ownerRole);

        $cashierRole = Role::create(['vendor_id' => $this->vendor->id, 'name' => 'Cashier', 'is_system' => true]);
        $cashierRole->permissions()->sync([$perms['orders.create']]);
        $cashier1->roles()->attach($cashierRole);

        for ($day = 0; $day <= 6; $day++) {
            ReservationWorkingHour::create([
                'vendor_id'           => $this->vendor->id,
                'day_of_week'         => $day,
                'is_open'             => true,
                'opening_time'        => '10:00',
                'closing_time'        => $day === 5 ? '01:00' : '23:00',
                'max_guests_per_slot' => 40,
                'created_at'          => now(),
            ]);
        }
    }

    private function seedCatalog(): void
    {
        $categoryNames = [
            'مشروبات ساخنة'     => 0,
            'مشروبات باردة'     => 1,
            'مقبلات'            => 2,
            'أطباق رئيسية'      => 3,
            'شاورما وساندويتشات'=> 4,
            'حلويات'            => 5,
            'سلطات'             => 6,
            'وجبات عائلية'      => 7,
        ];

        foreach ($categoryNames as $name => $sort) {
            $this->categories[$name] = Category::create([
                'vendor_id'  => $this->vendor->id,
                'name'       => $name,
                'sort_order' => $sort,
                'is_active'  => true,
            ]);
        }

        $catalog = [
            ['مشروبات ساخنة', 'شاي مصري',           'SHR-001', null,              15.00, 3.00,  'كوب',   false, null, 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=400&h=400&fit=crop', 'شاي أسود بالنعناع على الطريقة المصرية'],
            ['مشروبات ساخنة', 'قهوة تركي',           'SHR-002', null,              25.00, 5.00,  'فنجان', false, null, 'https://images.unsplash.com/photo-1514432324607-09f9f192e0e9?w=400&h=400&fit=crop', 'قهوة تركي أصيلة'],
            ['مشروبات ساخنة', 'قهوة espresso',        'SHR-003', null,              35.00, 8.00,  'كوب',   false, null, 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=400&h=400&fit=crop', null],
            ['مشروبات ساخنة', 'كابتشينو',             'SHR-004', null,              45.00, 10.00, 'كوب',   false, null, 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?w=400&h=400&fit=crop', null],
            ['مشروبات ساخنة', 'سحلب',                 'SHR-005', null,              30.00, 8.00,  'كوب',   false, null, 'https://images.unsplash.com/photo-1546173159-315724a3167d?w=400&h=400&fit=crop', 'سحلب بالمكسرات والقرفة'],
            ['مشروبات باردة', 'عصير مانجو',           'SBR-001', null,              40.00, 12.00, 'كوب',   false, null, 'https://images.unsplash.com/photo-1600271886742-f049cd451dfa?w=400&h=400&fit=crop', 'عصير مانجو طبيعي طازج'],
            ['مشروبات باردة', 'عصير برتقال',          'SBR-002', null,              35.00, 10.00, 'كوب',   false, null, 'https://images.unsplash.com/photo-1621506289936-a8e4df240d0b?w=400&h=400&fit=crop', null],
            ['مشروبات باردة', 'ليمون بالنعناع',       'SBR-003', null,              30.00, 8.00,  'كوب',   false, null, 'https://images.unsplash.com/photo-1621263764928-df1444c5e859?w=400&h=400&fit=crop', null],
            ['مشروبات باردة', 'مياه معدنية',          'SBR-004', '6224001234567',   10.00, 3.00,  'زجاجة', true,  50,  'https://images.unsplash.com/photo-1548839140-5a941f221e32?w=400&h=400&fit=crop', null],
            ['مشروبات باردة', 'بيبسي',                'SBR-005', '6224001234568',   15.00, 5.00,  'علبة',  true,  40,  'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=400&h=400&fit=crop', null],
            ['مقبلات',        'حمص بالطحينة',         'MQB-001', null,              35.00, 10.00, 'طبق',   false, null, 'https://images.unsplash.com/photo-1626645736296-c2050531c0e3?w=400&h=400&fit=crop', null],
            ['مقبلات',        'متبل',                 'MQB-002', null,              35.00, 10.00, 'طبق',   false, null, 'https://images.unsplash.com/photo-1606491956689-2ea8660f7760?w=400&h=400&fit=crop', 'باذنجان مشوي بالطحينة'],
            ['مقبلات',        'سلطة طحينة',           'MQB-003', null,              25.00, 7.00,  'طبق',   false, null, 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=400&h=400&fit=crop', null],
            ['مقبلات',        'سمبوسك لحم',           'MQB-004', null,              45.00, 15.00, '3 قطع', false, null, 'https://images.unsplash.com/photo-1601055921330-2046757f0867?w=400&h=400&fit=crop', null],
            ['مقبلات',        'ورق عنب',              'MQB-005', null,              40.00, 12.00, '6 قطع', false, null, 'https://images.unsplash.com/photo-1609501674937-1358f4e3f2c9?w=400&h=400&fit=crop', null],
            ['أطباق رئيسية',  'كشري مصري',            'RPS-001', null,              55.00, 18.00, 'طبق',   false, null, 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=400&h=400&fit=crop', 'كشري بالعدس والأرز والمكرونة'],
            ['أطباق رئيسية',  'ملوخية بالأرانب',      'RPS-002', null,              120.00,45.00, 'طبق',   false, null, 'https://images.unsplash.com/photo-1603133872878-684f208fb589?w=400&h=400&fit=crop', null],
            ['أطباق رئيسية',  'كباب حلة',             'RPS-003', null,              95.00, 35.00, 'طبق',   false, null, 'https://images.unsplash.com/photo-1529042410759-befb1204b916?w=400&h=400&fit=crop', null],
            ['أطباق رئيسية',  'فراخ مشوية',           'RPS-004', null,              85.00, 30.00, 'نصف',   false, null, 'https://images.unsplash.com/photo-1598103442097-14474339526c?w=400&h=400&fit=crop', 'نصف فرخة مشوية على الفحم'],
            ['أطباق رئيسية',  'سمك بلطي مشوي',        'RPS-005', null,              110.00,40.00, 'سمكة',  false, null, 'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=400&h=400&fit=crop', null],
            ['أطباق رئيسية',  'مكرونة بشamel',         'RPS-006', null,              75.00, 25.00, 'طبق',   false, null, 'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?w=400&h=400&fit=crop', null],
            ['شاورما وساندويتشات', 'شاورما لحم',      'SWA-001', null,              65.00, 22.00, 'ساندويتش', false, null, 'https://images.unsplash.com/photo-1529006557810-274b9441282a?w=400&h=400&fit=crop', null],
            ['شاورما وساندويتشات', 'شاورما فراخ',     'SWA-002', null,              55.00, 18.00, 'ساندويتش', false, null, 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=400&h=400&fit=crop', null],
            ['شاورما وساندويتشات', 'برجر لحم',        'SWA-003', null,              70.00, 25.00, 'ساندويتش', false, null, 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=400&h=400&fit=crop', null],
            ['شاورما وساندويتشات', 'فلافل',           'SWA-004', null,              25.00, 8.00,  'ساندويتش', false, null, 'https://images.unsplash.com/photo-1601055981039-53d0609e2464?w=400&h=400&fit=crop', null],
            ['شاورما وساندويتشات', 'كفتة ساندويتش',   'SWA-005', null,              50.00, 17.00, 'ساندويتش', false, null, 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?w=400&h=400&fit=crop', null],
            ['حلويات',        'أم علي',               'SWT-001', null,              45.00, 15.00, 'طبق',   false, null, 'https://images.unsplash.com/photo-1488477181946-6428a0291777?w=400&h=400&fit=crop', null],
            ['حلويات',        'كنافة نابلسية',       'SWT-002', null,              50.00, 18.00, 'قطعة',  false, null, 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=400&h=400&fit=crop', null],
            ['حلويات',        'بسبوسة',               'SWT-003', null,              35.00, 12.00, 'قطعتين',false, null, 'https://images.unsplash.com/photo-1606313564200-e75d5e30476e?w=400&h=400&fit=crop', null],
            ['حلويات',        'آيس كريم',             'SWT-004', null,              40.00, 14.00, 'كوب',   false, null, 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?w=400&h=400&fit=crop', null],
            ['سلطات',         'سلطة يونانية',         'SLT-001', null,              45.00, 15.00, 'طبق',   false, null, 'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=400&h=400&fit=crop', null],
            ['سلطات',         'سلطة خضراء',           'SLT-002', null,              35.00, 10.00, 'طبق',   false, null, 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=400&h=400&fit=crop', null],
            ['سلطات',         'تبولة',                'SLT-003', null,              40.00, 12.00, 'طبق',   false, null, 'https://images.unsplash.com/photo-1608897012298-9d553d2b4a2f?w=400&h=400&fit=crop', null],
            ['وجبات عائلية',  'طبق مشكل مشويات',     'FAM-001', null,              350.00,120.00,'طبق',   false, null, 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=400&h=400&fit=crop', 'كباب + كفتة + طرب'],
            ['وجبات عائلية',  'طبق أرز باللحم',      'FAM-002', null,              280.00,95.00, 'طبق',   false, null, 'https://images.unsplash.com/photo-1516684669134-9666639db637?w=400&h=400&fit=crop', null],
            ['وجبات عائلية',  'صينية مكرونة',        'FAM-003', null,              220.00,75.00, 'صينية', false, null, 'https://images.unsplash.com/photo-1476124369491-e7addf5bb371?w=400&h=400&fit=crop', 'تكفي 4-5 أشخاص'],
        ];

        foreach ($catalog as [$cat, $name, $sku, $barcode, $price, $cost, $unit, $track, $threshold, $image, $desc]) {
            $this->products[] = Product::create([
                'vendor_id'           => $this->vendor->id,
                'category_id'         => $this->categories[$cat]->id,
                'name'                => $name,
                'sku'                 => $sku,
                'barcode'             => $barcode,
                'price'               => $price,
                'cost'                => $cost,
                'unit'                => $unit,
                'image'               => $image,
                'description'         => $desc,
                'track_stock'         => $track,
                'low_stock_threshold' => $threshold,
                'is_active'           => true,
                'is_published'        => true,
                'is_online'           => true,
            ]);
        }
    }

    private function seedCustomersAndSuppliers(): void
    {
        $customerNames = [
            ['محمد علي',       '01001234567', 'mohamed@email.com'],
            ['فاطمة حسن',      '01009876543', 'fatma@email.com'],
            ['أحمد إبراهيم',   '01112233445', 'ahmed.i@email.com'],
            ['نور الدين',      '01155667788', null],
            ['سارة محمود',     '01234567890', 'sara.m@email.com'],
            ['خالد عبدالله',   '01001122334', null],
            ['مريم سعيد',      '01556677889', 'mariam@email.com'],
            ['يوسف كمال',      '01007788990', null],
            ['هبة أشرف',       '01123456789', 'heba@email.com'],
            ['عمر رشدي',       '01223344556', null],
            ['دينا مصطفى',       '01005566778', 'dina@email.com'],
            ['كريم فؤاد',        '01114455667', null],
            ['رانيا عادل',       '01226677889', 'rania@email.com'],
            ['تامر وحيد',        '01008899001', null],
            ['ليلى جمال',        '01119988776', 'layla@email.com'],
            ['حسام الدين',       '01221133445', null],
            ['إيمان طارق',       '01003344556', 'eman@email.com'],
            ['باسم نادر',        '01117788990', null],
            ['سلمى رضا',         '01229900112', 'salma@email.com'],
            ['عبدالرحمن سامي',   '01006677889', null],
            ['نادين خليل',       '01118899001', 'nadine@email.com'],
            ['مصطفى زكي',        '01224455667', null],
            ['ريهام علي',        '01009988776', 'reham@email.com'],
            ['وليد منصور',       '01115566778', null],
            ['أميرة فتحي',       '01227788990', 'amira@email.com'],
        ];

        foreach ($customerNames as [$name, $phone, $email]) {
            $this->customers[] = Customer::create([
                'vendor_id'      => $this->vendor->id,
                'name'           => $name,
                'phone'          => $phone,
                'email'          => $email,
                'loyalty_points' => random_int(0, 500),
                'total_spent'    => 0,
                'is_active'      => true,
            ]);
        }

        $supplierData = [
            ['شركة الأغذية الطازجة', '+20 2 1234567', 'fresh@supplier.com', 'العباسية، القاهرة'],
            ['مورد اللحوم الذهبي',   '+20 2 2345678', 'meat@supplier.com',  '15 مايو، القاهرة'],
            ['مخبز النور',           '+20 2 3456789', null,                 'شبرا، القاهرة'],
            ['شركة المشروبات المتحدة','+20 2 4567890','drinks@supplier.com','6 أكتوبر'],
            ['مورد الخضروات',        '+20 2 5678901', null,                 'العبور'],
        ];

        foreach ($supplierData as [$name, $phone, $email, $address]) {
            $this->suppliers[] = Supplier::create([
                'vendor_id'       => $this->vendor->id,
                'name'            => $name,
                'phone'           => $phone,
                'email'           => $email,
                'address'         => $address,
                'opening_balance' => 0,
                'is_active'       => true,
            ]);
        }
    }

    private function seedInitialInventory(): void
    {
        $mainBranch = $this->branches['main'];
        $mainWh = $this->warehouses['main'];

        foreach ($this->products as $product) {
            if (! $product->track_stock) {
                continue;
            }

            $qty = random_int(80, 200);
            InventoryBalance::create([
                'vendor_id'        => $this->vendor->id,
                'branch_id'        => $mainBranch->id,
                'warehouse_id'     => $mainWh->id,
                'product_id'       => $product->id,
                'on_hand_qty'      => $qty,
                'reserved_qty'     => 0,
                'average_cost'     => $product->cost,
                'last_movement_at' => now()->subDays(90),
            ]);

            InventoryCostLayer::create([
                'vendor_id'      => $this->vendor->id,
                'branch_id'      => $mainBranch->id,
                'warehouse_id'   => $mainWh->id,
                'product_id'     => $product->id,
                'original_qty'   => $qty,
                'remaining_qty'  => $qty,
                'unit_cost'      => $product->cost,
                'reference_type' => null,
                'reference_id'   => null,
            ]);
        }
    }

    private function seedGoodsReceipts(): void
    {
        $branchKeys = array_keys($this->branches);
        $stockProducts = array_values(array_filter($this->products, fn (Product $p) => $p->track_stock));

        for ($i = 1; $i <= 18; $i++) {
            $date = Carbon::now()->subDays(random_int(5, 85))->startOfDay()->addHours(random_int(9, 17));
            $branchKey = $branchKeys[array_rand($branchKeys)];
            $branch = $this->branches[$branchKey];
            $warehouse = $this->warehouses[$branchKey];
            $supplier = $this->suppliers[array_rand($this->suppliers)];

            $selected = collect($stockProducts)->random(min(3, count($stockProducts)));
            $items = [];
            $total = 0;

            foreach ($selected as $product) {
                $qty = random_int(20, 80);
                $lineTotal = round($qty * (float) $product->cost, 2);
                $items[] = ['product' => $product, 'qty' => $qty, 'total' => $lineTotal];
                $total += $lineTotal;
            }

            $receipt = GoodsReceipt::create([
                'vendor_id'           => $this->vendor->id,
                'branch_id'           => $branch->id,
                'warehouse_id'        => $warehouse->id,
                'supplier_id'         => $supplier->id,
                'user_id'             => $this->admin->id,
                'reference'           => 'GR-'.str_pad((string) $i, 4, '0', STR_PAD_LEFT),
                'supplier_invoice_no' => 'INV-'.random_int(10000, 99999),
                'date'                => $date->toDateString(),
                'notes'               => 'استلام بضاعة — '.$supplier->name,
                'status'              => 'posted',
                'total'               => $total,
                'posted_at'           => $date,
                'created_at'          => $date,
                'updated_at'          => $date,
            ]);

            foreach ($items as $item) {
                GoodsReceiptItem::create([
                    'goods_receipt_id' => $receipt->id,
                    'product_id'       => $item['product']->id,
                    'qty'              => $item['qty'],
                    'unit_cost'        => $item['product']->cost,
                    'total'            => $item['total'],
                ]);

                StockMovement::create([
                    'vendor_id'       => $this->vendor->id,
                    'branch_id'       => $branch->id,
                    'warehouse_id'    => $warehouse->id,
                    'product_id'      => $item['product']->id,
                    'user_id'         => $this->admin->id,
                    'type'            => 'purchase',
                    'quantity'        => $item['qty'],
                    'quantity_before' => 0,
                    'quantity_after'  => $item['qty'],
                    'unit_cost'       => $item['product']->cost,
                    'total_cost'      => $item['total'],
                    'avg_cost_after'  => $item['product']->cost,
                    'reference_type'  => GoodsReceipt::class,
                    'reference_id'    => $receipt->id,
                    'note'            => "GR#{$receipt->reference}",
                    'created_at'      => $date,
                ]);
            }

            SupplierLedgerEntry::create([
                'vendor_id'      => $this->vendor->id,
                'supplier_id'    => $supplier->id,
                'type'           => 'goods_receipt',
                'reference_type' => GoodsReceipt::class,
                'reference_id'   => $receipt->id,
                'description'    => 'فاتورة استلام '.$receipt->reference,
                'debit'          => $total,
                'credit'         => 0,
                'balance_after'  => $total,
                'entry_date'     => $date,
                'created_by'     => $this->admin->id,
                'created_at'     => $date,
                'updated_at'     => $date,
            ]);
        }

        for ($i = 1; $i <= 8; $i++) {
            $supplier = $this->suppliers[$i % count($this->suppliers)];
            $date = Carbon::now()->subDays(random_int(3, 60));
            SupplierPayment::create([
                'vendor_id'      => $this->vendor->id,
                'supplier_id'    => $supplier->id,
                'amount'         => random_int(500, 5000),
                'payment_method' => ['cash', 'card', 'transfer'][array_rand(['cash', 'card', 'transfer'])],
                'reference'      => 'PAY-'.str_pad((string) $i, 4, '0', STR_PAD_LEFT),
                'notes'          => 'دفعة للمورد',
                'paid_at'        => $date,
                'created_by'     => $this->admin->id,
                'created_at'     => $date,
                'updated_at'     => $date,
            ]);
        }
    }

    private function seedOrders(): void
    {
        $branchKeys = array_keys($this->branches);
        $methods = ['cash', 'card', 'wallet'];
        $channels = ['pos', 'pos', 'pos', 'online'];
        $statuses = array_merge(
            array_fill(0, 85, 'paid'),
            array_fill(0, 5, 'pending'),
            array_fill(0, 5, 'partially_refunded'),
            array_fill(0, 3, 'void'),
        );

        $dailyRevenue = [];

        for ($i = 0; $i < 150; $i++) {
            $daysAgo = random_int(0, 89);
            $date = Carbon::now()->subDays($daysAgo)
                ->setHour(random_int(10, 22))
                ->setMinute(random_int(0, 59))
                ->setSecond(0);

            $branchKey = $branchKeys[array_rand($branchKeys)];
            $branch = $this->branches[$branchKey];
            $warehouse = $this->warehouses[$branchKey];
            $status = $statuses[$i % count($statuses)];
            $channel = $channels[array_rand($channels)];
            $customer = random_int(0, 100) < 60 ? $this->customers[array_rand($this->customers)] : null;

            $lineCount = random_int(1, 4);
            $selectedProducts = collect($this->products)->random($lineCount);
            $subtotal = 0;
            $totalCost = 0;
            $orderItems = [];

            foreach ($selectedProducts as $product) {
                $qty = random_int(1, 3);
                $discount = random_int(0, 100) < 15 ? random_int(5, 15) : 0;
                $lineTotal = round(max(0, ((float) $product->price - $discount) * $qty), 2);
                $lineCogs = round((float) $product->cost * $qty, 2);
                $subtotal += $lineTotal;
                $totalCost += $lineCogs;
                $orderItems[] = compact('product', 'qty', 'discount', 'lineTotal', 'lineCogs');
            }

            $tax = round($subtotal * 0.14, 2);
            $total = round($subtotal + $tax, 2);
            $this->orderSeq++;

            $fulfillment = match ($status) {
                'void', 'cancelled' => 'cancelled',
                'pending'           => 'preparing',
                default             => 'completed',
            };

            $order = new Order([
                'vendor_id'           => $this->vendor->id,
                'branch_id'           => $branch->id,
                'warehouse_id'        => $warehouse->id,
                'user_id'             => $this->admin->id,
                'customer_id'         => $customer?->id,
                'reference'           => 'ORD-'.str_pad((string) $this->orderSeq, 5, '0', STR_PAD_LEFT),
                'sequence_number'     => $this->orderSeq,
                'channel'             => $channel,
                'status'              => $status,
                'fulfillment_status'  => $fulfillment,
                'order_public_status' => $fulfillment,
                'subtotal'            => $subtotal,
                'discount'            => 0,
                'tax'                 => $tax,
                'total'               => $total,
                'note'                => random_int(0, 100) < 20 ? 'بدون بصل' : null,
                'customer_name'       => $customer?->name ?? (random_int(0, 1) ? 'عميل نقدي' : null),
                'customer_phone'      => $customer?->phone,
                'paid_at'             => in_array($status, ['paid', 'partially_refunded'], true) ? $date : null,
            ]);
            $order->created_at = $date;
            $order->updated_at = $date;
            $order->save();

            foreach ($orderItems as $item) {
                OrderItem::create([
                    'order_id'           => $order->id,
                    'product_id'         => $item['product']->id,
                    'product_name'       => $item['product']->name,
                    'unit_price'         => $item['product']->price,
                    'quantity'           => $item['qty'],
                    'discount'           => $item['discount'],
                    'total'              => $item['lineTotal'],
                    'unit_cost'          => $item['product']->cost,
                    'cost_of_goods_sold' => $item['lineCogs'],
                    'created_at'         => $date,
                    'updated_at'         => $date,
                ]);

                if ($item['product']->track_stock && in_array($status, ['paid', 'partially_refunded'], true)) {
                    StockMovement::create([
                        'vendor_id'       => $this->vendor->id,
                        'branch_id'       => $branch->id,
                        'warehouse_id'    => $warehouse->id,
                        'product_id'      => $item['product']->id,
                        'user_id'         => $this->admin->id,
                        'type'            => 'sale',
                        'quantity'        => -$item['qty'],
                        'quantity_before' => 100,
                        'quantity_after'  => 100 - $item['qty'],
                        'unit_cost'       => $item['product']->cost,
                        'total_cost'      => $item['lineCogs'],
                        'avg_cost_after'  => $item['product']->cost,
                        'reference_type'  => Order::class,
                        'reference_id'    => $order->id,
                        'created_at'      => $date,
                    ]);
                }
            }

            if (in_array($status, ['paid', 'partially_refunded'], true)) {
                $method = $methods[array_rand($methods)];
                Payment::create([
                    'vendor_id'  => $this->vendor->id,
                    'order_id'   => $order->id,
                    'method'     => $method,
                    'amount'     => $total,
                    'status'     => 'completed',
                    'paid_at'    => $date,
                    'created_at' => $date,
                    'updated_at' => $date,
                ]);

                if ($customer) {
                    $customer->increment('total_spent', $total);
                }

                $dayKey = $date->toDateString();
                $dailyRevenue[$dayKey] = ($dailyRevenue[$dayKey] ?? 0) + $total;
            }
        }

        DB::table('vendor_order_sequences')->upsert(
            ['vendor_id' => $this->vendor->id, 'last_number' => $this->orderSeq],
            ['vendor_id'],
            ['last_number'],
        );
    }

    private function seedRefunds(): void
    {
        $paidOrders = Order::where('vendor_id', $this->vendor->id)
            ->where('status', 'paid')
            ->with('items')
            ->inRandomOrder()
            ->limit(12)
            ->get();

        foreach ($paidOrders as $index => $order) {
            $date = $order->created_at->copy()->addHours(random_int(1, 48));
            $item = $order->items->first();
            if (! $item) {
                continue;
            }

            $refundTotal = round((float) $item->total * 0.5, 2);

            $refund = Refund::create([
                'vendor_id'  => $this->vendor->id,
                'order_id'   => $order->id,
                'user_id'    => $this->admin->id,
                'reason'     => 'طلب العميل استرجاع جزئي',
                'total'      => $refundTotal,
                'status'     => 'completed',
                'created_at' => $date,
                'updated_at' => $date,
            ]);

            RefundItem::create([
                'refund_id'     => $refund->id,
                'order_item_id' => $item->id,
                'quantity'      => 1,
                'amount'        => $refundTotal,
                'created_at'    => $date,
                'updated_at'    => $date,
            ]);

            RefundPayment::create([
                'refund_id'  => $refund->id,
                'method'     => 'cash',
                'amount'     => $refundTotal,
                'created_at' => $date,
                'updated_at' => $date,
            ]);

            $order->update([
                'status' => $index < 6 ? 'partially_refunded' : 'refunded',
            ]);
        }
    }

    private function seedShiftsAndExpenses(): void
    {
        $branchKeys = array_keys($this->branches);
        $expenseCategories = ['إيجار', 'كهرباء', 'مياه', 'رواتب', 'صيانة', 'تسويق', 'مستلزمات', 'وقود'];

        for ($i = 0; $i < 25; $i++) {
            $branchKey = $branchKeys[array_rand($branchKeys)];
            $openedAt = Carbon::now()->subDays(random_int(1, 80))->setHour(9)->setMinute(0);
            $closedAt = (clone $openedAt)->addHours(random_int(8, 12));
            $opening = random_int(500, 2000);
            $expected = $opening + random_int(1000, 8000);
            $closing = $expected + random_int(-50, 50);

            DB::table('shifts')->insert([
                'id'               => (string) Str::ulid(),
                'vendor_id'        => $this->vendor->id,
                'branch_id'        => $this->branches[$branchKey]->id,
                'device_id'        => $this->devices[$branchKey]->id,
                'user_id'          => $this->admin->id,
                'opening_balance'  => $opening,
                'closing_balance'  => $closing,
                'expected_balance' => $expected,
                'difference'       => $closing - $expected,
                'status'           => 'closed',
                'opened_at'        => $openedAt,
                'closed_at'        => $closedAt,
                'notes'            => 'وردية '.$openedAt->format('Y-m-d'),
            ]);
        }

        for ($i = 0; $i < 35; $i++) {
            $branchKey = $branchKeys[array_rand($branchKeys)];
            $expenseDate = Carbon::now()->subDays(random_int(1, 90))->toDateString();

            DB::table('expenses')->insert([
                'id'           => (string) Str::ulid(),
                'vendor_id'    => $this->vendor->id,
                'branch_id'    => $this->branches[$branchKey]->id,
                'shift_id'     => null,
                'user_id'      => $this->admin->id,
                'category'     => $expenseCategories[array_rand($expenseCategories)],
                'amount'       => random_int(200, 15000),
                'note'         => 'مصروف تشغيلي',
                'expense_date' => $expenseDate,
                'created_at'   => $expenseDate.' 12:00:00',
                'updated_at'   => $expenseDate.' 12:00:00',
            ]);
        }
    }

    private function seedInventoryOperations(): void
    {
        $mainWh = $this->warehouses['main'];
        $mainBranch = $this->branches['main'];
        $stockProducts = array_values(array_filter($this->products, fn (Product $p) => $p->track_stock));

        for ($i = 1; $i <= 10; $i++) {
            $date = Carbon::now()->subDays(random_int(10, 70));
            $product = $stockProducts[array_rand($stockProducts)];
            $qty = random_int(1, 10);
            $before = random_int(50, 100);
            $after = $before + $qty;

            $adj = StockAdjustment::create([
                'vendor_id'       => $this->vendor->id,
                'branch_id'       => $mainBranch->id,
                'warehouse_id'    => $mainWh->id,
                'user_id'         => $this->admin->id,
                'approved_by'     => $this->admin->id,
                'reference'       => 'ADJ-'.str_pad((string) $i, 4, '0', STR_PAD_LEFT),
                'adjustment_type' => 'adjustment_in',
                'status'          => 'posted',
                'date'            => $date->toDateString(),
                'notes'           => 'تسوية مخزون',
                'approved_at'     => $date,
                'posted_at'       => $date,
                'created_at'      => $date,
                'updated_at'      => $date,
            ]);

            StockAdjustmentItem::create([
                'stock_adjustment_id' => $adj->id,
                'product_id'          => $product->id,
                'qty'                 => $qty,
                'quantity_before'     => $before,
                'quantity_after'      => $after,
                'note'                => 'تصحيح جرد',
            ]);

            StockMovement::create([
                'vendor_id'       => $this->vendor->id,
                'branch_id'       => $mainBranch->id,
                'warehouse_id'    => $mainWh->id,
                'product_id'      => $product->id,
                'user_id'         => $this->admin->id,
                'type'            => 'adjustment',
                'quantity'        => $qty,
                'quantity_before' => $before,
                'quantity_after'  => $after,
                'unit_cost'       => $product->cost,
                'total_cost'      => round($qty * (float) $product->cost, 2),
                'avg_cost_after'  => $product->cost,
                'reference_type'  => StockAdjustment::class,
                'reference_id'    => $adj->id,
                'created_at'      => $date,
            ]);
        }

        for ($i = 1; $i <= 6; $i++) {
            $date = Carbon::now()->subDays(random_int(15, 60));
            $product = $stockProducts[array_rand($stockProducts)];
            $qty = random_int(5, 20);

            $transfer = StockTransfer::create([
                'vendor_id'         => $this->vendor->id,
                'from_branch_id'    => $this->branches['main']->id,
                'from_warehouse_id' => $this->warehouses['main']->id,
                'to_branch_id'      => $this->branches['zamalek']->id,
                'to_warehouse_id'   => $this->warehouses['zamalek']->id,
                'reference'         => 'TRF-'.str_pad((string) $i, 4, '0', STR_PAD_LEFT),
                'status'            => 'received',
                'notes'             => 'تحويل مخزون بين الفروع',
                'created_by'        => $this->admin->id,
                'posted_by'         => $this->admin->id,
                'received_by'       => $this->admin->id,
                'approved_at'       => $date,
                'posted_at'         => $date,
                'received_at'       => $date->copy()->addHours(4),
                'created_at'        => $date,
                'updated_at'        => $date,
            ]);

            StockTransferItem::create([
                'stock_transfer_id' => $transfer->id,
                'product_id'        => $product->id,
                'qty'               => $qty,
                'unit_cost'         => $product->cost,
            ]);
        }

        for ($i = 1; $i <= 5; $i++) {
            $date = Carbon::now()->subDays(random_int(20, 75));

            $count = StockCount::create([
                'vendor_id'    => $this->vendor->id,
                'branch_id'    => $mainBranch->id,
                'warehouse_id' => $mainWh->id,
                'created_by'   => $this->admin->id,
                'posted_by'    => $this->admin->id,
                'reference'    => 'SC-'.str_pad((string) $i, 4, '0', STR_PAD_LEFT),
                'status'       => 'posted',
                'notes'        => 'جرد مخزون دوري',
                'posted_at'    => $date,
                'created_at'   => $date,
                'updated_at'   => $date,
            ]);

            foreach (collect($stockProducts)->random(min(4, count($stockProducts))) as $product) {
                $system = random_int(30, 100);
                $counted = $system + random_int(-3, 3);
                StockCountItem::create([
                    'stock_count_id' => $count->id,
                    'product_id'     => $product->id,
                    'system_qty'     => $system,
                    'counted_qty'    => $counted,
                    'variance_qty'   => $counted - $system,
                ]);
            }
        }
    }

    private function seedReservations(): void
    {
        $statuses = ['pending', 'confirmed', 'seated', 'completed', 'completed', 'cancelled', 'no_show'];
        $names = ['أحمد محمود', 'منى سامي', 'كريم حسن', 'نورهان علي', 'ياسمين فؤاد', 'حسام جمال', 'رانيا سعيد'];

        for ($i = 0; $i < 45; $i++) {
            $daysOffset = random_int(-30, 30);
            $date = Carbon::now()->addDays($daysOffset);
            $status = $daysOffset < -7
                ? ['completed', 'cancelled', 'no_show'][array_rand(['completed', 'cancelled', 'no_show'])]
                : $statuses[array_rand($statuses)];

            Reservation::create([
                'vendor_id'        => $this->vendor->id,
                'reference'        => Reservation::generateReference(),
                'customer_name'    => $names[array_rand($names)],
                'customer_phone'   => '01'.random_int(100000000, 999999999),
                'customer_email'   => random_int(0, 1) ? 'guest'.$i.'@email.com' : null,
                'guests_count'     => random_int(2, 12),
                'reservation_date' => $date->toDateString(),
                'reservation_time' => sprintf('%02d:%02d', random_int(12, 21), [0, 30][array_rand([0, 30])]),
                'special_request'  => random_int(0, 100) < 30 ? 'طاولة بجانب النافذة' : null,
                'status'           => $status,
                'source'           => ['storefront', 'dashboard', 'phone'][array_rand(['storefront', 'dashboard', 'phone'])],
                'notes'            => null,
                'created_at'       => $date->copy()->subDays(random_int(1, 5)),
                'updated_at'       => $date,
            ]);
        }
    }

    private function seedNotificationsAndActivity(): void
    {
        $types = [
            ['order.new',       'طلب جديد',       'تم استلام طلب جديد'],
            ['order.completed', 'طلب مكتمل',      'تم إكمال الطلب'],
            ['stock.low',       'مخزون منخفض',    'منتج وصل للحد الأدنى'],
            ['reservation.new', 'حجز جديد',       'حجز طاولة جديد'],
        ];

        for ($i = 0; $i < 20; $i++) {
            $date = Carbon::now()->subDays(random_int(0, 30));
            [$type, $title, $message] = $types[array_rand($types)];

            VendorNotification::create([
                'vendor_id'  => $this->vendor->id,
                'user_id'    => $this->admin->id,
                'type'       => $type,
                'title'      => $title,
                'message'    => $message.' #'.random_int(100, 999),
                'data'       => ['ref' => random_int(1000, 9999)],
                'is_read'    => random_int(0, 100) < 40,
                'created_at' => $date,
                'updated_at' => $date,
            ]);
        }

        $actions = ['login', 'order.create', 'product.update', 'report.view', 'customer.create'];

        for ($i = 0; $i < 40; $i++) {
            $date = Carbon::now()->subDays(random_int(0, 60));
            ActivityLog::create([
                'user_id'    => $this->admin->id,
                'vendor_id'  => $this->vendor->id,
                'action'     => $actions[array_rand($actions)],
                'ip_address' => '192.168.1.'.random_int(10, 200),
                'user_agent' => 'Mozilla/5.0 Demo Browser',
                'created_at' => $date,
            ]);
        }
    }

    private function seedAnalytics(): void
    {
        $orders = Order::where('vendor_id', $this->vendor->id)
            ->whereIn('status', ['paid', 'partially_refunded'])
            ->get(['total', 'created_at']);

        $byDate = [];
        foreach ($orders as $order) {
            $key = $order->created_at->toDateString();
            $byDate[$key]['count'] = ($byDate[$key]['count'] ?? 0) + 1;
            $byDate[$key]['revenue'] = ($byDate[$key]['revenue'] ?? 0) + (float) $order->total;
        }

        for ($d = 90; $d >= 0; $d--) {
            $date = Carbon::now()->subDays($d)->toDateString();
            $stats = $byDate[$date] ?? ['count' => 0, 'revenue' => 0];

            AnalyticsDailyVendor::create([
                'stat_date'    => $date,
                'vendor_id'    => $this->vendor->id,
                'orders_count' => $stats['count'],
                'revenue'      => round($stats['revenue'], 2),
            ]);
        }
    }
}
