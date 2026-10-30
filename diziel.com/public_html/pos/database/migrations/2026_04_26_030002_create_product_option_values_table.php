<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('product_option_values', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->ulid('vendor_id');
            $table->ulid('product_option_id');
            $table->string('value');
            $table->decimal('price_delta', 10, 2)->default(0);
            $table->string('sku_suffix')->nullable();
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();

            $table->foreign('vendor_id')->references('id')->on('vendors')->cascadeOnDelete();
            $table->foreign('product_option_id')->references('id')->on('product_options')->cascadeOnDelete();
            $table->index(['vendor_id', 'product_option_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('product_option_values');
    }
};
