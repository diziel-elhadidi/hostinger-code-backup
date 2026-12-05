<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('vehicle_maintenances', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('vehicle_id')
                ->constrained()
                ->cascadeOnDelete();
            $table->dateTime('performed_at');
            $table->string('maintenance_type')->index(); // e.g. periodic, repair
            $table->string('title');
            $table->text('description')->nullable();
            $table->json('parts_changed')->nullable();
            $table->decimal('cost', 12, 2)->default(0);
            $table->unsignedBigInteger('odometer_km')->nullable();
            $table->string('technician_name')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('created_by')
                ->nullable()
                ->constrained('users')
                ->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vehicle_maintenances');
    }
};

