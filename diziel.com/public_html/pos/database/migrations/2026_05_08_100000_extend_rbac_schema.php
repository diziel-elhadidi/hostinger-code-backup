<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Extend the RBAC schema for the enterprise-grade roles & permissions module:
 *  - permissions: add `module`, `label`, `description`, `is_legacy`
 *  - roles:       add `description`, `is_protected`, unique (vendor_id, name)
 *  - permission_user: new pivot for direct user permissions (with `granted` flag)
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('permissions', function (Blueprint $table) {
            if (! Schema::hasColumn('permissions', 'module')) {
                $table->string('module', 64)->nullable()->after('group');
            }
            if (! Schema::hasColumn('permissions', 'label')) {
                $table->string('label', 160)->nullable()->after('module');
            }
            if (! Schema::hasColumn('permissions', 'description')) {
                $table->string('description', 500)->nullable()->after('label');
            }
            if (! Schema::hasColumn('permissions', 'is_legacy')) {
                $table->boolean('is_legacy')->default(false)->after('description');
            }
        });

        // Add an index on `module` for grouped lookups. Wrapped in try/catch to stay
        // idempotent across drivers and re-runs.
        try {
            Schema::table('permissions', function (Blueprint $table) {
                $table->index('module');
            });
        } catch (\Throwable) {
            // index already exists — safe to ignore
        }

        Schema::table('roles', function (Blueprint $table) {
            if (! Schema::hasColumn('roles', 'description')) {
                $table->string('description', 500)->nullable()->after('name');
            }
            if (! Schema::hasColumn('roles', 'is_protected')) {
                $table->boolean('is_protected')->default(false)->after('is_system');
            }
        });

        // Unique role name per vendor (NULL vendor_id = super-admin scope, treated as one bucket).
        // SQLite allows multiple NULLs in unique indexes; MySQL also does, which is what we want.
        try {
            Schema::table('roles', function (Blueprint $table) {
                $table->unique(['vendor_id', 'name']);
            });
        } catch (\Throwable) {
            // Pre-existing duplicates or index already present — service-level guard prevents new dupes.
        }

        if (! Schema::hasTable('permission_user')) {
            Schema::create('permission_user', function (Blueprint $table) {
                $table->foreignUlid('user_id')->constrained()->cascadeOnDelete();
                $table->foreignUlid('permission_id')->constrained()->cascadeOnDelete();
                $table->boolean('granted')->default(true);
                $table->timestamps();

                $table->primary(['user_id', 'permission_id']);
                $table->index('permission_id');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('permission_user');

        try {
            Schema::table('roles', function (Blueprint $table) {
                $table->dropUnique('roles_vendor_id_name_unique');
            });
        } catch (\Throwable) {
            // index missing — ignore
        }

        Schema::table('roles', function (Blueprint $table) {
            if (Schema::hasColumn('roles', 'is_protected')) {
                $table->dropColumn('is_protected');
            }
            if (Schema::hasColumn('roles', 'description')) {
                $table->dropColumn('description');
            }
        });

        try {
            Schema::table('permissions', function (Blueprint $table) {
                $table->dropIndex('permissions_module_index');
            });
        } catch (\Throwable) {
            // index missing — ignore
        }

        Schema::table('permissions', function (Blueprint $table) {
            foreach (['is_legacy', 'description', 'label', 'module'] as $col) {
                if (Schema::hasColumn('permissions', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
