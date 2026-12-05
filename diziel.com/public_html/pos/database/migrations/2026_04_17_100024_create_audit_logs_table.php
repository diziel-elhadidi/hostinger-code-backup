<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('audit_logs', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('vendor_id')->constrained()->cascadeOnDelete();
            $table->string('user_id', 26)->nullable();
            $table->string('device_id', 26)->nullable();
            $table->string('action');
            $table->string('auditable_type');
            $table->string('auditable_id', 26);
            $table->json('old_values')->nullable();
            $table->json('new_values')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->foreign('user_id')->references('id')->on('users')->nullOnDelete();
            $table->foreign('device_id')->references('id')->on('devices')->nullOnDelete();

            $table->index('vendor_id');
            $table->index(['vendor_id', 'action']);
            $table->index(['auditable_type', 'auditable_id']);
            $table->index(['vendor_id', 'user_id']);
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('audit_logs');
    }
};
