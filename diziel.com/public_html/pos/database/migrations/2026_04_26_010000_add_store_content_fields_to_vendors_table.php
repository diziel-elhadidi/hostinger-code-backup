<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('vendors', 'about_title')) {
            Schema::table('vendors', function (Blueprint $table) {
                $table->string('about_title')->nullable()->after('meta_description');
            });
        }

        if (! Schema::hasColumn('vendors', 'about_content')) {
            Schema::table('vendors', function (Blueprint $table) {
                $table->text('about_content')->nullable()->after('about_title');
            });
        }

        if (! Schema::hasColumn('vendors', 'contact_phone')) {
            Schema::table('vendors', function (Blueprint $table) {
                $table->string('contact_phone', 50)->nullable()->after('about_content');
            });
        }

        if (! Schema::hasColumn('vendors', 'contact_email')) {
            Schema::table('vendors', function (Blueprint $table) {
                $table->string('contact_email', 191)->nullable()->after('contact_phone');
            });
        }

        if (! Schema::hasColumn('vendors', 'contact_address')) {
            Schema::table('vendors', function (Blueprint $table) {
                $table->string('contact_address', 255)->nullable()->after('contact_email');
            });
        }
    }

    public function down(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            $columns = ['about_title', 'about_content', 'contact_phone', 'contact_email', 'contact_address'];
            $existing = array_values(array_filter($columns, fn (string $col) => Schema::hasColumn('vendors', $col)));
            if ($existing !== []) {
                $table->dropColumn($existing);
            }
        });
    }
};
