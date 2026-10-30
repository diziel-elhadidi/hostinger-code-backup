<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('vendors', 'store_name')) {
            Schema::table('vendors', function (Blueprint $table) {
                $table->string('store_name')->nullable()->after('name');
            });
        }

        if (! Schema::hasColumn('vendors', 'store_description')) {
            Schema::table('vendors', function (Blueprint $table) {
                $table->text('store_description')->nullable()->after('store_name');
            });
        }

        if (! Schema::hasColumn('vendors', 'is_store_active')) {
            Schema::table('vendors', function (Blueprint $table) {
                $table->boolean('is_store_active')->default(true)->after('store_description');
            });
        }

        if (! Schema::hasColumn('vendors', 'meta_title')) {
            Schema::table('vendors', function (Blueprint $table) {
                $table->string('meta_title')->nullable()->after('is_store_active');
            });
        }

        if (! Schema::hasColumn('vendors', 'meta_description')) {
            Schema::table('vendors', function (Blueprint $table) {
                $table->text('meta_description')->nullable()->after('meta_title');
            });
        }
    }

    public function down(): void
    {
        Schema::table('vendors', function (Blueprint $table) {
            $columns = ['store_name', 'store_description', 'is_store_active', 'meta_title', 'meta_description'];
            $existing = array_values(array_filter($columns, fn (string $col) => Schema::hasColumn('vendors', $col)));
            if ($existing !== []) {
                $table->dropColumn($existing);
            }
        });
    }
};
