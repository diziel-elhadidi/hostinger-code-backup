<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     * المبيت - الإكراميات - مصروفات طريق (السائق يحددها في الأوفر)
     */
    public function up(): void
    {
        Schema::table('trip_offers', function (Blueprint $table) {
            $table->string('accommodation_paid_by', 10)->nullable()->after('notes')->comment('user|driver');
            $table->decimal('accommodation_amount', 12, 2)->nullable()->after('accommodation_paid_by');
            $table->string('tips_paid_by', 10)->nullable()->after('accommodation_amount')->comment('user|driver');
            $table->decimal('tips_amount', 12, 2)->nullable()->after('tips_paid_by');
            $table->string('road_expenses_paid_by', 10)->nullable()->after('tips_amount')->comment('user|driver');
            $table->decimal('road_expenses_amount', 12, 2)->nullable()->after('road_expenses_paid_by');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('trip_offers', function (Blueprint $table) {
            $table->dropColumn([
                'accommodation_paid_by', 'accommodation_amount',
                'tips_paid_by', 'tips_amount',
                'road_expenses_paid_by', 'road_expenses_amount',
            ]);
        });
    }
};
