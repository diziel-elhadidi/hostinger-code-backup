<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('features', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->string('key')->unique();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('vendor_features', function (Blueprint $table) {
            $table->foreignUlid('vendor_id')->constrained()->cascadeOnDelete();
            $table->string('feature_key');
            $table->timestamps();

            $table->primary(['vendor_id', 'feature_key']);
            $table->foreign('feature_key')->references('key')->on('features')->cascadeOnDelete();
        });

        DB::table('features')->insert([
            ['id' => (string) str()->ulid(), 'key' => 'reports', 'name' => 'Reports', 'created_at' => now(), 'updated_at' => now()],
            ['id' => (string) str()->ulid(), 'key' => 'catalog', 'name' => 'Catalog', 'created_at' => now(), 'updated_at' => now()],
            ['id' => (string) str()->ulid(), 'key' => 'customers', 'name' => 'Customers', 'created_at' => now(), 'updated_at' => now()],
            ['id' => (string) str()->ulid(), 'key' => 'purchasing', 'name' => 'Purchasing', 'created_at' => now(), 'updated_at' => now()],
            ['id' => (string) str()->ulid(), 'key' => 'inventory', 'name' => 'Inventory', 'created_at' => now(), 'updated_at' => now()],
            ['id' => (string) str()->ulid(), 'key' => 'operations', 'name' => 'Operations', 'created_at' => now(), 'updated_at' => now()],
            ['id' => (string) str()->ulid(), 'key' => 'devices', 'name' => 'Device Sessions', 'created_at' => now(), 'updated_at' => now()],
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('vendor_features');
        Schema::dropIfExists('features');
    }
};
