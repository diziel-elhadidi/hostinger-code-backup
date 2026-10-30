<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            // Widen to varchar(64): accommodates legacy 32-hex tokens AND new TRK-XXXXXXXXXX (14 chars)
            if (Schema::hasColumn('orders', 'tracking_token')) {
                $table->string('tracking_token', 64)->nullable()->change();
            }

            // Denormalised public status — synced from fulfillment_status via Observer
            if (! Schema::hasColumn('orders', 'order_public_status')) {
                $table->string('order_public_status', 32)->nullable()->after('fulfillment_status');
            }
        });

        // Re-apply unique index (change() may have dropped it)
        if (! $this->uniqueIndexExists('orders', 'orders_tracking_token_unique')) {
            Schema::table('orders', function (Blueprint $table) {
                $table->unique('tracking_token', 'orders_tracking_token_unique');
            });
        }

        // Backfill public_status for existing orders
        DB::table('orders')
            ->whereNotNull('fulfillment_status')
            ->whereNull('order_public_status')
            ->orderBy('id')
            ->chunkById(500, function ($rows) {
                foreach ($rows as $row) {
                    DB::table('orders')
                        ->where('id', $row->id)
                        ->update(['order_public_status' => $row->fulfillment_status]);
                }
            });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn('order_public_status');
        });
    }

    private function uniqueIndexExists(string $table, string $indexName): bool
    {
        try {
            $indexes = Schema::getIndexes($table);
            foreach ($indexes as $index) {
                if (($index['name'] ?? '') === $indexName) {
                    return true;
                }
            }
            return false;
        } catch (\Throwable) {
            return false;
        }
    }
};
