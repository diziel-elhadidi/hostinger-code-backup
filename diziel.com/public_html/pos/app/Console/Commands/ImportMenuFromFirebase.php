<?php

namespace App\Console\Commands;

use App\Models\MenuProductConfig;
use App\Models\Product;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorMenu;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Imports the legacy Firebase "digital menu" into the Laravel database.
 *
 * Expected JSON (export of Firestore `menus` collection + its `products`
 * subcollections). The document key is whatever the Flutter app stored as the
 * menu owner id (it may be a Laravel vendor id OR a user id — both are resolved):
 *
 * {
 *   "menus": {
 *     "<ownerKey>": {
 *       "slug": "burger-house",
 *       "menuName": "Burger House",
 *       "logoUrl": "https://.../logo.png",
 *       "primaryColor": "#0C2461",
 *       "backgroundColor": "#FFFFFF",
 *       "textColor": "#1A1A1A",
 *       "themeId": 1,
 *       "phones": ["+20100..."],
 *       "address": "...", "description": "...",
 *       "instagramUrl": "...", "whatsappNumber": "...", "facebookUrl": "...",
 *       "snapchatUrl": "...", "websiteUrl": "...",
 *       "showPrices": true, "currency": "EGP", "isActive": true,
 *       "products": {
 *         "<productId>": { "menuPrice": 95.0, "isVisible": true, "displayOrder": 0 }
 *       }
 *     }
 *   }
 * }
 *
 * `productId` keys must be the Laravel product ULIDs (the Flutter app already
 * stores backend product ids), so they map directly to the `products` table.
 */
class ImportMenuFromFirebase extends Command
{
    protected $signature = 'menu:import-from-firebase
                            {file : Path to the exported Firestore JSON}
                            {--dry-run : Parse and report without writing}';

    protected $description = 'Import the legacy Firebase electronic menu into the Laravel database.';

    public function handle(): int
    {
        $file = $this->argument('file');
        if (! is_file($file)) {
            $this->error("File not found: {$file}");

            return self::FAILURE;
        }

        $json = json_decode((string) file_get_contents($file), true);
        if (! is_array($json) || ! isset($json['menus']) || ! is_array($json['menus'])) {
            $this->error('Invalid JSON: expected a top-level "menus" object.');

            return self::FAILURE;
        }

        $dry = (bool) $this->option('dry-run');
        $importedMenus = 0;
        $importedItems = 0;
        $skipped = 0;

        foreach ($json['menus'] as $ownerKey => $doc) {
            if (! is_array($doc)) {
                continue;
            }

            $vendor = $this->resolveVendor((string) $ownerKey);
            if (! $vendor) {
                $this->warn("Skip menu \"{$ownerKey}\": no matching vendor/user.");
                $skipped++;
                continue;
            }

            $settings = $this->mapSettings($doc, $vendor);
            $products = is_array($doc['products'] ?? null) ? $doc['products'] : [];

            if ($dry) {
                $this->line("[dry-run] {$ownerKey} → vendor {$vendor->id} ({$vendor->name}); "
                    .count($products).' product config(s)');
                $importedMenus++;
                $importedItems += count($products);
                continue;
            }

            DB::transaction(function () use ($vendor, $settings, $products, &$importedItems) {
                $menu = VendorMenu::updateOrCreate(
                    ['vendor_id' => $vendor->id],
                    $settings
                );

                foreach ($products as $productId => $cfg) {
                    $product = Product::where('vendor_id', $vendor->id)->find((string) $productId);
                    if (! $product) {
                        $this->warn("  · product {$productId} not found for vendor {$vendor->id} — skipped.");
                        continue;
                    }

                    MenuProductConfig::updateOrCreate(
                        ['menu_id' => $menu->id, 'product_id' => $product->id],
                        [
                            'vendor_id'     => $vendor->id,
                            'menu_price'    => isset($cfg['menuPrice']) ? (float) $cfg['menuPrice'] : null,
                            'is_visible'    => (bool) ($cfg['isVisible'] ?? true),
                            'display_order' => (int) ($cfg['displayOrder'] ?? 0),
                        ]
                    );
                    $importedItems++;
                }
            });

            $this->info("Imported menu for vendor {$vendor->id} ({$vendor->name}).");
            $importedMenus++;
        }

        $this->newLine();
        $this->info(($dry ? '[dry-run] ' : '')."Menus: {$importedMenus}, items: {$importedItems}, skipped: {$skipped}.");

        return self::SUCCESS;
    }

    /** Resolve the Firestore owner key to a Laravel vendor (by vendor id, then user id). */
    private function resolveVendor(string $key): ?Vendor
    {
        $vendor = Vendor::find($key);
        if ($vendor) {
            return $vendor;
        }

        $vendorId = User::where('id', $key)->value('vendor_id');

        return $vendorId ? Vendor::find($vendorId) : null;
    }

    /** @return array<string, mixed> */
    private function mapSettings(array $doc, Vendor $vendor): array
    {
        $slug = isset($doc['slug']) && is_string($doc['slug']) && $doc['slug'] !== ''
            ? strtolower($doc['slug'])
            : ($vendor->slug ?: 'menu-'.substr($vendor->id, 0, 12));

        // Guarantee slug uniqueness across vendor_menus (ignoring this vendor's own row).
        $base = $slug;
        $i = 1;
        while (VendorMenu::where('slug', $slug)->where('vendor_id', '!=', $vendor->id)->exists()) {
            $slug = $base.'-'.$i++;
        }

        return [
            'slug'             => $slug,
            'name'             => $doc['menuName'] ?? ($vendor->store_name ?: $vendor->name),
            'logo_path'        => $doc['logoUrl'] ?? null,
            'primary_color'    => $doc['primaryColor'] ?? '#0C2461',
            'background_color' => $doc['backgroundColor'] ?? '#FFFFFF',
            'text_color'       => $doc['textColor'] ?? '#1A1A1A',
            'theme_id'         => (int) ($doc['themeId'] ?? 1),
            'phones'           => is_array($doc['phones'] ?? null) ? array_values($doc['phones']) : [],
            'address'          => $doc['address'] ?? null,
            'description'      => $doc['description'] ?? null,
            'instagram_url'    => $doc['instagramUrl'] ?? null,
            'whatsapp_number'  => $doc['whatsappNumber'] ?? null,
            'facebook_url'     => $doc['facebookUrl'] ?? null,
            'snapchat_url'     => $doc['snapchatUrl'] ?? null,
            'website_url'      => $doc['websiteUrl'] ?? null,
            'show_prices'      => (bool) ($doc['showPrices'] ?? true),
            'currency'         => $doc['currency'] ?? ($vendor->currency ?: 'EGP'),
            'is_active'        => (bool) ($doc['isActive'] ?? true),
        ];
    }
}
