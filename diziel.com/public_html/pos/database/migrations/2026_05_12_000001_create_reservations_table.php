<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('reservations', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('vendor_id')->constrained('vendors')->cascadeOnDelete();
            $table->string('reference', 32)->unique();
            $table->string('customer_name', 100);
            $table->string('customer_phone', 30);
            $table->string('customer_email', 100)->nullable();
            $table->unsignedSmallInteger('guests_count')->default(1);
            $table->date('reservation_date');
            $table->time('reservation_time');
            $table->text('special_request')->nullable();
            // pending|confirmed|seated|completed|cancelled|no_show
            $table->string('status', 20)->default('pending');
            // storefront|dashboard|manual
            $table->string('source', 20)->default('storefront');
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['vendor_id', 'status']);
            $table->index(['vendor_id', 'reservation_date']);
            $table->index(['vendor_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reservations');
    }
};
