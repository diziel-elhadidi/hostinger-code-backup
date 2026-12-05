<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('features')) {
            return;
        }

        DB::table('vendor_features')->where('feature_key', 'dashboard')->delete();
        DB::table('features')->where('key', 'dashboard')->delete();
    }

    public function down(): void
    {
        if (! Schema::hasTable('features')) {
            return;
        }

        if (DB::table('features')->where('key', 'dashboard')->exists()) {
            return;
        }

        DB::table('features')->insert([
            'id' => (string) str()->ulid(),
            'key' => 'dashboard',
            'name' => 'Dashboard',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
};
