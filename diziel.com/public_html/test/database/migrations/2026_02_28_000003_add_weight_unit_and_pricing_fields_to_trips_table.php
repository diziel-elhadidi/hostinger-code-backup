<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            $table->foreignId('weight_unit_id')->nullable()->after('material')->constrained('weight_units')->nullOnDelete();
            $table->string('pricing_type', 20)->default('fixed')->after('base_price');
            $table->decimal('price_per_unit', 12, 2)->nullable()->after('pricing_type');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            $table->dropForeign(['weight_unit_id']);
            $table->dropColumn(['pricing_type', 'price_per_unit']);
        });
    }
};
