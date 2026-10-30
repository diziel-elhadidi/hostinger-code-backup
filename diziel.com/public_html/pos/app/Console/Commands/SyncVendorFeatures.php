<?php

namespace App\Console\Commands;

use App\Models\Feature;
use App\Models\Vendor;
use Illuminate\Console\Command;

/**
 * Writes rows to vendor_features so /auth/me returns explicit feature keys.
 * Vendors with zero rows still behave as "all enabled" in middleware, but
 * dashboards and tooling expect a populated list for clarity.
 */
class SyncVendorFeatures extends Command
{
    protected $signature = 'vendors:sync-features
                            {vendor_id? : Vendor ULID — omit with --all}
                            {--all : Sync every active vendor}
                            {--dry-run : Print actions without writing}';

    protected $description = 'Attach every catalog feature to vendor(s) via vendor_features.';

    public function handle(): int
    {
        $keys = Feature::query()->orderBy('key')->pluck('key')->values()->all();

        if ($keys === []) {
            $this->error('No rows in features table — run migrations first.');

            return self::FAILURE;
        }

        $dry = (bool) $this->option('dry-run');
        $all = (bool) $this->option('all');
        $vendorId = $this->argument('vendor_id');

        if (! $all && ! is_string($vendorId)) {
            $this->error('Pass a vendor ULID or use --all.');

            return self::FAILURE;
        }

        $query = Vendor::query()->whereNull('deleted_at');
        if (! $all) {
            $query->whereKey($vendorId);
        }

        $count = 0;
        foreach ($query->cursor() as $vendor) {
            /** @var Vendor $vendor */
            if ($dry) {
                $this->line("[dry-run] Would sync {$vendor->id} ({$vendor->name}) → ".count($keys).' features');
            } else {
                $vendor->features()->sync($keys);
                $this->info("Synced {$vendor->id} ({$vendor->name})");
            }
            $count++;
        }

        if ($count === 0) {
            $this->warn('No matching vendors.');

            return self::FAILURE;
        }

        $this->info($dry ? "Dry run: {$count} vendor(s)." : "Done: {$count} vendor(s).");

        return self::SUCCESS;
    }
}
