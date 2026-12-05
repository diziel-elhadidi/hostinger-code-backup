<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Sequence counter per vendor (used for atomic next-number allocation)
        if (! Schema::hasTable('vendor_order_sequences')) {
            Schema::create('vendor_order_sequences', function (Blueprint $table) {
                $table->char('vendor_id', 26)->primary();
                $table->unsignedInteger('last_number')->default(0);
            });
        }

        Schema::table('orders', function (Blueprint $table) {
            if (! Schema::hasColumn('orders', 'sequence_number')) {
                $table->unsignedInteger('sequence_number')->nullable()->after('tracking_token');
                $table->index(['vendor_id', 'sequence_number'], 'orders_vendor_seq_idx');
            }
        });

        // Backfill: assign sequential numbers to existing orders (per vendor, ordered by created_at)
        $vendors = DB::table('orders')->distinct()->pluck('vendor_id');

        foreach ($vendors as $vendorId) {
            $seq = 1;
            DB::table('orders')
                ->where('vendor_id', $vendorId)
                ->whereNull('sequence_number')
                ->orderBy('created_at')
                ->orderBy('id')
                ->each(function ($order) use ($vendorId, &$seq) {
                    DB::table('orders')
                        ->where('id', $order->id)
                        ->update(['sequence_number' => $seq]);
                    $seq++;
                });

            // Seed the sequences table with the last used number
            if ($seq > 1) {
                DB::table('vendor_order_sequences')->upsert(
                    ['vendor_id' => $vendorId, 'last_number' => $seq - 1],
                    ['vendor_id'],
                    ['last_number'],
                );
            }
        }
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropIndex('orders_vendor_seq_idx');
            $table->dropColumn('sequence_number');
        });
        Schema::dropIfExists('vendor_order_sequences');
    }
};
