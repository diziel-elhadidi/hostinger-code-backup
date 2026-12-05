<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Drop FK, make nullable, re-add FK so super admin rows (vendor_id = null) are valid.
        $driver = Schema::getConnection()->getDriverName();

        Schema::table('users', function (Blueprint $table) {
            $table->dropForeign(['vendor_id']);
        });

        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            DB::statement('ALTER TABLE users MODIFY COLUMN vendor_id CHAR(26) NULL');
        } else {
            Schema::table('users', function (Blueprint $table) {
                $table->foreignUlid('vendor_id')->nullable()->change();
            });
        }

        Schema::table('users', function (Blueprint $table) use ($driver) {
            $table->foreign('vendor_id')->references('id')->on('vendors')->onDelete('cascade');
            if (in_array($driver, ['mysql', 'mariadb'], true)) {
                $table->boolean('is_super_admin')->default(false)->after('vendor_id');
            } else {
                $table->boolean('is_super_admin')->default(false);
            }
        });
    }

    public function down(): void
    {
        $driver = Schema::getConnection()->getDriverName();

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('is_super_admin');
            $table->dropForeign(['vendor_id']);
        });

        if (in_array($driver, ['mysql', 'mariadb'], true)) {
            DB::statement('ALTER TABLE users MODIFY COLUMN vendor_id CHAR(26) NOT NULL');
        } else {
            Schema::table('users', function (Blueprint $table) {
                $table->foreignUlid('vendor_id')->nullable(false)->change();
            });
        }

        Schema::table('users', function (Blueprint $table) {
            $table->foreign('vendor_id')->references('id')->on('vendors')->onDelete('cascade');
        });
    }
};
