<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stock_movements', function (Blueprint $table) {
            $table->index(['vendor_id', 'branch_id', 'warehouse_id', 'product_id', 'created_at'], 'sm_vendor_branch_wh_product_created_idx');
            $table->index(['vendor_id', 'created_at'], 'sm_vendor_created_idx');
        });

        Schema::table('inventory_balances', function (Blueprint $table) {
            $table->index(['vendor_id', 'warehouse_id', 'product_id'], 'ib_vendor_wh_product_idx');
            $table->index(['vendor_id', 'branch_id', 'warehouse_id'], 'ib_vendor_branch_wh_idx');
        });

        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->index(['vendor_id', 'created_at'], 'st_vendor_created_idx');
            $table->index(['vendor_id', 'from_warehouse_id', 'to_warehouse_id', 'status'], 'st_vendor_from_to_status_idx');
        });

        Schema::table('stock_counts', function (Blueprint $table) {
            $table->index(['vendor_id', 'created_at'], 'sc_vendor_created_idx');
            $table->index(['vendor_id', 'branch_id', 'warehouse_id', 'status'], 'sc_vendor_branch_wh_status_idx');
        });
    }

    public function down(): void
    {
        Schema::table('stock_movements', function (Blueprint $table) {
            $table->dropIndex('sm_vendor_branch_wh_product_created_idx');
            $table->dropIndex('sm_vendor_created_idx');
        });

        Schema::table('inventory_balances', function (Blueprint $table) {
            $table->dropIndex('ib_vendor_wh_product_idx');
            $table->dropIndex('ib_vendor_branch_wh_idx');
        });

        Schema::table('stock_transfers', function (Blueprint $table) {
            $table->dropIndex('st_vendor_created_idx');
            $table->dropIndex('st_vendor_from_to_status_idx');
        });

        Schema::table('stock_counts', function (Blueprint $table) {
            $table->dropIndex('sc_vendor_created_idx');
            $table->dropIndex('sc_vendor_branch_wh_status_idx');
        });
    }
};
