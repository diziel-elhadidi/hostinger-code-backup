<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('analytics_daily_vendor', function (Blueprint $table) {
            $table->id();
            $table->date('stat_date')->index();
            $table->foreignUlid('vendor_id')->constrained('vendors')->cascadeOnDelete();
            $table->unsignedInteger('orders_count')->default(0);
            $table->decimal('revenue', 14, 2)->default(0);
            $table->timestamps();

            $table->unique(['stat_date', 'vendor_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('analytics_daily_vendor');
    }
};
