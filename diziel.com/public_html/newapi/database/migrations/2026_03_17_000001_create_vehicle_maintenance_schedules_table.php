<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vehicle_maintenance_schedules', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('vehicle_id')
                ->constrained()
                ->cascadeOnDelete();
            $table->string('maintenance_item'); // engine_oil, filters, brakes, tires, ...
            $table->unsignedInteger('interval_km')->nullable();
            $table->unsignedInteger('interval_months')->nullable();
            $table->dateTime('last_maintenance_at')->nullable();
            $table->unsignedBigInteger('last_maintenance_odometer')->nullable();
            $table->date('next_due_date')->nullable();
            $table->unsignedBigInteger('next_due_odometer')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vehicle_maintenance_schedules');
    }
};

