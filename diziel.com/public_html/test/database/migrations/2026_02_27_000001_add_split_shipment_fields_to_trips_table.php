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
            $table->decimal('total_weight', 12, 2)->nullable()->after('material');
            $table->decimal('slot_capacity', 12, 2)->nullable()->after('total_weight');
            $table->unsignedInteger('required_slots')->nullable()->after('slot_capacity');
            $table->string('trip_type', 20)->default('single')->after('required_slots');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            $table->dropColumn(['total_weight', 'slot_capacity', 'required_slots', 'trip_type']);
        });
    }
};
