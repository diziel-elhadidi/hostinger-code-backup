<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vendor_stats', function (Blueprint $table) {
            $table->foreignUlid('vendor_id')->primary()->constrained('vendors')->cascadeOnDelete();
            $table->unsignedBigInteger('total_orders')->default(0);
            $table->decimal('total_revenue', 16, 2)->default(0);
            $table->timestamp('last_order_at')->nullable();
            $table->timestamp('last_store_open_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vendor_stats');
    }
};
