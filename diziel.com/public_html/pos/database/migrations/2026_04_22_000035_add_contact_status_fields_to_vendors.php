<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            if (! Schema::hasColumn('vendors', 'phone')) {
                $table->string('phone')->nullable()->after('billing_email');
            }
            if (! Schema::hasColumn('vendors', 'country')) {
                $table->string('country')->nullable()->after('phone');
            }
            if (! Schema::hasColumn('vendors', 'status')) {
                $table->string('status')->default('active')->after('country');
            }
        });
    }

    public function down(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            if (Schema::hasColumn('vendors', 'status')) {
                $table->dropColumn('status');
            }
            if (Schema::hasColumn('vendors', 'country')) {
                $table->dropColumn('country');
            }
            if (Schema::hasColumn('vendors', 'phone')) {
                $table->dropColumn('phone');
            }
        });
    }
};
