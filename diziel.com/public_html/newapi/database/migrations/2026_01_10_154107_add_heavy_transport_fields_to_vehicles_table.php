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
        Schema::table('vehicles', function (Blueprint $table) {
            // Part type: regular, head, or trailer
            $table->string('part_type', 20)->default('regular')->after('vehicle_type_id');

            // For trailers: link to head vehicle (self-referential foreign key)
            $table->unsignedBigInteger('head_id')->nullable()->after('driver_id');

            // Heavy transport specific fields
            $table->string('chassis_number', 50)->nullable()->after('vin');
            $table->string('engine_number', 50)->nullable()->after('chassis_number');
            $table->integer('number_of_axles')->nullable()->after('engine_number');
            $table->decimal('max_load', 10, 2)->nullable()->after('number_of_axles')->comment('Maximum load capacity in tons');
            $table->decimal('length', 8, 2)->nullable()->after('max_load')->comment('Length in meters');

            // Reorganize photos to support structured photo storage
            // photos JSON will contain: license_front, license_back, four_sides (array)

            // Indexes
            $table->index(['part_type', 'driver_id']);
            $table->index('head_id');
            $table->index('chassis_number');
            $table->index('engine_number');

            // Add self-referential foreign key constraint
            $table->foreign('head_id')
                ->references('id')
                ->on('vehicles')
                ->nullOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('vehicles', function (Blueprint $table) {
            $table->dropIndex(['part_type', 'driver_id']);
            $table->dropIndex(['head_id']);
            $table->dropIndex(['chassis_number']);
            $table->dropIndex(['engine_number']);

            $table->dropForeign(['head_id']);
            $table->dropColumn([
                'part_type',
                'head_id',
                'chassis_number',
                'engine_number',
                'number_of_axles',
                'max_load',
                'length',
            ]);
        });
    }
};
