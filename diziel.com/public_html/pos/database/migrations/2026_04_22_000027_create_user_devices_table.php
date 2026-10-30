<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_devices', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignUlid('vendor_id')->constrained('vendors')->cascadeOnDelete();
            $table->string('device_name')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->string('device_fingerprint', 64);
            $table->timestamp('last_login_at')->nullable();
            $table->boolean('is_blocked')->default(false);
            $table->timestamps();

            $table->index('user_id');
            $table->index('vendor_id');
            $table->index('device_fingerprint');
            $table->unique(['user_id', 'vendor_id', 'device_fingerprint'], 'user_devices_unique_fingerprint');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_devices');
    }
};
