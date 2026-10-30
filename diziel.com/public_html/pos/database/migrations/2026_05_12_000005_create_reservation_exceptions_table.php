<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('reservation_exceptions', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('vendor_id')->constrained('vendors')->cascadeOnDelete();
            $table->date('date');
            // closed | custom_hours
            $table->string('type', 20)->default('closed');
            $table->boolean('is_closed')->default(true);
            $table->time('opening_time')->nullable();
            $table->time('closing_time')->nullable();
            $table->string('reason', 255)->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->unique(['vendor_id', 'date']);
            $table->index(['vendor_id', 'date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reservation_exceptions');
    }
};
