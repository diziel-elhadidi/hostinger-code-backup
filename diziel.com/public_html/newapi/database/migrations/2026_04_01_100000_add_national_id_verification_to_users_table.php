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
            $table->string('national_id_front_path')->nullable()->after('photo_url');
            $table->string('national_id_back_path')->nullable()->after('national_id_front_path');
            $table->string('id_verification_status', 32)->default('verified')->after('national_id_back_path');
            $table->timestamp('id_verified_at')->nullable()->after('id_verification_status');
            $table->foreignId('id_verified_by')->nullable()->constrained('users')->nullOnDelete()->after('id_verified_at');
            $table->text('id_rejection_reason')->nullable()->after('id_verified_by');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropForeign(['id_verified_by']);
            $table->dropColumn([
                'national_id_front_path',
                'national_id_back_path',
                'id_verification_status',
                'id_verified_at',
                'id_verified_by',
                'id_rejection_reason',
            ]);
        });
    }
};
