<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            $table->string('logo_url')->nullable();
            $table->string('primary_color', 7)->default('#0f172a');
            $table->string('secondary_color', 7)->default('#64748b');
            $table->string('theme_mode', 16)->default('light');
            $table->string('branding_domain')->nullable();
            $table->unique('branding_domain');
        });
    }

    public function down(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            $table->dropUnique(['branding_domain']);
            $table->dropColumn([
                'logo_url',
                'primary_color',
                'secondary_color',
                'theme_mode',
                'branding_domain',
            ]);
        });
    }
};
