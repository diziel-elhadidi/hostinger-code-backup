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
        Schema::table('vehicle_types', function (Blueprint $table) {
            $table->dropUnique(['name']);
            $table->dropUnique(['name_ar']);
        });

        Schema::table('vehicle_types', function (Blueprint $table) {
            $table->foreignId('organization_id')->nullable()->after('id')->constrained('organizations')->nullOnDelete();
            $table->unique(['organization_id', 'name'], 'vehicle_types_org_name_unique');
            $table->unique(['organization_id', 'name_ar'], 'vehicle_types_org_name_ar_unique');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('vehicle_types', function (Blueprint $table) {
            $table->dropUnique('vehicle_types_org_name_unique');
            $table->dropUnique('vehicle_types_org_name_ar_unique');
            $table->dropForeign(['organization_id']);
        });

        Schema::table('vehicle_types', function (Blueprint $table) {
            $table->unique('name');
            $table->unique('name_ar');
        });
    }
};
