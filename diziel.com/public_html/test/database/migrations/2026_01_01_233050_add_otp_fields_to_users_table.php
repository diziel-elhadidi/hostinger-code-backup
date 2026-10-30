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
        Schema::table('users', function (Blueprint $table) {
            // Add OTP fields
            $table->string('otp_code', 4)->nullable()->after('phone');
            $table->timestamp('otp_expires_at')->nullable()->after('otp_code');

            // Make password nullable (for backward compatibility)
            $table->string('password')->nullable()->change();
        });

        // Make phone unique (separate statement for SQLite compatibility)
        Schema::table('users', function (Blueprint $table) {
            $table->unique('phone');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['phone']);
            $table->dropColumn(['otp_code', 'otp_expires_at']);
            $table->string('password')->nullable(false)->change();
        });
    }
};
