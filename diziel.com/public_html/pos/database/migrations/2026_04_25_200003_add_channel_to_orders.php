<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            // 'pos' | 'online' — default pos for all existing orders
            $table->string('channel')->default('pos')->after('vendor_id');
            // Store guest checkout info for online orders
            $table->string('customer_name')->nullable()->after('note');
            $table->string('customer_phone')->nullable()->after('customer_name');
            $table->string('customer_email')->nullable()->after('customer_phone');
            $table->text('shipping_address')->nullable()->after('customer_email');
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn(['channel', 'customer_name', 'customer_phone', 'customer_email', 'shipping_address']);
        });
    }
};
