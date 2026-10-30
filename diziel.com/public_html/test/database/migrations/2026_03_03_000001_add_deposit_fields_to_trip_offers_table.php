<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     * التأمين/العربون (deposit) - السائق يحدد من يدفع + القيمة في الأوفر
     */
    public function up(): void
    {
        Schema::table('trip_offers', function (Blueprint $table) {
            $table->string('deposit_paid_by', 10)->nullable()->after('road_expenses_amount')->comment('user|driver');
            $table->decimal('deposit_amount', 12, 2)->nullable()->after('deposit_paid_by');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('trip_offers', function (Blueprint $table) {
            $table->dropColumn(['deposit_paid_by', 'deposit_amount']);
        });
    }
};
