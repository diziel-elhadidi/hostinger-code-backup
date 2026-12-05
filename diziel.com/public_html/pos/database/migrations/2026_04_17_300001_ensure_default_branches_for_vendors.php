<?php

use App\Models\Branch;
use App\Models\Vendor;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    /**
     * Tenants created before branches were mandatory get a single main branch.
     */
    public function up(): void
    {
        Vendor::query()->select('id')->chunkById(100, function ($vendors) {
            foreach ($vendors as $vendor) {
                if (Branch::withTrashed()->where('vendor_id', $vendor->id)->exists()) {
                    continue;
                }

                Branch::create([
                    'vendor_id' => $vendor->id,
                    'name'      => 'Main',
                    'address'   => null,
                    'is_main'   => true,
                    'is_active' => true,
                ]);
            }
        });
    }

    public function down(): void
    {
        // Non-destructive: do not remove auto-created branches.
    }
};
