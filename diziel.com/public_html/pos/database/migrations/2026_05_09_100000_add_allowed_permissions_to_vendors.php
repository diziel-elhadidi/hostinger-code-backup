<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            // null = no restriction (all modules/permissions allowed).
            // array = only these permission keys are enabled for the vendor.
            $table->json('allowed_permissions')->nullable()->after('is_active');
        });
    }

    public function down(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            $table->dropColumn('allowed_permissions');
        });
    }
};
